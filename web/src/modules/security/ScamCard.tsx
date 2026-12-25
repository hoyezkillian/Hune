import { useRef, useState, type FormEvent } from 'react'
import { Card } from '../../components/ui'
import { askLocalAi, checkLinks, isLive } from '../../core/api'
import { useBlock } from '../overview/blockContext'
import { analyze, withAiDoubt, type ScamReport, type Verdict } from './scam'

// « C'est une arnaque ? » : on colle un message ou un lien, Hune répond en mots simples.
// Les liens douteux sont toujours affichés en texte, jamais cliquables.

const verdicts: Record<Verdict, { tone: 'critical' | 'warning' | 'ok'; title: string; text: string; todo: string[] }> = {
  danger: {
    tone: 'critical',
    title: 'C’est très probablement une arnaque',
    text: 'Ne clique pas, ne réponds pas, ne paie rien.',
    todo: [
      'Supprime le message et bloque l’expéditeur.',
      'Si c’est un SMS, transfère-le au 33700 (gratuit) pour le faire bloquer.',
      'Un doute ? Va sur le site officiel en tapant toi-même son adresse.',
    ],
  },
  warning: {
    tone: 'warning',
    title: 'Méfie-toi',
    text: 'Il y a des indices louches, sans certitude.',
    todo: [
      'N’ouvre pas le lien : va sur le site officiel en tapant toi-même son adresse.',
      'Si le message vient d’un proche ou de ta banque, appelle avec le numéro que tu connais déjà.',
    ],
  },
  unsure: {
    tone: 'ok',
    title: 'Aucun piège connu, mais rien ne prouve que c’est honnête',
    text: 'Hune n’a pas reconnu d’arnaque. Il peut en rater, alors pose-toi ces questions.',
    todo: [
      'Tu attendais ce message, de cette personne ?',
      'On te demande de l’argent, un code ou un mot de passe ? Si oui, c’est non.',
      'Tu peux vérifier autrement, en appelant ou en ouvrant toi-même le site officiel ?',
    ],
  },
  calm: {
    tone: 'ok',
    title: 'Le lien mène bien à un site connu',
    text: 'L’adresse est la bonne. Pour le message lui-même, reste prudent si tu ne l’attendais pas.',
    todo: [],
  },
}

const examples = [
  { label: 'Faux colis', text: 'Votre colis Chronopost est en attente. Merci de régler 1,99 € de frais de livraison sous 24h : https://chronopost-suivi.top/fr' },
  { label: 'Faux proche', text: 'Coucou maman, mon téléphone est cassé, voici mon nouveau numéro. Écris-moi vite sur WhatsApp' },
  { label: 'Vrai site', text: 'https://www.impots.gouv.fr/accueil' },
]

/** offline : les vérifications en ligne n'ont pas répondu */
type State = { report: ScamReport; online: 'none' | 'checking' | 'done' | 'offline'; ai?: 'reading' | 'done' }

export function ScamCard({ className }: { className?: string }) {
  const examplesOn = useBlock().shows('examples')
  const [text, setText] = useState('')
  const [state, setState] = useState<State | null>(null)
  const run = useRef(0) // numéro de la vérification en cours : une réponse en retard est ignorée

  async function check(value: string) {
    const id = ++run.current
    const show = (next: State) => { if (id === run.current) setState(next) }
    let report = analyze(value)
    let online: State['online'] = 'none'
    const urls = report.urls.slice(0, 5)
    if (isLive && urls.length > 0) {
      show({ report, online: 'checking' })
      try {
        const facts = await checkLinks(urls)
        report = analyze(value, facts)
        online = facts.some((f) => f.checked) ? 'done' : 'offline'
      } catch {
        online = 'offline'
      }
    }
    show({ report, online })
    // Rien trouvé par les règles : l'IA du PC relit le message, s'il y en a une. Un lien seul ne lui apprend rien.
    if (!isLive || id !== run.current || report.verdict !== 'unsure' || value.trim().split(/\s+/).length < 4) return
    show({ report, online, ai: 'reading' })
    try {
      const a = await askLocalAi(value)
      show({ report: a.available && a.suspicious ? withAiDoubt(report, a.reason) : report, online, ai: a.available ? 'done' : undefined })
    } catch {
      show({ report, online })
    }
  }

  const change = (value: string) => {
    run.current++
    setText(value)
    setState(null)
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (text.trim()) check(text)
  }

  return (
    <Card anchor="scam" title="C’est une arnaque ?" className={className}>
      <form className="scam-form" onSubmit={submit}>
        <label className="small muted" htmlFor="scam-text">Colle ici un SMS, un e-mail ou un lien qui te paraît louche. N’ouvre pas le lien, copie-le.</label>
        <textarea
          id="scam-text"
          className="input scam-text"
          rows={3}
          maxLength={10_000}
          placeholder="Votre colis est en attente, réglez 1,99 €…"
          value={text}
          onChange={(e) => change(e.target.value)}
        />
        <div className="scam-actions">
          <button type="submit" className="button button-primary" disabled={!text.trim()}>Vérifier</button>
          {text
            ? <button type="button" className="button" onClick={() => change('')}>Effacer</button>
            : examplesOn && (
              <span className="small muted scam-examples">
                Essayer :
                {examples.map((x) => (
                  <button key={x.label} type="button" className="linklike" onClick={() => { change(x.text); check(x.text) }}>{x.label}</button>
                ))}
              </span>
            )}
        </div>
      </form>
      <div role="status">{state && <Result {...state} />}</div>
    </Card>
  )
}

function Result({ report, online, ai }: State) {
  const waiting = online === 'checking' && report.verdict !== 'danger'
  const v = verdicts[report.verdict]
  if (waiting) return <p className="scam-result muted">Vérification du lien en ligne…</p>
  return (
    <div className={`scam-result scam-${v.tone}`}>
      <p className="scam-title">{v.title}</p>
      <p>{v.text}</p>
      {ai === 'reading' && <p className="muted small">L’IA de ton PC relit le message, l’avis peut encore changer…</p>}
      {report.signals.length > 0 && (
        <>
          <h3 className="sub">{report.verdict === 'unsure' ? 'Ce que Hune a vu' : 'Pourquoi'}</h3>
          <ul className="items scam-signals">
            {report.signals.map((s) => (
              <li key={s.text} className={`accent-${s.level}`}>
                <b>{s.text}</b>
                {s.why && <span className="muted small">{s.why}</span>}
              </li>
            ))}
          </ul>
        </>
      )}
      {v.todo.length > 0 && (
        <>
          <h3 className="sub">{report.verdict === 'unsure' ? 'Avant de répondre ou de cliquer' : 'Que faire'}</h3>
          <ul className="scam-todo">{v.todo.map((t) => <li key={t}>{t}</li>)}</ul>
        </>
      )}
      {(report.verdict === 'danger' || report.verdict === 'warning') && (
        <details className="note">
          <summary>J’ai déjà cliqué ou donné des informations</summary>
          <ul className="scam-todo">
            <li><b>Numéro de carte donné :</b> appelle tout de suite ta banque, au numéro inscrit au dos de ta carte, et fais opposition.</li>
            <li><b>Mot de passe donné :</b> change-le sur le vrai site, et partout où tu utilises le même.</li>
            <li><b>Programme installé :</b> coupe Internet, puis lance une analyse complète avec ton antivirus.</li>
            <li><b>Besoin d’aide :</b> <a href="https://17cyber.gouv.fr" target="_blank" rel="noopener noreferrer">17cyber.gouv.fr</a> t’accompagne gratuitement, jour et nuit.</li>
          </ul>
        </details>
      )}
      <p className="muted small scam-privacy">
        {online === 'offline' && 'La vérification en ligne n’a pas répondu : cet avis se base seulement sur le texte. '}
        {!isLive && report.urls.length > 0 && 'Dans l’application, Hune vérifie aussi en ligne l’âge du site et s’il est déjà signalé. '}
        Ton message n’est envoyé à personne{isLive && report.urls.length > 0 ? ' : seuls le nom du site et les liens raccourcis sont vérifiés en ligne, sans ouvrir le site.' : '.'}
      </p>
    </div>
  )
}

import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Card } from '../../components/ui'
import { useAction } from '../../components/useAction'
import { isLive, useUpdate } from '../../core/api'
import { browserName, MAX_MESSAGE, reportLines, sendReport, type Draft, type Line, type ReportKind } from './report'

// Carte « Un souci ? » des Réglages : un message part au créateur de Hune en deux clics.
// La personne voit tout ce qui part, et rien de son PC n'est joint sans qu'elle coche la case.

const empty: Draft = { kind: 'bug', message: '', email: '', withDetails: false }

export function ReportCard() {
  const [draft, setDraft] = useState<Draft | null>(null)
  const [sent, setSent] = useState(false)

  const open = (kind: ReportKind) => {
    setSent(false)
    setDraft({ ...empty, kind })
  }

  return (
    <Card anchor="report" title="Un souci ?" className="report-card">
      {draft
        ? <ReportForm draft={draft} onChange={setDraft} onClose={() => setDraft(null)} onSent={() => { setDraft(null); setSent(true) }} />
        : (
          <>
            <p className="report-intro" role="status">
              {sent ? 'Message envoyé, merci ! Il aide à améliorer Hune.' : 'Quelque chose ne marche pas, ou il te manque une fonction ? Écris directement au créateur de Hune.'}
            </p>
            <div className="row-buttons">
              <button type="button" className="button button-primary" data-opens="report-form" onClick={() => open('bug')}>J’ai un souci</button>
              <button type="button" className="button" onClick={() => open('idea')}>J’ai une idée</button>
            </div>
          </>
        )}
    </Card>
  )
}

function ReportForm({ draft, onChange, onClose, onSent }: { draft: Draft; onChange: (d: Draft) => void; onClose: () => void; onSent: () => void }) {
  const { data: update } = useUpdate()
  const { busy, msg, run } = useAction()
  const messageRef = useRef<HTMLTextAreaElement>(null)
  useEffect(() => messageRef.current?.focus(), [])

  const set = (change: Partial<Draft>) => onChange({ ...draft, ...change })
  const details: Line[] = [
    { label: 'Version', value: `${(isLive ? update?.current : __APP_VERSION__) || '?'}${isLive ? '' : ' (démo)'}` },
    { label: 'Navigateur', value: browserName(navigator.userAgent) },
    { label: 'Taille de la fenêtre', value: `${window.innerWidth} × ${window.innerHeight}` },
  ]
  const lines = reportLines(draft, details)
  const bug = draft.kind === 'bug'

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (draft.message.trim() && await run(() => sendReport(lines))) onSent()
  }

  return (
    <form className="report-form" data-anchor="report-form" onSubmit={submit}>
      <div className="report-fields">
        <label>
          {bug ? 'Qu’est-ce qui ne va pas ?' : 'C’est quoi ton idée ?'}
          <textarea ref={messageRef} className="input" rows={5} required maxLength={MAX_MESSAGE} disabled={busy} value={draft.message}
            placeholder={bug ? 'Je clique sur… et il se passe…' : 'Ce serait bien si Hune pouvait…'}
            onChange={(e) => set({ message: e.target.value })} />
        </label>
        <label>
          Ton e-mail, si tu veux une réponse
          <input className="input" type="email" autoComplete="email" placeholder="Facultatif" disabled={busy} value={draft.email} onChange={(e) => set({ email: e.target.value })} />
        </label>
        <label className="check">
          <input type="checkbox" disabled={busy} checked={draft.withDetails} onChange={(e) => set({ withDetails: e.target.checked })} />
          <span><b>Joindre trois infos techniques</b><span className="muted small">Version de Hune, navigateur et taille de la fenêtre. Pratique pour trouver un bug.</span></span>
        </label>
      </div>

      <div className="report-preview">
        <h3>Ce qui part</h3>
        <dl>
          {lines.map((l) => <div key={l.label}><dt>{l.label}</dt><dd>{l.value || '…'}</dd></div>)}
        </dl>
        <p className="muted small">
          Aucun fichier ni réglage de ton PC n’est joint. Le message passe par Formspree, un service d’envoi. Comme tout site, il voit ton adresse IP et l’adresse de cette page.
        </p>
      </div>

      <div className="row-buttons">
        <button type="submit" className="button button-primary" disabled={busy || !draft.message.trim()}>{busy ? 'Envoi…' : 'Envoyer'}</button>
        <button type="button" className="button" disabled={busy} onClick={onClose}>Annuler</button>
        {msg && <p className="small accent-text-warn" role="alert">{msg.text}</p>}
      </div>
    </form>
  )
}

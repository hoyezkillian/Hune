// Relier un serveur Linux, l'afficher ou non à côté du PC, ou le retirer. Dans Réglages, « Comptes et
// services » : qui n'a pas de serveur ne voit qu'une ligne.
import { useState, type FormEvent } from 'react'
import { HowTo } from '../../components/Help'
import { Card } from '../../components/ui'
import { useAction } from '../../components/useAction'
import { linkServer, removeServer, showServer } from '../../core/api'
import type { ServerState } from '../../core/types'
import { Choice, Row } from '../settings/fields'
import { serverStatus } from './watch'

export function ServerCard({ s, onChange }: { s: ServerState; onChange: () => void }) {
  // Après un retrait sans réponse du serveur, la clé y est encore : le dire, même si la carte change.
  const [keyLeft, setKeyLeft] = useState(false)
  return (
    <Card anchor="server" title="Ton serveur" action={s.linked && s.enabled && <a href="#/home">Voir les deux</a>}>
      {s.linked ? <Linked s={s} onChange={onChange} onRemoved={setKeyLeft} /> : <LinkForm onChange={() => { setKeyLeft(false); onChange() }} />}
      {keyLeft && <p className="small accent-text-warn" role="status">Hune a oublié ce serveur, mais il ne répondait pas : la clé de Hune y est encore. Elle ne permet que de lire son état. Pour l’enlever, supprime la ligne qui contient « hune: » dans <span className="mono">~/.ssh/authorized_keys</span>.</p>}
    </Card>
  )
}

const onOff = [{ value: true, text: 'Oui' }, { value: false, text: 'Non' }]

function Linked({ s, onChange, onRemoved }: { s: ServerState; onChange: () => void; onRemoved: (keyLeft: boolean) => void }) {
  const [sure, setSure] = useState(false)
  const { busy, msg, run } = useAction(onChange)
  return (
    <>
      <ul className="settings-list">
        <Row label="Voir mon serveur à côté de mon PC" hint="Dans la vue d’ensemble et dans Network. Sur « Non », Hune ne s’y connecte plus.">
          <Choice label="Voir mon serveur à côté de mon PC" value={s.enabled} options={onOff} onChange={(on) => { if (!busy) void run(() => showServer(on)) }} />
        </Row>
        <Row label={s.name} hint={serverStatus(s)}>
          {sure ? (
            <div className="row-buttons">
              <button type="button" className="button button-sm button-primary" disabled={busy} onClick={() => run(async () => onRemoved((await removeServer()).keyLeft))}>{busy ? 'Un instant…' : 'Oui, retirer'}</button>
              <button type="button" className="button button-sm" disabled={busy} onClick={() => setSure(false)}>Annuler</button>
            </div>
          ) : <button type="button" className="button button-sm" onClick={() => setSure(true)}>Retirer</button>}
        </Row>
      </ul>
      {sure && <p className="muted small">Hune efface sa clé du serveur et oublie son adresse. Rien d’autre n’y change.</p>}
      {msg && !msg.ok && <p className="small accent-text-warn" role="alert">{msg.text}</p>}
    </>
  )
}

function LinkForm({ onChange }: { onChange: () => void }) {
  const [form, setForm] = useState({ address: '', user: '', password: '' })
  // Serveur jamais vu : son empreinte, à accepter avant que le mot de passe ne parte
  const [print, setPrint] = useState('')
  const { busy, msg, run } = useAction()

  const link = (fingerprint: string) => run(async () => {
    const answer = await linkServer({ ...form, fingerprint })
    setPrint(answer.fingerprint)
    if (!answer.fingerprint) onChange()
  })
  const edit = (patch: Partial<typeof form>) => { setForm({ ...form, ...patch }); setPrint('') }

  return (
    <>
      <p className="small setup-lead">Processeur, mémoire, disques et services en panne de ton serveur, à côté de ceux de ton PC. Hune ne fait que lire, et n’installe rien dessus.</p>
      <form className="stack-form" onSubmit={(e: FormEvent) => { e.preventDefault(); void link('') }}>
        <label>Adresse du serveur<input className="input" value={form.address} onChange={(e) => edit({ address: e.target.value })} placeholder="192.168.1.20" autoComplete="off" spellCheck={false} required /></label>
        <label>Nom d’utilisateur<input className="input" value={form.user} onChange={(e) => edit({ user: e.target.value })} autoComplete="off" spellCheck={false} required /></label>
        <label>Mot de passe<span className="muted"> (vide si ton PC s’y connecte déjà sans le demander)</span>
          <input className="input" type="password" value={form.password} onChange={(e) => edit({ password: e.target.value })} autoComplete="new-password" />
        </label>
        <p className="muted small">Le mot de passe sert une seule fois, pour entrer. Hune ne le garde pas.</p>
        {print ? (
          <div className="care-confirm" role="alert">
            <span>Ce PC n’a jamais parlé à ce serveur. Tu es bien chez toi, et l’adresse est la bonne ?</span>
            <button type="button" className="button button-primary button-sm" disabled={busy} onClick={() => link(print)}>{busy ? 'Un instant…' : 'Oui, c’est mon serveur'}</button>
          </div>
        ) : <button type="submit" className="button button-primary button-sm" disabled={busy}>{busy ? 'Un instant…' : 'Relier mon serveur'}</button>}
        {print && <HowTo title="Son empreinte, pour vérifier"><p className="mono small server-print">{print}</p></HowTo>}
        {msg && !msg.ok && <p className="small accent-text-warn" role="alert">{msg.text}</p>}
      </form>
      <HowTo title="Ce que Hune fait sur ton serveur">
        <ol>
          <li>Il entre une fois par SSH, la connexion à distance de Linux, et ajoute sa propre clé.</li>
          <li>Cette clé ne sait faire qu’une chose : lire l’état du serveur. Elle ne peut rien lancer ni changer.</li>
          <li>Aucun port n’est à ouvrir sur ta box. Hors de chez toi, il répond seulement si tu passes par un réseau privé, comme Tailscale.</li>
        </ol>
      </HowTo>
    </>
  )
}

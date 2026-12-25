// L'extension vient d'une boutique : elle ne connaît pas encore ce Hune. Un oui suffit, une seule fois.
import { Card } from '../../components/ui'
import { useAction } from '../../components/useAction'
import { answerPairing } from '../../core/api'
import type { TidyPairing } from '../../core/types'

export function PairingCard({ pairing, reload }: { pairing: TidyPairing[]; reload: () => void }) {
  const { busy, msg, run } = useAction(reload)
  if (pairing.length === 0) return null
  return (
    <Card title="Une extension veut se brancher" anchor="tidy-pairing" className="mb">
      <p>Tu viens de l’ajouter à ton navigateur ? Accepte, et Hune pourra ranger tes onglets.</p>
      {pairing.map((p) => (
        <div key={p.id} className="row-buttons tidy-pairing">
          <b>{p.label}</b>
          <button type="button" className="button button-primary button-sm" disabled={busy} onClick={() => run(() => answerPairing(p.id, true))}>Accepter</button>
          <button type="button" className="button button-sm" disabled={busy} onClick={() => run(() => answerPairing(p.id, false))}>Refuser</button>
        </div>
      ))}
      <p className="muted small">Si tu n’as rien ajouté, refuse : elle ne verra rien.</p>
      {msg && !msg.ok && <p className="accent-text-warn small" role="alert">{msg.text}</p>}
    </Card>
  )
}

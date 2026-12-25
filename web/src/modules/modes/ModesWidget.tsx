import { Card } from '../../components/ui'
import { useModes } from '../../core/api'
import { useBlock } from '../overview/blockContext'
import { ModeReport } from './ModeReport'
import { modeIcon, useModeRunner } from './useModeRunner'
import { modeInfo } from './modes'

export function ModesWidget() {
  const { data, reload } = useModes()
  const block = useBlock()
  const shown = data?.modes.filter((m) => !block.hides(m.id)) ?? []
  const { busy, done, run } = useModeRunner(reload)
  return (
    <Card title="Modes" action={<a href="#/modes">Régler</a>}>
      {!data ? <p className="empty muted">Chargement…</p> : !data.available ? <p className="muted">Les modes marchent sur un PC Windows.</p> : (
        <>
          {shown.length === 0 && <p className="muted">Tout est masqué dans ce bloc.</p>}
          <div className="mode-buttons">
            {shown.map((m) => {
              const name = modeInfo[m.id].name
              return m.configured
                ? <button key={m.id} type="button" disabled={busy !== null} onClick={() => run(m)}>{modeIcon[m.id]}<b>{name}</b><span className="muted small">{busy === m.id ? 'En cours…' : 'Lancer'}</span></button>
                : <a key={m.id} href="#/modes">{modeIcon[m.id]}<b>{name}</b><span className="muted small">À régler</span></a>
            })}
          </div>
          <ModeReport done={done} />
        </>
      )}
    </Card>
  )
}

// Fiche des composants de la machine, présentée comme une fiche technique.
import { Card } from '../../components/ui'
import { agree, formatGb } from '../../core/format'
import type { Hardware } from '../../core/types'

const dash = (s: string | number | undefined) => (s === undefined || s === '' || s === 0 ? '—' : s)
const join = (...parts: (string | undefined)[]) => parts.filter(Boolean).join(' ')

function Row({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <li>
      <span className="spec-label">{label}</span>
      <span className="spec-value">{value || '—'}</span>
      {sub && <span className="spec-sub">{sub}</span>}
    </li>
  )
}

/** Emplacements de RAM dessinés en caractères : [■■■■] occupé, [    ] libre */
function Slots({ used, total }: { used: number; total: number }) {
  if (total <= 0) return null
  return (
    <span className="slots" aria-label={agree(used, `${used} emplacement(s) sur ${total} occupé(s)`)}>
      {Array.from({ length: total }, (_, i) => (i < used ? '[■■■■]' : '[    ]')).join(' ')}
    </span>
  )
}

export function HardwareCard({ hw }: { hw: Hardware | undefined }) {
  if (!hw || hw.cpu.model === '') {
    return (
      <Card anchor="hardware" title="Composants" className="mt">
        <p className="empty">Lecture des composants…</p>
      </Card>
    )
  }
  const mods = hw.memory.modules
  const first = mods[0]
  const ramDetail = first ? join(first.type, first.speedMhz ? `${first.speedMhz} MHz` : '') : ''

  return (
    <Card anchor="hardware" title="Composants" action={<span className="mono muted">{hw.os.arch}</span>} className="mt">
      <div className="spec-grid">
        <ul className="spec">
          <Row label="processeur" value={hw.cpu.model} sub={`${hw.cpu.cores} cœurs · ${hw.cpu.threads} threads${hw.cpu.baseMhz ? ` · ${(hw.cpu.baseMhz / 1000).toFixed(2)} GHz` : ''}`} />
          {hw.gpus.length === 0 ? <Row label="carte graphique" value="" /> : hw.gpus.map((g, i) => (
            <Row key={g.name + i} label={i === 0 ? 'carte graphique' : ''} value={g.name} sub={join(g.vramGb ? `${g.vramGb} Go de VRAM` : '', g.driverVersion ? `· pilote ${g.driverVersion}` : '')} />
          ))}
          <Row label="mémoire" value={join(`${Math.round(hw.memory.totalGb)} Go`, ramDetail)} sub={mods.length ? `${mods.length} barrette${mods.length > 1 ? 's' : ''}${hw.memory.slotsTotal ? ` sur ${hw.memory.slotsTotal} emplacements` : ''}` : 'détail des barrettes indisponible sur ce système'} />
          <Row label="carte mère" value={join(hw.board.manufacturer, hw.board.product)} sub={hw.bios ? `BIOS ${hw.bios}` : undefined} />
          {(hw.system.manufacturer || hw.system.product) && <Row label="modèle" value={join(hw.system.manufacturer, hw.system.product)} />}
          <Row label="système" value={hw.os.name} sub={hw.os.kernel ? `noyau ${hw.os.kernel}` : undefined} />
        </ul>

        <div className="stack">
          <div>
            <p className="spec-title">Barrettes de RAM <Slots used={mods.length} total={hw.memory.slotsTotal} /></p>
            {mods.length === 0 ? <p className="muted small">Non disponible sur ce système.</p> : (
              <div className="table-wrap">
                <table className="compact">
                  <thead><tr><th>Emplacement</th><th>Fabricant</th><th>Réf.</th><th>Taille</th><th>Vitesse</th></tr></thead>
                  <tbody>
                    {mods.map((m, i) => (
                      <tr key={m.slot + i}>
                        <td className="mono">{dash(m.slot)}</td>
                        <td>{dash(m.manufacturer)}</td>
                        <td className="mono muted">{dash(m.partNumber)}</td>
                        <td>{m.capacityGb} Go</td>
                        <td className="muted">{join(m.type, m.speedMhz ? `${m.speedMhz} MHz` : '') || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
          <div>
            <p className="spec-title">Stockage physique</p>
            <div className="table-wrap">
              <table className="compact">
                <thead><tr><th>Disque</th><th>Type</th><th>Taille</th></tr></thead>
                <tbody>
                  {hw.storage.map((d, i) => (
                    <tr key={d.model + i}>
                      <td>{d.model}</td>
                      <td className="muted">{join(d.media, d.bus ? `· ${d.bus}` : '') || '—'}</td>
                      <td>{formatGb(d.sizeGb)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </Card>
  )
}

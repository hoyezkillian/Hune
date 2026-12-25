import { useEffect, useState } from 'react'
import { useHome, useSecurity, useSystem } from '../../core/api'
import { speaksOfApps } from '../search/english'
import { fromPicks, useAbilities } from '../search/useAbilities'
import { consult, doneReading, propose, say } from './conversation'
import { decide } from './decide'
import { asksFact } from './facts'

/** Au plus, avant de répondre avec ce qu'on a */
const PATIENCE_MS = 6000
/** Au moins, pour qu'on voie que la question est lue */
const PAUSE_MS = 450

/** Lit une phrase : affiché le temps de relire l'état du PC, pour ne jamais répondre avec de vieilles informations. */
export function Reader({ text }: { text: string }) {
  const { entries, context, settled, ai } = useAbilities(text, speaksOfApps(text))
  const { machines, metrics, loading } = useSystem()
  const home = useHome(0)
  const { reports, error } = useSecurity()
  const machine = machines.find((m) => m.online && /windows/i.test(m.os)) ?? machines[0] ?? null
  const security = (machine && reports[machine.id]) ?? null

  const [paused, setPaused] = useState(true)
  const [late, setLate] = useState(false)
  useEffect(() => {
    const pause = setTimeout(() => setPaused(false), PAUSE_MS)
    const patience = setTimeout(() => setLate(true), PATIENCE_MS)
    return () => { clearTimeout(pause); clearTimeout(patience) }
  }, [])

  const known = !asksFact(text) || (!loading && (home.data !== null || home.error !== null) && (security !== null || error !== null))
  const ready = late || (!paused && settled && known)
  useEffect(() => {
    if (!ready || !doneReading()) return
    const d = decide(text, { entries, context, facts: { machine, metrics: (machine && metrics[machine.id]) ?? null, home: home.data, security, now: new Date() }, aiReady: ai.ready })
    if (d.kind === 'do') propose(d.ask)
    else if (d.kind === 'say') say(d.text, d.entries, { examples: d.examples, orAi: d.orAi ? text : undefined })
    else consult(text, ai.to, (picks) => fromPicks(picks, entries, context))
  })
  return null
}

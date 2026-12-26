import { useEffect, useState } from 'react'
import { useHardware, useHome, useSecurity, useSystem } from '../../core/api'
import { moreLive } from '../search/asks'
import { speaksOfApps } from '../search/english'
import { fromPicks, useAbilities } from '../search/useAbilities'
import { amend, consult, doneReading, openLive, propose, say } from './conversation'
import { decide } from './decide'
import { asksFact, asksParts } from './facts'

/** Au plus, avant de répondre avec ce qu'on a */
const PATIENCE_MS = 6000
/** Au moins, pour qu'on voie que la question est lue */
const PAUSE_MS = 150

/** Lit une phrase : affiché le temps de relire l'état du PC, pour ne jamais répondre avec de vieilles informations. */
export function Reader({ text }: { text: string }) {
  const { entries, context, settled, ai } = useAbilities(text, speaksOfApps(text))
  const { machines, metrics, loading } = useSystem()
  const home = useHome(0)
  const { reports, error } = useSecurity()
  const hardware = useHardware()
  const machine = machines.find((m) => m.online && /windows/i.test(m.os)) ?? machines[0] ?? null
  const server = machines.find((m) => m.server) ?? null
  const security = (machine && reports[machine.id]) ?? null

  const [paused, setPaused] = useState(true)
  const [late, setLate] = useState(false)
  useEffect(() => {
    const pause = setTimeout(() => setPaused(false), PAUSE_MS)
    const patience = setTimeout(() => setLate(true), PATIENCE_MS)
    return () => { clearTimeout(pause); clearTimeout(patience) }
  }, [])

  const known = !asksFact(text) || (!loading && (home.data !== null || home.error !== null) && (security !== null || error !== null))
  const parts = (machine && hardware[machine.id]) ?? null
  const ready = late || (!paused && settled && known && (!asksParts(text) || parts !== null))
  useEffect(() => {
    if (!ready || !doneReading()) return
    // « titre : X » pendant qu'une préparation attend : on complète la même carte.
    const open = openLive()
    const more = open && moreLive(text, open.job, context)
    if (more) return amend(open.id, more)
    const d = decide(text, { entries, context, facts: { machine, metrics: (machine && metrics[machine.id]) ?? null, home: home.data, security, now: new Date(), hardware: parts, twitch: context.twitch, games: context.games, goals: context.goals, obs: context.obs, server: server && { machine: server, metrics: metrics[server.id] ?? null } }, aiReady: ai.ready })
    if (d.kind === 'do') propose(d.ask)
    else if (d.kind === 'say') say(d.text, d.entries, { examples: d.examples, orAi: d.orAi ? text : undefined })
    else consult(text, ai.to, (picks) => fromPicks(picks, entries, context))
  })
  return null
}

// Ce que partagent la page Modes et le widget de la vue d'ensemble : icônes et lancement.
import { useState, type ReactNode } from 'react'
import { IconBriefcase, IconGamepad, IconMoon } from '../../components/icons'
import { isLive, runMode } from '../../core/api'
import type { Mode, ModeId, ModeResult } from '../../core/types'
import { demoResults } from './modes'

export const modeIcon: Record<ModeId, ReactNode> = { game: <IconGamepad />, work: <IconBriefcase />, evening: <IconMoon /> }

export interface ModeDone { id: ModeId; results?: ModeResult[]; error?: string }

/** Lance un mode et garde son bilan. Un seul à la fois. */
export function useModeRunner(after: () => void) {
  const [busy, setBusy] = useState<ModeId | null>(null)
  const [done, setDone] = useState<ModeDone | null>(null)
  async function run(m: Mode) {
    setBusy(m.id)
    setDone(null)
    try {
      const results = isLive ? (await runMode(m.id)).results : await new Promise<ModeResult[]>((ok) => setTimeout(() => ok(demoResults(m)), 700))
      setDone({ id: m.id, results })
      after()
    } catch (e) {
      setDone({ id: m.id, error: (e as Error).message })
    } finally {
      setBusy(null)
    }
  }
  return { busy, done, run }
}

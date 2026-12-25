// Ce que partagent la page et le widget : lancer un rangement et garder son bilan.
import { useState } from 'react'
import { tidyUp } from '../../core/api'
import type { TidyRequest } from '../../core/types'
import { tidySummary } from './tidy'

export interface Done { ok: boolean; lines: string[] }

export function useTidyUp(after: () => void) {
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<Done | null>(null)
  async function run(r: TidyRequest) {
    setBusy(true)
    setDone(null)
    try {
      setDone(tidySummary(await tidyUp(r)))
      after()
    } catch (e) {
      setDone({ ok: false, lines: [(e as Error).message] })
    } finally {
      setBusy(false)
    }
  }
  return { busy, done, run }
}

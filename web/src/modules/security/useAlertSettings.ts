import { useEffect, useState } from 'react'
import { getAlertSettings, saveAlertSettings } from '../../core/api'
import type { AlertSettings } from '../../core/types'

// Lecture et modification des réglages d'alerte, avec le message qui dit ce qui s'est passé.
// Sert à la carte du téléphone (Réglages) et à celle de Discord (Security).

export type Run = (action: () => Promise<string>) => void

export function useAlertSettings() {
  const [s, setS] = useState<AlertSettings | null>(null)
  const [readError, setReadError] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    getAlertSettings().then(setS).catch(() => setReadError(true))
  }, [])

  const run: Run = async (action) => {
    setBusy(true)
    setMsg(null)
    try {
      setMsg({ ok: true, text: await action() })
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message })
    } finally {
      setBusy(false)
    }
  }
  const setLevel = (minSeverity: AlertSettings['minSeverity']) => run(async () => {
    setS(await saveAlertSettings({ minSeverity }))
    return minSeverity === 'warning' ? 'Tu recevras aussi les points à surveiller.' : 'Tu ne recevras que les urgences.'
  })
  return { s, setS, readError, msg, busy, run, setLevel }
}

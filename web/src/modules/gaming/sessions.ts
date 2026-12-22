// Sessions de jeu : calculs d'affichage, séparés pour être testés (sessions.test.ts).
import type { GameSession, SessionStats } from '../../core/types'

/** Lundi 0 h, heure locale */
export function weekStart(now: Date) {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  return d
}

/** Même calcul que ComputeSessionStats côté agent (sert à la démo). */
export function weekStats(list: GameSession[], now: Date): SessionStats {
  const ws = weekStart(now)
  const st: SessionStats = { weekMinutes: 0, weekSessions: 0, topGame: '', daysMinutes: [0, 0, 0, 0, 0, 0, 0] }
  const per = new Map<string, number>()
  for (const s of list) {
    const start = new Date(s.start)
    if (start < ws) continue
    st.weekMinutes += s.minutes
    st.weekSessions++
    per.set(s.name, (per.get(s.name) ?? 0) + s.minutes)
    for (let d = 6; d >= 0; d--) {
      const day = new Date(ws)
      day.setDate(ws.getDate() + d)
      if (start >= day) {
        st.daysMinutes[d] += s.minutes
        break
      }
    }
  }
  let best = 0
  for (const [n, v] of per) if (v > best || (v === best && n < st.topGame)) [best, st.topGame] = [v, n]
  return st
}

/** Une partie en mots simples : fluidité si les images par seconde sont connues, sinon charge du PC. */
export function comfort(s: GameSession) {
  const fps = s.fpsNow ?? s.fpsAvg
  const parts: string[] = []
  if (fps !== null) parts.push(`${fps >= 55 ? 'Fluide' : fps >= 30 ? 'Correct' : 'Saccadé'} · ${Math.round(fps)} images/s`)
  else parts.push(`Processeur à ${Math.round(s.cpuAvg)} %`)
  if (s.gpuTempMax !== null && s.gpuTempMax >= 85) parts.push(`carte graphique chaude (${Math.round(s.gpuTempMax)} °C)`)
  return parts.join(' · ')
}

/** 75 → "1 h 15", 40 → "40 min" */
export function duration(minutes: number) {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return h === 0 ? `${m} min` : m === 0 ? `${h} h` : `${h} h ${String(m).padStart(2, '0')}`
}

/** "aujourd'hui 21:04", "hier 18:30", "lun. 8 déc. 20:15" */
export function when(iso: string, now: Date) {
  const d = new Date(iso)
  const time = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const day = new Date(d.getFullYear(), d.getMonth(), d.getDate())
  const diff = Math.round((today.getTime() - day.getTime()) / 86_400_000)
  if (diff === 0) return `aujourd’hui ${time}`
  if (diff === 1) return `hier ${time}`
  return `${d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })} ${time}`
}

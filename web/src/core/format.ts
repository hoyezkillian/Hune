import { language } from '../i18n'
import type { Status } from './types'

/** Nombre à la française : 5.9 → « 5,9 » */
export const dec = (n: number, digits = 1) => n.toLocaleString('fr-FR', { minimumFractionDigits: digits, maximumFractionDigits: digits })

/** Accorde les « (s) » et « (x) » avec le nombre : agree(2, '2 alerte(s)') → « 2 alertes » */
export const agree = (n: number, text: string) => text.replace(/\((s|x)\)/g, n > 1 || (n === 0 && language === 'en') ? '$1' : '')

/** La marque du pluriel seule : `${n} point${mark(n)}`. En anglais, zéro prend aussi un « s » (« 0 events »). */
export const mark = (n: number, letter: 's' | 'x' = 's') => agree(n, `(${letter})`)

export const pct = (used: number, total: number) => (total === 0 ? 0 : (used / total) * 100)

/** Seuils communs : au-delà de 75 % on avertit, au-delà de 90 % c'est critique */
export const levelFor = (percent: number): Status =>
  percent >= 90 ? 'critical' : percent >= 75 ? 'warning' : 'ok'

export function formatUptime(seconds: number) {
  if (seconds <= 0) return 'hors ligne'
  const d = Math.floor(seconds / 86400)
  const h = Math.floor((seconds % 86400) / 3600)
  if (d > 0) return `${d} j ${h} h`
  if (h > 0) return `${h} h`
  return `${Math.max(1, Math.floor(seconds / 60))} min`
}

export function formatGb(gb: number) {
  return gb >= 1000 ? `${dec(gb / 1000)} To` : `${dec(gb, gb < 10 ? 1 : 0)} Go`
}

const rtf = new Intl.RelativeTimeFormat('fr-FR', { numeric: 'auto' })
export function timeAgo(iso: string) {
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60_000)
  if (minutes === 0) return 'à l’instant'
  if (minutes < 60) return rtf.format(-minutes, 'minute')
  const hours = Math.round(minutes / 60)
  if (hours < 48) return rtf.format(-hours, 'hour')
  return rtf.format(-Math.round(hours / 24), 'day')
}

/** Débit lisible : 1536 → "1,5 Ko/s" */
export function formatRate(bytesPerSecond: number) {
  const units = ['o/s', 'Ko/s', 'Mo/s', 'Go/s']
  let v = Math.max(0, bytesPerSecond)
  let i = 0
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024
    i++
  }
  const digits = v < 10 && i > 0 ? 1 : 0
  return `${v.toLocaleString('fr-FR', { maximumFractionDigits: digits, minimumFractionDigits: digits })} ${units[i]}`
}

/** Statistiques d'une série : minimum, moyenne, maximum, dernière valeur */
export function seriesStats(values: number[]) {
  if (values.length === 0) return { min: 0, avg: 0, max: 0, last: 0 }
  let min = Infinity
  let max = -Infinity
  let sum = 0
  for (const v of values) {
    if (v < min) min = v
    if (v > max) max = v
    sum += v
  }
  return { min, avg: sum / values.length, max, last: values[values.length - 1] }
}

/** Plafond "rond" pour l'axe d'un graphique (1, 2, 5, 10, 20, 50…) au-dessus de max */
export function niceCeil(max: number) {
  if (max <= 0) return 1
  const pow = 10 ** Math.floor(Math.log10(max))
  for (const m of [1, 2, 5, 10]) if (m * pow >= max) return m * pow
  return 10 * pow
}

/** Même chose pour des octets : arrondi dans l'unité adaptée (Ko, Mo, Go) */
export function niceCeilBytes(max: number) {
  let unit = 1
  while (max / unit >= 1024) unit *= 1024
  return niceCeil(max / unit) * unit
}

/** Libellé d'une durée en secondes pour l'axe du temps : 300 → "5 min" */
export function formatSpan(seconds: number) {
  if (seconds < 60) return `${Math.round(seconds)} s`
  return `${(seconds / 60).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} min`
}

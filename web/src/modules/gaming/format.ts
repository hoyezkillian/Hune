import { dec } from '../../core/format'
export const hoursOf = (minutes: number) => {
  const h = minutes / 60
  return h >= 10 ? `${Math.round(h)} h` : h >= 1 ? `${dec(h)} h` : `${minutes} min`
}
export const compact = (n: number) => (n >= 1e6 ? `${dec(n / 1e6)} M` : n >= 1e3 ? `${dec(n / 1e3, n >= 1e4 ? 0 : 1)} k` : String(n))

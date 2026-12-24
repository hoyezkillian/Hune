import { expect, test } from 'vitest'
import { afterFrame, firstPace, type Pace } from './pace'

const calm = { streaming: false, busy: false }
/** Joue des images pendant `ms`, chacune coûtant cost(largeur) */
function play(ms: number, cost: (width: number) => number, obs = calm, from: Pace = firstPace, start = 5_000) {
  let p = from
  for (let t = start; t < start + ms; t += p.every) p = afterFrame(p, cost(p.width), t, obs)
  return p
}

test('fluid on a PC that keeps up', () => {
  const p = play(5_000, () => 9)
  expect(p.width).toBe(960)
  expect(1000 / p.every).toBeCloseTo(30)
})

test('a slow PC gets smaller images, and stays fluid', () => {
  const p = play(10_000, (w) => (w / 960) ** 2 * 45) // 45 ms en 960 : 11 images par seconde au mieux
  expect(p.width).toBeLessThan(960)
  expect(1000 / p.every).toBeGreaterThan(20)
})

test('never takes more than half of the time', () => {
  const p = play(10_000, () => 60)
  expect(p.width).toBe(480)
  expect(p.every).toBeGreaterThanOrEqual(110)
})

test('goes back to large images later, not at once', () => {
  const small = play(10_000, () => 40)
  expect(play(10_000, () => 4, calm, small, 15_000).width).toBe(480)
  expect(play(80_000, () => 4, calm, small, 15_000).width).toBe(960)
})

test('the live comes first', () => {
  expect(play(3_000, () => 5, { streaming: true, busy: false }).every).toBeCloseTo(1000 / 15)
  expect(play(3_000, () => 5, { streaming: true, busy: true }).every).toBe(200)
})

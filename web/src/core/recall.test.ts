import { beforeEach, describe, expect, it } from 'vitest'
import { forget, keeper, recall } from './recall'

describe('recall', () => {
  beforeEach(forget)

  it('rend la dernière réponse, pas une vieille', () => {
    expect(recall('/a')).toBeNull()
    keeper('/a')({ n: 1 }, 1000)
    expect(recall('/a', 2000)).toEqual({ n: 1 })
    expect(recall('/a', 1000 + 3 * 60_000)).toBeNull()
  })

  it('oublie tout après une modification, même une lecture déjà partie', () => {
    keeper('/a')(1)
    const late = keeper('/b')
    forget()
    late(2)
    expect(recall('/a')).toBeNull()
    expect(recall('/b')).toBeNull()
  })
})

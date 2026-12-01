import { describe, expect, it } from 'vitest'
import { DUAS, roundDuas } from './trip'

describe("round du'as", () => {
  it('Tawaf: every round has the takbir, dhikr and the Yemeni Corner du‘a', () => {
    for (let r = 1; r <= 7; r++) expect(roundDuas('tawaf', r).keys).toEqual(['bismillah', 'dhikr', 'yemeni'])
  })
  it('Sa‘i: the Safa verse only on the first length, then the same du‘as each length, direction alternating', () => {
    expect(roundDuas('sai', 1).keys[0]).toBe('safa')
    expect(roundDuas('sai', 2).keys).not.toContain('safa')
    expect(roundDuas('sai', 1).title).toMatch(/Safa → Marwah/)
    expect(roundDuas('sai', 2).title).toMatch(/Marwah → Safa/)
    expect(roundDuas('sai', 7).title).toMatch(/Safa → Marwah/)
  })
  it('every du‘a shown exists with Arabic, transliteration and English', () => {
    for (const m of ['tawaf', 'sai'] as const) for (let r = 1; r <= 7; r++) for (const k of roundDuas(m, r).keys) {
      const d = DUAS[k]; expect(d && d.ar && d.tr && d.en).toBeTruthy()
    }
  })
})

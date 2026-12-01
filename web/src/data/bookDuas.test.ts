import { describe, expect, it } from 'vitest'
import { duasForRound, type BookDuas } from './bookDuas'

const img = [{ src: '/x.webp', w: 1, h: 1 }]
const all: BookDuas = Object.fromEntries(['tawaf-start', 'tawaf-yemeni', ...[1, 2, 3, 4, 5, 6, 7].map(i => `tawaf-${i}`), 'sai-safa-verse', 'sai-safa', 'sai-descend', 'sai-green']
  .map((id, i) => [id, { page: 80 + i, imgs: img, en: id }]))

describe("book du'as per round", () => {
  it('Tawaf: common du‘as on top, then that round’s own', () => {
    const g = duasForRound(all, 'tawaf', 3)
    expect(g.map(x => x.heading)).toEqual(['Every round', 'Round 3'])
    expect(g[0].duas.map(d => d.id)).toEqual(['tawaf-start', 'tawaf-yemeni'])
    expect(g[1].duas[0]).toMatchObject({ id: 'tawaf-3', title: 'Supplication of third round' })
  })
  it('Sa‘i: the Safa verse only on the first length; direction alternates', () => {
    expect(duasForRound(all, 'sai', 1)[0].duas.map(d => d.id)).toEqual(['sai-safa-verse', 'sai-safa', 'sai-descend', 'sai-green'])
    expect(duasForRound(all, 'sai', 2)[0].duas.map(d => d.id)).toEqual(['sai-safa', 'sai-descend', 'sai-green'])
    expect(duasForRound(all, 'sai', 2)[0].heading).toMatch(/Marwah → Safa/)
  })
  it('drops what the data does not have', () => {
    const { 'tawaf-5': _, ...rest } = all
    expect(duasForRound(rest, 'tawaf', 5).map(g => g.heading)).toEqual(['Every round'])
  })
})

import { describe, expect, it } from 'vitest'
import { fold, searchPages } from './search'

const pages = ['Intro page', '18. Bāb-us-Salām is a blessed door of Masjid-ul-Ḥarām. Enter Bāb-us-Salām first.', 'Detailed method of ‘Umraĥ']

describe('book search', () => {
  it('ignores accents, case and apostrophes', () => {
    expect(fold('Ḥarām')).toBe('haram')
    expect(fold('‘Umraĥ')).toBe('umrah')
  })
  it('finds pages and shows the original spelling', () => {
    const [h] = searchPages(pages, 'bab-us-salam')
    expect(h.page).toBe(2)
    expect(h.count).toBe(2)
    expect(h.match).toBe('Bāb-us-Salām')
    expect(h.after.startsWith(' is a blessed door')).toBe(true)
    expect(searchPages(pages, 'umrah').map(x => x.page)).toEqual([3])
    expect(searchPages(pages, 'masjid ul haram').map(x => x.page)).toEqual([2]) // hyphens count as spaces
  })
  it('needs at least two letters', () => {
    expect(searchPages(pages, 'a')).toEqual([])
  })
})

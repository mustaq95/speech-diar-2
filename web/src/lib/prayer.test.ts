import { describe, expect, it } from 'vitest'
import type { CityKey } from '../data/trip'
import { CITY, nextPrayer, prayerTimes } from './prayer'
import { hm } from './time'

const at = (city: CityKey, day: string, name: string) => hm(prayerTimes(city, day).find(p => p.name === name)!.at, CITY[city].tz)

describe('prayer times', () => {
  it('fall in the expected local ranges', () => {
    expect(at('mk', '2026-12-03', 'Fajr')).toMatch(/^05:(1[5-9]|2\d|3[0-5])$/)
    expect(at('mk', '2026-12-03', 'Maghrib')).toMatch(/^17:(3[5-9]|4\d|50)$/)
    expect(at('md', '2026-12-06', 'Fajr')).toMatch(/^05:(2\d|3\d|4[0-5])$/)
    expect(at('auh', '2026-12-01', 'Maghrib')).toMatch(/^17:(2[5-9]|3\d|40)$/)
  })
  it('rolls to the next day after Isha', () => {
    const n = nextPrayer(new Date('2026-12-03T23:00:00+03:00'))!
    expect([n.name, n.city, n.at.toLocaleDateString('en-CA', { timeZone: 'Asia/Riyadh' })]).toEqual(['Fajr', 'mk', '2026-12-04'])
    expect(nextPrayer(new Date('2026-12-02T00:30:00+04:00'))).toBeNull() // in the air
  })
})

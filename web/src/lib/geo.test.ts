import { describe, expect, it } from 'vitest'
import type { LonLat, Place } from '../data/mapData'
import { bearing, compass, distance, filterPlaces, fmtDist, projector } from './geo'

const KABAH: LonLat = [39.8262, 21.4225], SAFA: LonLat = [39.8275, 21.4217]

describe('geo', () => {
  it("Ka'bah to Safa is about 150–200 m to the south-east", () => {
    const d = distance(KABAH, SAFA)
    expect(d).toBeGreaterThan(150); expect(d).toBeLessThan(200)
    expect(compass(bearing(KABAH, SAFA))).toBe('SE')
  })
  it('compass points', () => {
    expect([0, 44, 46, 90, 180, 225, 270, 337, 359, -10].map(compass)).toEqual(['N', 'NE', 'NE', 'E', 'S', 'SW', 'W', 'NW', 'N', 'N'])
    expect(compass(bearing([39.6, 24.4], [39.6, 24.5]))).toBe('N')
    expect(compass(bearing([39.6, 24.4], [39.5, 24.4]))).toBe('W')
  })
  it('Makkah to Madinah is about 340 km', () => {
    expect(distance(KABAH, [39.6111, 24.4672]) / 1000).toBeCloseTo(338, -1)
  })
  it('formats distances', () => {
    expect([3, 182, 949, 1234, 15400].map(fmtDist)).toEqual(['5 m', '180 m', '950 m', '1.2 km', '15 km'])
  })
  it('projection round-trips and matches haversine', () => {
    const p = projector(KABAH)
    expect(p.fwd(KABAH)).toEqual([0, 0])
    const [x, y] = p.fwd(SAFA)
    expect(x).toBeGreaterThan(0); expect(y).toBeGreaterThan(0) // east and south
    expect(Math.hypot(x, y)).toBeCloseTo(distance(KABAH, SAFA), 0)
    const back = p.inv([x, y])
    expect(back[0]).toBeCloseTo(SAFA[0], 9); expect(back[1]).toBeCloseTo(SAFA[1], 9)
  })
})

describe('filterPlaces', () => {
  const pl = (cat: Place['cat'], name: string, nameAr?: string, cuisine?: string): Place => ({ k: 'place', cat, name, nameAr, p: [0, 0], info: cuisine ? { cuisine } : undefined })
  const places = [pl('cafe', 'Café Bab Al-Salam'), pl('food', 'Al Baik', 'البيك', 'chicken'), pl('food', 'Pizza place'), pl('toilet', 'Toilets 3'), pl('pharmacy', 'Nahdi', 'صيدلية النهدي')]
  const names = (q: string, cats: Place['cat'][] = []) => filterPlaces(places, q, new Set(cats)).map(p => p.name)
  it('ignores case and accents, needs every word', () => {
    expect(names('CAFE')).toEqual(['Café Bab Al-Salam'])
    expect(names('bab salam')).toEqual(['Café Bab Al-Salam'])
    expect(names('bab zzz')).toEqual([])
  })
  it('matches Arabic without short vowels, and cuisine', () => {
    expect(names('البَيك')).toEqual(['Al Baik'])
    expect(names('صيدليه')).toEqual(['Nahdi'])
    expect(names('chicken')).toEqual(['Al Baik'])
  })
  it('filters by categories; none chosen means all', () => {
    expect(names('', ['food'])).toEqual(['Al Baik', 'Pizza place'])
    expect(names('', ['food', 'toilet'])).toHaveLength(3)
    expect(names('')).toHaveLength(5)
  })
})

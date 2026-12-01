import { describe, expect, it } from 'vitest'
import type { LonLat, MapData, Place } from '../data/mapData'
import { bearing, boxOf, compass, distance, fitView, fmtDist, fmtWalk, gateTitle, hitOf, hull, mainMosque, placeLabels, projector, rankHits, shortcutHits, spotsOf, walkMin, type Box } from './geo'
import makkahRaw from '../../public/maps/makkah.json?raw'
import madinahRaw from '../../public/maps/madinah.json?raw'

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

const makkah = JSON.parse(makkahRaw) as MapData, madinah = JSON.parse(madinahRaw) as MapData

describe('walking time', () => {
  it('is about 75 m a minute, at least 1 minute', () => {
    expect([0, 40, 150, 300, 749].map(walkMin)).toEqual([1, 1, 2, 4, 10])
    expect(fmtWalk(300)).toBe('4 min walk')
    expect(fmtWalk(75 * 95)).toBe('1 h 35 min walk')
  })
})

describe('gate titles', () => {
  it('puts the number first and drops it from the name', () => {
    expect(gateTitle('79', 'King Fahd Gate - 79')).toBe('Gate 79 · King Fahd')
    expect(gateTitle('100', 'King Abdullah Gate -100')).toBe('Gate 100 · King Abdullah')
    expect(gateTitle('40', 'Umra Gate 40')).toBe('Gate 40 · Umra')
    expect(gateTitle('64')).toBe('Gate 64')
    expect(gateTitle('12, 13, 14', 'Bab Sultan Abdul Majid - 12, 13, 14 - Women Entrance')).toBe('Gates 12, 13, 14 · Bab Sultan Abdul Majid · Women Entrance')
    expect(gateTitle('37', 'Bab Makkah - 37')).toBe('Gate 37 · Bab Makkah')
    expect(gateTitle('42', 'Door 42')).toBe('Gate 42')
  })
})

describe('rankHits', () => {
  const pl = (cat: Place['cat'], name: string, nameAr?: string, cuisine?: string, p: LonLat = [0, 0]): Place => ({ k: 'place', cat, name, nameAr, p, info: cuisine ? { cuisine } : undefined })
  const hits = [pl('cafe', 'Café Bab Al-Salam'), pl('food', 'Al Baik', 'البيك', 'chicken'), pl('food', 'Pizza place'), pl('toilet', 'Toilets 3'), pl('pharmacy', 'Nahdi', 'صيدلية النهدي')].map(hitOf)
  const names = (q: string) => rankHits(hits, q, null).map(r => r.hit.title)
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
  it('lists everything for an empty query, by name, or nearest first when the position is known', () => {
    expect(names('')).toEqual(['Al Baik', 'Café Bab Al-Salam', 'Nahdi', 'Pizza place', 'Toilets 3'])
    const near = [pl('toilet', 'Far', undefined, undefined, [39.83, 21.43]), pl('toilet', 'Near', undefined, undefined, [39.8263, 21.4226])].map(hitOf)
    expect(rankHits(near, '', KABAH).map(r => [r.hit.title, Math.round(r.d! / 10) * 10])).toEqual([['Near', 20], ['Far', 920]])
  })
  it('finds gates by number (whole numbers only) and by name, and landmarks, in the real Makkah map', () => {
    const spots = spotsOf(makkah.features)
    const g79 = rankHits(spots, '79', null)
    expect(g79[0].hit.title).toBe('Gate 79 · King Fahd')
    expect(g79.filter(r => r.hit.kind === 'gate')).toHaveLength(1)
    expect(rankHits(spots, 'king fahd', null)[0].hit.title).toBe('Gate 79 · King Fahd')
    expect(rankHits(spots, 'safa', null)[0].hit.title).toBe('As Safa')
    expect(rankHits(spots, 'zamzam', null)[0].hit.title).toBe('Zamzam filling point')
    expect(rankHits(spots, 'kaaba', null)[0].hit.title).toBe("Ka'bah")
    expect(rankHits(spots, "ka'bah", null)[0].hit.title).toBe("Ka'bah")
  })
  it('finds Rawdah and the Madinah gate groups', () => {
    const spots = spotsOf(madinah.features)
    expect(rankHits(spots, 'rawdah', null)[0].hit.title).toBe('Rawdah')
    expect(rankHits(spots, '37', null)[0].hit.title).toBe('Gate 37 · Bab Makkah')
    expect(rankHits(spots, '13', null)[0].hit.title).toMatch(/^Gates 12, 13, 14/)
  })
  it('shortcuts: gates, Zamzam points and place types', () => {
    const spots = spotsOf(makkah.features)
    expect(shortcutHits(spots, 'gate')).toHaveLength(149)
    expect(shortcutHits(spots, 'toilet')).toHaveLength(47)
    expect(shortcutHits(spots, 'zamzam').map(h => h.title)).toEqual(['Zamzam filling point'])
  })
})

describe('default view', () => {
  it('Makkah: the outline of the gates, about 500 × 600 m around the Ka\'bah, without the lone gate 5 far to the south-west', () => {
    const ring = mainMosque(makkah), p = projector(makkah.center), b = boxOf(ring.map(p.fwd))
    expect(b[2] - b[0]).toBeGreaterThan(400); expect(b[2] - b[0]).toBeLessThan(700)
    expect(b[3] - b[1]).toBeGreaterThan(500); expect(b[3] - b[1]).toBeLessThan(700)
    const gate5 = makkah.features.find(f => f.k === 'gate' && f.ref === '5')!
    expect(ring).not.toContain('p' in gate5 ? gate5.p : null)
    expect(b[0] < 0 && b[2] > 0 && b[1] < 0 && b[3] > 0).toBe(true) // contains the Ka'bah
  })
  it("Madinah: the Prophet's Mosque polygon", () => {
    const ring = mainMosque(madinah)
    expect(madinah.features.find(f => f.k === 'mosque' && f.name === "Prophet's Mosque" && f.a[0] === ring)).toBeTruthy()
  })
  it('fitView centres the box in the free part of the screen', () => {
    const v = fitView([-100, -200, 100, 200], { w: 400, h: 600, top: 60, bottom: 140, side: 20 })
    expect(v.k).toBeCloseTo(1) // 400 px free height for 400 m
    expect(v.x).toBe(200); expect(v.y).toBe(260) // centre of 60..460
    expect(fitView([0, 0, 1, 1], { w: 400, h: 600, top: 0, bottom: 0, side: 0 }, 5).k).toBe(5)
  })
  it('hull keeps the outer points only', () => {
    expect(hull([[0, 0], [2, 0], [1, 1], [2, 2], [0, 2], [1, 0]])).toEqual([[0, 0], [2, 0], [2, 2], [0, 2]])
  })
})

describe('placeLabels', () => {
  it('keeps the most important label where boxes collide, tries the next box, and drops labels off screen', () => {
    const items = [
      { pri: 5, boxes: [[10, 10, 60, 26]] as Box[] }, // collides with the landmark
      { pri: 2, boxes: [[20, 12, 80, 28]] as Box[] }, // landmark: wins
      { pri: 4, boxes: [[30, 14, 90, 30], [30, 40, 90, 56]] as Box[] }, // first box taken, second free
      { pri: 1, boxes: [[380, 10, 420, 26]] as Box[] }, // off the 400 px screen
    ]
    expect(placeLabels(items, 400, 300)).toEqual([-1, 0, 1, -1])
  })
  it('always keeps obstacles, even touching each other, and keeps labels off them', () => {
    const items = [
      { pri: -1, boxes: [[0, 0, 400, 66]] as Box[] }, // search pill
      { pri: -1, boxes: [[330, 66, 400, 170]] as Box[] }, // round buttons, touching the pill
      { pri: 2, boxes: [[316, 100, 360, 118], [256, 100, 300, 118]] as Box[] }, // under the buttons: goes left
      { pri: 2, boxes: [[20, 50, 80, 68]] as Box[] }, // under the pill: dropped
    ]
    expect(placeLabels(items, 400, 600)).toEqual([0, 0, 1, -1])
  })
})

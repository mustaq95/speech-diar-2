// Pure map helpers: distance, direction, a local projection, and place search.
import type { LonLat, Place, PlaceCat } from '../data/mapData'
import { fold } from './search'

const R = 6371008.8 // mean Earth radius, metres
const rad = (d: number) => (d * Math.PI) / 180

/** Great-circle distance in metres. */
export function distance([lon1, lat1]: LonLat, [lon2, lat2]: LonLat): number {
  const a = Math.sin(rad(lat2 - lat1) / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lon2 - lon1) / 2) ** 2
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)))
}

/** Initial bearing from a to b, degrees clockwise from north (0–360). */
export function bearing([lon1, lat1]: LonLat, [lon2, lat2]: LonLat): number {
  const y = Math.sin(rad(lon2 - lon1)) * Math.cos(rad(lat2))
  const x = Math.cos(rad(lat1)) * Math.sin(rad(lat2)) - Math.sin(rad(lat1)) * Math.cos(rad(lat2)) * Math.cos(rad(lon2 - lon1))
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360
}

export const compass = (deg: number) => ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round((((deg % 360) + 360) % 360) / 45) % 8]
export const fmtDist = (m: number) => (m < 950 ? `${Math.max(5, Math.round(m / 5) * 5)} m` : `${(m / 1000).toFixed(m < 9950 ? 1 : 0)} km`)
export const ago = (at: number, now = Date.now()) => { const m = Math.floor((now - at) / 60_000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : `${Math.floor(m / 60)} h ago` }

/** Equirectangular projection to metres around a centre (x east, y south, like SVG). Accurate to well under 1% across a city. */
export function projector([lon0, lat0]: LonLat) {
  const m = (Math.PI / 180) * R, kx = m * Math.cos(rad(lat0))
  return {
    fwd: ([lon, lat]: LonLat): [number, number] => [(lon - lon0) * kx, (lat0 - lat) * m],
    inv: ([x, y]: [number, number]): LonLat => [lon0 + x / kx, lat0 - y / m],
  }
}

// Search: case, accents, Arabic short vowels and letter variants are ignored.
export const foldText = (s: string) => fold(s).replace(/[ً-ٰٟـ]/g, '').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
const hays = new WeakMap<Place, string>()
const hay = (p: Place) => {
  let h = hays.get(p)
  if (h == null) hays.set(p, (h = foldText([p.name, p.nameAr, p.info?.brand, p.info?.cuisine].filter(Boolean).join(' '))))
  return h
}

/** Places whose name (English or Arabic), brand or cuisine contains every word of the query, in the chosen categories (none chosen = all). */
export function filterPlaces(places: Place[], query: string, cats: ReadonlySet<PlaceCat>): Place[] {
  const words = foldText(query).split(/\s+/).filter(Boolean)
  return places.filter(p => (!cats.size || cats.has(p.cat)) && words.every(w => hay(p).includes(w)))
}

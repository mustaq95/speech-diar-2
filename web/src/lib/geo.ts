// Pure map helpers: distance, direction, a local projection, search, and view and label geometry.
import { catInfo, type LonLat, type MapFeature, type ShortcutId } from '../data/mapData'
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
export const foldText = (s: string) => fold(s).replace(/[ً-ٰٟـ]/g, '').replace(/ى/g, 'ي').replace(/ة/g, 'ه')

export const walkMin = (m: number) => Math.max(1, Math.round(m / 75)) // ~75 m a minute: an easy pace in a crowd
export const fmtWalk = (m: number) => { const n = walkMin(m); return n < 60 ? `${n} min walk` : `${Math.floor(n / 60)} h ${n % 60} min walk` }

// ---- Spots: gates, landmarks and places, the things one can search, list, label and tap ----
export type Spot = Extract<MapFeature, { p: LonLat }>
export type Hit = { f: Spot; kind: 'gate' | 'landmark' | 'place'; title: string; badge?: string; rank: number } // rank: label importance, 0 = most

// Well-known landmarks: display name and importance. Others keep their map name and rank 5.
const LANDMARKS: [RegExp, string, number][] = [
  [/^kaaba$/i, "Ka'bah", 0], [/^green dome$/i, 'Green Dome', 0], [/^rawda/i, 'Rawdah', 1], [/^tomb of prophet/i, "Prophet's tomb", 1],
  [/^maqam ibrahim$/i, 'Maqam Ibrahim', 2], [/^as safa$/i, 'As Safa', 2], [/^al marwa$/i, 'Al Marwa', 2], [/zamzam filling/i, 'Zamzam filling point', 2],
  [/^black stone$/i, 'Black Stone', 3],
]
const refsOf = (ref?: string) => ref?.split(/\s*,\s*/).filter(Boolean) ?? []

/** "Gate 79 · King Fahd" from ref "79" and name "King Fahd Gate - 79": the numbers first, then the name without them. */
export function gateTitle(ref?: string, name?: string): string {
  const refs = refsOf(ref)
  let rest = name ?? ''
  for (const r of refs) rest = rest.replace(new RegExp(`\\b${r}\\b`, 'g'), '')
  rest = rest.replace(/\b(gates?|door)\b/gi, '')
  const parts = rest.split(/\s+[-–]\s*|\s*[-–]\s+|\s*,\s*/).map(x => x.trim()).filter(x => /[\p{L}\p{N}]/u.test(x))
  const head = refs.length > 1 ? `Gates ${refs.join(', ')}` : refs.length ? `Gate ${refs[0]}` : 'Gate'
  return [head, ...parts].join(' · ')
}

export function hitOf(f: Spot): Hit {
  if (f.k === 'place') {
    const one = catInfo(f.cat).one
    return { f, kind: 'place', title: !f.name ? one : /^\d+$/.test(f.name) ? `${one} ${f.name}` : f.name, rank: 9 }
  }
  if (f.k === 'gate') { const r = refsOf(f.ref); return { f, kind: 'gate', title: gateTitle(f.ref, f.name), badge: r.length > 1 ? `${r[0]}–${r.at(-1)}` : r[0], rank: 6 } }
  const m = LANDMARKS.find(([re]) => re.test(f.name ?? ''))
  return { f, kind: 'landmark', title: m?.[1] ?? f.name ?? '', rank: m?.[2] ?? 5 }
}

/** Every place, and every gate and landmark with a name or number. */
export const spotsOf = (features: MapFeature[]): Hit[] =>
  features.flatMap(f => ('p' in f && (f.k === 'place' || f.name?.trim() || (f.k === 'gate' && f.ref)) ? [hitOf(f)] : []))

export const shortcutHits = (hits: Hit[], id: ShortcutId) => hits.filter(h =>
  id === 'gate' ? h.kind === 'gate' : id === 'zamzam' ? h.kind === 'landmark' && /zamzam/i.test(h.f.name ?? '') : h.f.k === 'place' && h.f.cat === id)

const hays = new WeakMap<Spot, string>()
const hayOf = (h: Hit) => {
  let s = hays.get(h.f)
  if (s == null) {
    const f = h.f, extra = f.k === 'place' ? [f.nameAr, f.info?.brand, f.info?.cuisine] : f.k === 'gate' ? [f.ref] : []
    hays.set(f, (s = foldText([h.title, f.name, ...extra].filter(Boolean).join(' '))))
  }
  return s
}

export type Row = { hit: Hit; d: number | null }
/** Spots matching every word of the query (all of them for an empty query), best first, then nearest (or by name when `here` is unknown).
 *  A number matches whole numbers only, so "79" finds gate 79 but not 179. Landmarks come before gates, gates before places,
 *  and within each an exact hit (gate number, or a name starting with the query) comes first. */
export function rankHits(hits: Hit[], query: string, here: LonLat | null): Row[] {
  const q = foldText(query).trim(), words = q.split(/\s+/).filter(Boolean)
  const rows: (Row & { t: number })[] = []
  for (const hit of hits) {
    let t = 0
    if (words.length) {
      const hay = hayOf(hit), toks = hay.split(/[^\p{L}\p{N}]+/u)
      if (!words.every(w => (/^\d+$/.test(w) ? toks.includes(w) : hay.includes(w)))) continue
      const exact = [hit.title, hit.f.name ?? ''].some(n => foldText(n).startsWith(q)) || (hit.f.k === 'gate' && words.some(w => refsOf(hit.f.k === 'gate' ? hit.f.ref : '').includes(w)))
      t = { landmark: 0, gate: 2, place: 4 }[hit.kind] + (exact ? 0 : 1)
    }
    rows.push({ hit, d: here ? distance(here, hit.f.p) : null, t })
  }
  return rows.sort((a, b) => a.t - b.t || (a.d != null && b.d != null ? a.d - b.d : a.hit.title.localeCompare(b.hit.title)))
}

// ---- View geometry (projected metres and screen pixels) ----
export type XY = [number, number]
export type Box = [number, number, number, number] // x0, y0, x1, y1

export const boxOf = (pts: XY[]): Box => pts.reduce<Box>((b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)], [Infinity, Infinity, -Infinity, -Infinity])

/** Convex hull (monotone chain), counter-clockwise. */
export function hull(pts: XY[]): XY[] {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1])
  if (p.length < 3) return p
  const cross = (o: XY, a: XY, b: XY) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
  const half = (list: XY[]) => { const h: XY[] = []; for (const q of list) { while (h.length >= 2 && cross(h[h.length - 2], h[h.length - 1], q) <= 0) h.pop(); h.push(q) } h.pop(); return h }
  return [...half(p), ...half(p.reverse())]
}

const inside = ([x, y]: XY, ring: XY[]) => {
  let c = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c
  }
  return c
}

/** Outline of the main mosque ([lon, lat] ring): the biggest mosque area around the middle of its gates,
 *  or else the outline of the gates themselves (the Makkah map has no Haram polygon, but its 149 gates ring it). */
export function mainMosque({ center, features }: { center: LonLat; features: MapFeature[] }): LonLat[] {
  const all = features.flatMap(f => (f.k === 'gate' && distance(f.p, center) < 1500 ? [f.p] : []))
  const gates = all.filter(p => all.filter(q => q !== p && distance(p, q) < 120).length >= 2) // a lone gate far out would stretch the outline
  const mid: LonLat = gates.length ? [gates.reduce((s, p) => s + p[0], 0) / gates.length, gates.reduce((s, p) => s + p[1], 0) / gates.length] : center
  const span = (r: LonLat[]) => { const b = boxOf(r); return distance([b[0], b[1]], [b[2], b[3]]) }
  const big = features.flatMap(f => (f.k === 'mosque' && inside(mid, f.a[0]) && span(f.a[0]) > 100 ? [f.a[0]] : [])).sort((a, b) => span(b) - span(a))[0]
  if (big) return big
  if (gates.length >= 3) return hull(gates)
  const [x, y] = center, e = 0.002
  return [[x - e, y - e], [x + e, y - e], [x + e, y + e], [x - e, y + e]]
}

/** The view (scale k in px per metre, offset x/y) that fits box b into the free part of a w×h screen. */
export function fitView(b: Box, vp: { w: number; h: number; top: number; bottom: number; side: number }, kMax = Infinity) {
  const fw = Math.max(vp.w - 2 * vp.side, 40), fh = Math.max(vp.h - vp.top - vp.bottom, 40)
  const k = Math.min(fw / Math.max(b[2] - b[0], 1e-6), fh / Math.max(b[3] - b[1], 1e-6), kMax)
  return { k, x: vp.w / 2 - ((b[0] + b[2]) / 2) * k, y: vp.top + fh / 2 - ((b[1] + b[3]) / 2) * k }
}

/** Greedy label placement. Most important first (lowest pri); each label takes its first candidate box that lies on
 *  the w×h screen and stays `gap` px clear of every box already taken. Items with pri < 0 are fixed obstacles (markers,
 *  floating buttons): always taken. Returns the chosen box index per item, or -1. */
export function placeLabels(items: { pri: number; boxes: Box[] }[], w: number, h: number, gap = 2): number[] {
  const order = items.map((_, i) => i).sort((a, b) => items[a].pri - items[b].pri)
  const taken: Box[] = [], out = items.map(() => -1)
  const free = (b: Box) => b[0] >= 0 && b[1] >= 0 && b[2] <= w && b[3] <= h && taken.every(t => b[0] >= t[2] + gap || b[2] + gap <= t[0] || b[1] >= t[3] + gap || b[3] + gap <= t[1])
  for (const i of order) {
    const j = items[i].pri < 0 ? 0 : items[i].boxes.findIndex(free)
    if (j >= 0) { out[i] = j; taken.push(items[i].boxes[j]) }
  }
  return out
}

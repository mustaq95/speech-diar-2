// Offline city maps: /maps/<city>.json, generated from OpenStreetMap. Coordinates are [lon, lat].
export type LonLat = [number, number]
export type PlaceCat = 'food' | 'cafe' | 'toilet' | 'wudu' | 'hotel' | 'pharmacy' | 'health' | 'atm' | 'money' | 'shop' | 'supermarket' | 'mosque' | 'transport' | 'parking' | 'info' | 'other'
export type Place = { k: 'place'; cat: PlaceCat; name?: string; nameAr?: string; p: LonLat; info?: { cuisine?: string; hours?: string; phone?: string; brand?: string; level?: string } }
export type MapFeature =
  | { k: 'mosque' | 'courtyard' | 'building' | 'water' | 'park'; name?: string; a: LonLat[][] } // area: outer ring first, holes after
  | { k: 'road' | 'path' | 'rail'; name?: string; l: LonLat[] } // line
  | { k: 'gate' | 'poi' | 'station'; name?: string; ref?: string; p: LonLat } // point; gate ref = gate number like "79"
  | Place
export type City = 'makkah' | 'madinah'
export type MapData = { city: City; title: string; center: LonLat; bbox: [number, number, number, number] /* minLon,minLat,maxLon,maxLat */; attribution: string; sample?: boolean; features: MapFeature[] }

export const CITIES: { id: City; label: string }[] = [{ id: 'makkah', label: 'Makkah' }, { id: 'madinah', label: 'Madinah' }]

/** Place types in display order, with marker colours and the name of one unnamed place ("one"). */
export const PLACE_CATS: { cat: PlaceCat; label: string; one: string; color: string }[] = [
  { cat: 'food', label: 'Food', one: 'Restaurant', color: '#f0a493' },
  { cat: 'cafe', label: 'Cafés', one: 'Café', color: '#d9a066' },
  { cat: 'toilet', label: 'Toilets', one: 'Toilets', color: '#7fb2ff' },
  { cat: 'wudu', label: 'Wudu', one: 'Wudu area', color: '#5fd0e0' },
  { cat: 'hotel', label: 'Hotels', one: 'Hotel', color: '#b59cff' },
  { cat: 'pharmacy', label: 'Pharmacy', one: 'Pharmacy', color: '#6ee08a' },
  { cat: 'health', label: 'Health', one: 'Health centre', color: '#ff7a7a' },
  { cat: 'atm', label: 'ATM', one: 'ATM', color: '#e9c98f' },
  { cat: 'money', label: 'Money exchange', one: 'Money exchange', color: '#f5d76e' },
  { cat: 'shop', label: 'Shops', one: 'Shop', color: '#ff9ecf' },
  { cat: 'supermarket', label: 'Supermarkets', one: 'Supermarket', color: '#9be36b' },
  { cat: 'mosque', label: 'Mosques', one: 'Mosque', color: '#8fe3cf' },
  { cat: 'transport', label: 'Transport', one: 'Transport stop', color: '#ffb054' },
  { cat: 'parking', label: 'Parking', one: 'Parking', color: '#9fb4c7' },
]
const OTHER = { info: { label: 'Information', one: 'Information', color: '#c0c0ff' }, other: { label: 'Other', one: 'Place', color: '#93a39f' } }
export const catInfo = (c: PlaceCat) => PLACE_CATS.find(x => x.cat === c) ?? OTHER[c as keyof typeof OTHER] ?? OTHER.other

/** "Find nearby" shortcuts: gate features, points named Zamzam, or a place type. The rest of the place types sit under More. */
export type ShortcutId = 'gate' | 'zamzam' | PlaceCat
export const SHORTCUTS: { id: ShortcutId; label: string; color: string }[] = [
  { id: 'gate', label: 'Gates', color: '#e9c98f' },
  { id: 'toilet', label: 'Toilets', color: '#7fb2ff' },
  { id: 'wudu', label: 'Wudu', color: '#5fd0e0' },
  { id: 'zamzam', label: 'Zamzam', color: '#4fb8ff' },
  { id: 'food', label: 'Food', color: '#f0a493' },
  { id: 'pharmacy', label: 'Pharmacy', color: '#6ee08a' },
  { id: 'atm', label: 'ATM', color: '#e9c98f' },
  { id: 'hotel', label: 'Hotels', color: '#b59cff' },
  { id: 'health', label: 'Health', color: '#ff7a7a' },
  { id: 'transport', label: 'Transport', color: '#ffb054' },
]
export const MORE_CATS: PlaceCat[] = ['cafe', 'money', 'shop', 'supermarket', 'mosque', 'parking', 'info']
export const shortcutInfo = (id: ShortcutId) => SHORTCUTS.find(s => s.id === id) ?? catInfo(id as PlaceCat)

const cache = new Map<City, Promise<MapData>>()
/** The city's map, fetched once per session (the service worker keeps it for offline use). */
export function loadMap(city: City): Promise<MapData> {
  let p = cache.get(city)
  if (!p) {
    p = fetch(`${import.meta.env.BASE_URL}maps/${city}.json`).then(r => { if (!r.ok) throw new Error(String(r.status)); return r.json() as Promise<MapData> })
    p.catch(() => cache.delete(city)) // let a later visit retry
    cache.set(city, p)
  }
  return p
}

// Prayer times computed on the device with adhan. Every function takes the date or `now`, like time.ts.
import { CalculationMethod, Coordinates, Madhab, PrayerTimes } from 'adhan'
import type { CityKey } from '../data/trip'
import { place, ymd } from './time'

export type PrayerName = 'Fajr' | 'Sunrise' | 'Dhuhr' | 'Asr' | 'Maghrib' | 'Isha'
export type Prayer = { name: PrayerName; at: Date }

// Timezone strings are literal (not imported from time.ts) so the two modules can import each other safely.
export const CITY: Record<CityKey, { lat: number; lng: number; method: 'Dubai' | 'UmmAlQura'; tz: string }> = {
  auh: { lat: 24.4539, lng: 54.3773, method: 'Dubai', tz: 'Asia/Dubai' },
  mk: { lat: 21.4225, lng: 39.8262, method: 'UmmAlQura', tz: 'Asia/Riyadh' }, // Masjid al-Haram
  md: { lat: 24.4672, lng: 39.6111, method: 'UmmAlQura', tz: 'Asia/Riyadh' }, // Masjid an-Nabawi
}
const NAMES: PrayerName[] = ['Fajr', 'Sunrise', 'Dhuhr', 'Asr', 'Maghrib', 'Isha']
const BY_PLACE: Record<string, CityKey> = { 'Abu Dhabi': 'auh', Makkah: 'mk', Madinah: 'md' }

/** The six times for a city's local date 'YYYY-MM-DD'. */
export function prayerTimes(city: CityKey, dayId: string): Prayer[] {
  const c = CITY[city], [y, m, d] = dayId.split('-').map(Number)
  const params = CalculationMethod[c.method]()
  params.madhab = Madhab.Shafi
  // adhan reads the date's local y/m/d, so build it in the runtime's own timezone.
  const pt = new PrayerTimes(new Coordinates(c.lat, c.lng), new Date(y, m - 1, d), params)
  return NAMES.map(name => ({ name, at: pt[name.toLowerCase() as Lowercase<PrayerName>] }))
}

/** The city whose prayer times the plan uses for a trip day. 5 Dec uses Madinah, where the day's prayer items are. */
export const cityOnDay = (dayId: string): CityKey => (dayId <= '2026-12-01' || dayId > '2026-12-07' ? 'auh' : dayId <= '2026-12-04' ? 'mk' : 'md')

/** The next of the five daily prayers where the travellers are, or null while flying. */
export function nextPrayer(now: Date): (Prayer & { city: CityKey; secondsLeft: number }) | null {
  const city = BY_PLACE[place(now)[0]]
  if (!city) return null
  const day = ymd(now, CITY[city].tz), tomorrow = new Date(Date.parse(day + 'T12:00:00Z') + 864e5).toISOString().slice(0, 10)
  const p = [...prayerTimes(city, day), ...prayerTimes(city, tomorrow)].find(x => x.name !== 'Sunrise' && x.at > now)!
  return { ...p, city, secondsLeft: Math.max(0, Math.floor((+p.at - +now) / 1000)) }
}

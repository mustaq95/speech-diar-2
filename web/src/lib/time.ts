// Pure time logic. Every function takes `now` so it can be tested and previewed (?now=ISO).
import { DAYS, FLIGHTS, MILESTONES, type Milestone, type PlanItem } from '../data/trip'
import { cityOnDay, prayerTimes, type PrayerName } from './prayer'

export const DUBAI = 'Asia/Dubai'
export const RIYADH = 'Asia/Riyadh'

export const tzOfAirport = (code: string) => (code === 'AUH' ? DUBAI : RIYADH)
export const ymd = (d: Date, tz: string) => d.toLocaleDateString('en-CA', { timeZone: tz })
export const hm = (d: Date | string, tz: string) => new Date(d).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: tz })
// Built from parts: Safari writes "Tue, 1 Dec" and Chrome "Tue 1 Dec"; this is "Tue 1 Dec" everywhere.
export const dayLabel = (d: Date | string, tz: string) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: tz }).formatToParts(new Date(d)).map(x => [x.type, x.value]))
  return `${p.weekday} ${p.day} ${p.month}`
}
export const minutesOfDay = (d: Date, tz: string) => { const [h, m] = hm(d, tz).split(':'); return +h * 60 + +m }

/** Where the travellers are, from the flight times. Returns [label, timezone]. */
export function place(now: Date): [string, string] {
  const [out, back] = FLIGHTS
  if (FLIGHTS.some(f => now >= new Date(f.dep) && now < new Date(f.arr))) return ['In the air', now < new Date(out.arr) ? DUBAI : RIYADH]
  if (now < new Date(out.arr) || now >= new Date(back.arr)) return ['Abu Dhabi', DUBAI]
  return now >= new Date('2026-12-05T10:15:00+03:00') ? ['Madinah', RIYADH] : ['Makkah', RIYADH]
}

/** The trip day to show as "today", clamped to the trip. */
export function todayId(now: Date): string {
  const t = ymd(now, place(now)[1])
  return t < DAYS[0].id ? DAYS[0].id : t > DAYS.at(-1)!.id ? DAYS.at(-1)!.id : t
}

export const dayTz = (id: string) => (id === DAYS[0].id ? DUBAI : RIYADH)

// Rough start minutes for plan words that are not prayers.
const APPROX: Record<string, number> = { Morning: 540, Day: 780, Midday: 750, Slot: 600, Evening: 1110, Night: 1260 }
// Prayer words: [prayer, minutes after it], using that day's computed times.
const PRAYER_WORD: Record<string, [PrayerName, number]> = { Fajr: ['Fajr', 0], 'After Fajr': ['Fajr', 30], Dhuhr: ['Dhuhr', 0], Asr: ['Asr', 0], Maghrib: ['Maghrib', 0], Isha: ['Isha', 0] }
const ABU_DHABI_LOCAL = new Set(['2026-12-07|16:55']) // landing time printed in Abu Dhabi time

/** Start minute of each item on the day's own clock, or null when the time is unknown. */
export function startMinutes(dayId: string, items: PlanItem[]): (number | null)[] {
  const times = (city: ReturnType<typeof cityOnDay>) => Object.fromEntries(prayerTimes(city, dayId).map(p => [p.name, minutesOfDay(p.at, dayTz(dayId))]))
  const pray = times(cityOnDay(dayId))
  if (dayId === '2026-12-05') pray.Fajr = times('mk').Fajr // travel day: Fajr and the farewell Tawaf are still in Makkah
  let prev: number | null = null
  return items.map(({ time }) => {
    const t = time.trim(), m = t.match(/(\d{1,2}):(\d{2})/), w = PRAYER_WORD[t]
    let v: number | null = m ? +m[1] * 60 + +m[2] : w ? pray[w[0]] + w[1] : t in APPROX ? APPROX[t] : t === 'After' && prev != null ? prev + 45 : null
    if (v != null && ABU_DHABI_LOCAL.has(`${dayId}|${t}`)) v -= 60
    if (v != null) prev = v
    return v
  })
}

export type LiveState = { state: '' | 'past' | 'now' | 'next'; label: string }

/** Done / Now / Next for each plan item. Days already over are all "past"; future days have no state. */
export function liveStates(dayId: string, items: PlanItem[], now: Date): LiveState[] {
  const tz = dayTz(dayId), today = ymd(now, tz)
  if (today > dayId) return items.map(() => ({ state: 'past', label: '' }))
  if (today < dayId) return items.map(() => ({ state: '', label: '' }))
  const starts = startMinutes(dayId, items), cur = minutesOfDay(now, tz)
  const ends = starts.map((m, i) => {
    if (m == null) return null
    const nx = starts.slice(i + 1).find(x => x != null && x > m)
    return Math.min(nx ?? m + 90, m + 120) // an item is "now" for at most 2 hours
  })
  let nextSet = false
  return starts.map((s, i): LiveState => {
    if (s == null) return { state: '', label: '' }
    if (ends[i]! <= cur) return { state: 'past', label: 'Done' }
    if (s <= cur) return { state: 'now', label: 'Now' }
    if (nextSet) return { state: '', label: '' }
    nextSet = true
    const d = s - cur
    return { state: 'next', label: 'In ' + (d >= 60 ? `${Math.floor(d / 60)}h ${d % 60}m` : `${d}m`) }
  })
}

/** The next milestone with its headline filled in, or null once the trip is over. */
export function nextMilestone(now: Date): (Milestone & { text: string; secondsLeft: number }) | null {
  const m = MILESTONES.find(x => new Date(x.at) > now)
  if (!m) return null
  const dd = (Date.parse(ymd(new Date(m.at), DUBAI)) - Date.parse(ymd(now, DUBAI))) / 864e5
  const when = dd <= 0 ? 'Tonight' : dd === 1 ? 'Tomorrow night' : `In ${dd} days,`
  return { ...m, text: m.headline.replace('{when}', when), secondsLeft: Math.max(0, Math.floor((Date.parse(m.at) - +now) / 1000)) }
}

export const splitSeconds = (s: number) => [Math.floor(s / 86400), Math.floor((s % 86400) / 3600), Math.floor((s % 3600) / 60), s % 60]

export const greeting = (now: Date) => { const h = minutesOfDay(now, place(now)[1]) / 60; return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening' }

import type { CityKey } from '../data/trip'
import { CITY, prayerTimes } from '../lib/prayer'
import { hm, ymd } from '../lib/time'

/** The day's prayer times for one city. On that city's today, the next prayer is highlighted. */
export default function PrayerStrip({ city, dayId, now }: { city: CityKey; dayId: string; now: Date }) {
  const tz = CITY[city].tz, times = prayerTimes(city, dayId)
  const next = ymd(now, tz) === dayId ? times.find(p => p.name !== 'Sunrise' && p.at > now) : undefined
  return (
    <ul className="prayers">
      {times.map(p => (
        <li key={p.name} className={p.name === 'Sunrise' ? 'sun' : p === next ? 'on' : undefined} aria-current={p === next ? 'time' : undefined}>
          <span>{p.name}</span><b>{hm(p.at, tz)}</b>
        </li>
      ))}
    </ul>
  )
}

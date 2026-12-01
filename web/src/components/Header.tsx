import { TRAVELLERS } from '../data/trip'
import { useNow } from '../lib/hooks'
import { dayLabel, greeting, hm, place } from '../lib/time'

export default function Header() {
  const now = useNow(), [city, tz] = place(now)
  return (
    <header>
      <div className="me">
        <div className="av" aria-hidden="true"><span>{TRAVELLERS.m[0]}</span><span>{TRAVELLERS.g[0]}</span></div>
        <div><p id="greet">{greeting(now)}</p><b>{TRAVELLERS.m} &amp; {TRAVELLERS.g}</b></div>
      </div>
      <div className="clock" id="clock"><span>{city}, {dayLabel(now, tz)}</span>{hm(now, tz)}</div>
    </header>
  )
}

import PlanList from '../components/PlanList'
import PrayerStrip from '../components/PrayerStrip'
import { CITY_NAME, DAYS, FLIGHTS, LIVE_FORECAST, type PlanItem } from '../data/trip'
import { useNow, useStored } from '../lib/hooks'
import { CITY, cityOnDay, nextPrayer } from '../lib/prayer'
import { dayLabel, hm, nextMilestone, splitSeconds, todayId, tzOfAirport } from '../lib/time'
import { useWeather, weatherFor } from '../lib/weather'

const noon = (id: string) => id + 'T12:00:00+03:00'
const inTime = (s: number) => { const m = Math.ceil(s / 60); return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m` }

// Keyed by day so useStored reads the new day's key after midnight instead of writing the old list into it.
function TodayPlan({ id, items, now }: { id: string; items: PlanItem[]; now: Date }) {
  const [list] = useStored('events.' + id, items)
  return <PlanList dayId={id} items={list} now={now} />
}

export default function Today() {
  const now = useNow(), id = todayId(now), d = DAYS.find(x => x.id === id)!
  const w = weatherFor(id, d.weather, useWeather())[0]
  const [rites] = useStored('rites', [] as number[])
  const m = nextMilestone(now)
  const np = nextPrayer(now), pc = np?.city ?? cityOnDay(id)
  return (
    <>
      <div className="status">
        <svg className="k" viewBox="0 0 160 160" aria-hidden="true"><defs><linearGradient id="kg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#e9c98f" /><stop offset="1" stopColor="#e9c98f" stopOpacity="0" /></linearGradient></defs><circle cx="80" cy="80" r="70" fill="none" stroke="url(#kg)" strokeWidth=".8" strokeDasharray="2 5" /><circle cx="80" cy="80" r="52" fill="none" stroke="url(#kg)" strokeWidth=".8" /><rect x="58" y="56" width="44" height="48" rx="2" fill="#0b0f0e" stroke="#e9c98f" strokeWidth=".8" /><rect x="58" y="66" width="44" height="6" fill="#e9c98f" opacity=".9" /></svg>
        <span className="chip"><span className="dot" /><span>{m ? m.phase : 'Home'}</span></span>
        <p className="arh" lang="ar">لَبَّيْكَ اللَّهُمَّ لَبَّيْكَ</p>
        <h1>{m ? m.text : 'Umrah mubarak'}</h1>
        {m && <div className="cd">{splitSeconds(m.secondsLeft).map((v, i) => <div key={i}><b>{String(v).padStart(2, '0')}</b><span>{['days', 'hrs', 'min', 'sec'][i]}</span></div>)}</div>}
        <p className="nx">{m ? m.until : 'May Allah accept it and invite you back.'}</p>
      </div>
      <div className="row2">
        <div className="tile wxT">
          <p className="lbl">{CITY_NAME[w.city]}</p>
          <div className="big">{w.max}°<small> / {w.min}°</small></div>
          <p>{w.icon} {w.live ? 'Live forecast' : <>Typical for {dayLabel(noon(id), 'Asia/Riyadh')}<br /><a href={LIVE_FORECAST[w.city]} target="_blank" rel="noopener">Live forecast</a></>}</p>
        </div>
        <div className="quick">
          <a className="qa" href="#/count"><span className="ic"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><circle cx="12" cy="12" r="9" strokeDasharray="4 3" /></svg></span><span>Counter<small>Tawaf and Sa‘i</small></span></a>
          <a className="qa" href="#/umrah"><span className="ic"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round"><path d="M4 9l8-4 8 4v10H4z" /></svg></span><span>Rites<small>{rites.length} of 6 done</small></span></a>
        </div>
      </div>
      <div className="tile prayer">
        <div className="hd">
          <p className="lbl">Prayer times, {CITY_NAME[pc]}</p>
          <p className="np">{np ? <>{np.name} at {hm(np.at, CITY[pc].tz)}<small>, in {inTime(np.secondsLeft)}</small></> : 'In the air'}</p>
        </div>
        <PrayerStrip city={pc} dayId={id} now={now} />
      </div>
      <div className="tile flights">
        <div className="hd"><p className="lbl">Flights</p><span className="badge">Confirmed</span></div>
        {FLIGHTS.map(f => (
          <div key={f.no} className={new Date(f.arr) < now ? 'fl done' : 'fl'}>
            <div><p className="ap">{f.from}</p><p className="tm">{hm(f.dep, tzOfAirport(f.from))}, {dayLabel(f.dep, tzOfAirport(f.from))}</p></div>
            <div className="mid"><span className="no">{f.no}</span><svg viewBox="0 0 120 14" preserveAspectRatio="none" aria-hidden="true"><path d="M2 7h116" stroke="currentColor" strokeDasharray="3 4" /><circle cx="60" cy="7" r="3.5" fill="#e9c98f" /></svg>{f.dur}</div>
            <div className="r"><p className="ap">{f.to}</p><p className="tm">{hm(f.arr, tzOfAirport(f.to))}</p></div>
          </div>
        ))}
      </div>
      <div className="tile list">
        <p className="lbl" style={{ marginBottom: 6 }}>Today’s plan: {d.title}, {dayLabel(noon(id), 'Asia/Riyadh')}</p>
        <TodayPlan key={id} id={id} items={d.items} now={now} />
      </div>
    </>
  )
}

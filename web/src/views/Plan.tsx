import { useState, type FormEvent } from 'react'
import PlanList from '../components/PlanList'
import PrayerStrip from '../components/PrayerStrip'
import { CITY_NAME, DAYS, LIVE_FORECAST, type Day } from '../data/trip'
import { useNow } from '../lib/hooks'
import { useSynced } from '../lib/sync'
import { cityOnDay } from '../lib/prayer'
import { todayId } from '../lib/time'
import { useWeather, weatherFor, type WeatherResponse } from '../lib/weather'

const tip = (max: number) => (max >= 30 ? 'Hot by midday. Do Tawaf after Isha or before Fajr.' : 'Mild days and cool nights. Bring a light layer for Fajr.')

function DayPlan({ d, now, live }: { d: Day; now: Date; live: WeatherResponse | null }) {
  const [items, setItems] = useSynced('events.' + d.id, d.items)
  const [time, setTime] = useState(''), [title, setTitle] = useState('')
  const wx = weatherFor(d.id, d.weather, live)
  const add = (e: FormEvent) => {
    e.preventDefault()
    if (!title.trim()) return
    setItems(p => [...p, { time: time.trim() || '—', title: title.trim(), note: '' }])
    setTime(''); setTitle('')
  }
  return (
    <>
      <div className="dayhd"><div><p className="lbl">{d.city}</p><h2>{d.title}</h2></div><span className="ar" lang="ar">{d.ar}</span></div>
      <div className="wxrow">{wx.map(w => <a key={w.city} className="wxp" href={LIVE_FORECAST[w.city]} target="_blank" rel="noopener" style={{ textDecoration: 'none', color: 'inherit' }}>{w.icon} {w.max}° / {w.min}° <span>{CITY_NAME[w.city]}</span></a>)}</div>
      <div><p className="lbl" style={{ marginBottom: 6 }}>Prayer times, {CITY_NAME[cityOnDay(d.id)]}</p><PrayerStrip city={cityOnDay(d.id)} dayId={d.id} now={now} /></div>
      <p className="tip">{tip(Math.max(...wx.map(w => w.max)))}</p>
      <div className="tile list">
        <PlanList dayId={d.id} items={items} now={now} onDelete={i => setItems(p => p.filter((_, j) => j !== i))} />
        <form className="add" onSubmit={add}>
          <input className="t" placeholder="Time" aria-label="Time" value={time} onChange={e => setTime(e.target.value)} />
          <input placeholder="Add to this day" aria-label="New plan item" required value={title} onChange={e => setTitle(e.target.value)} />
          <button className="btn">Add</button>
        </form>
      </div>
    </>
  )
}

export default function Plan() {
  const now = useNow(), t = todayId(now), live = useWeather()
  // Remember the chosen day through reloads (this session only), so an item added to Friday is still on screen after a reload.
  const [sel, setSelState] = useState<string | null>(() => { try { return sessionStorage.getItem('up.plan.day') } catch { return null } })
  const setSel = (v: string) => { setSelState(v); try { sessionStorage.setItem('up.plan.day', v) } catch { /* private mode */ } }
  const id = sel ?? t, d = DAYS.find(x => x.id === id)!
  return (
    <>
      <div className="days">{DAYS.map(x => {
        const dt = new Date(x.id + 'T12:00:00+03:00')
        return <button key={x.id} className={[x.id === id && 'on', x.id === t && 'today'].filter(Boolean).join(' ')} onClick={() => setSel(x.id)}>
          {dt.toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'Asia/Riyadh' })}<b>{dt.getUTCDate()}</b><i>{weatherFor(x.id, x.weather, live)[0].max}°</i>
        </button>
      })}</div>
      <DayPlan key={id} d={d} now={now} live={live} />
      <p className="lbl" style={{ textAlign: 'center', fontWeight: 600, letterSpacing: '.04em', textTransform: 'none' }}>
        Flights are confirmed. The rest is a suggested plan. {live ? 'Weather is a live forecast.' : 'Weather shows typical temperatures.'}
      </p>
    </>
  )
}

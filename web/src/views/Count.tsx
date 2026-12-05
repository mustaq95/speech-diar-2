import { useEffect, useRef, useState } from 'react'
import { MADINAH, TRAVELLERS, roundDuas } from '../data/trip'
import { duasForRound, groups, type BookDuas } from '../data/bookDuas'
import { currentTime, useStored } from '../lib/hooks'
import { place } from '../lib/time'
import { Icon } from '../components/map/icons'
import Seg from '../components/Seg'
import { PopNumber, SuccessCheck, SwapText } from '../components/Motion'
import { BookDuaCard, DuaCard, SourceSwitch, useBook, useSource } from '../components/Duas'

const C = 2 * Math.PI * 86, GAP = 22 // gap must exceed the round caps' overlap
const SEG = C / 7 - GAP

export default function Count() {
  const [picked, setCity] = useStored<'makkah' | 'madinah' | null>('count.city', null)
  const city = picked ?? (place(currentTime())[0] === 'Madinah' ? 'madinah' : 'makkah') // follows the trip until you choose
  return <div className="ctr">
    <div className="cityh">
      <h2>{city === 'makkah' ? 'Makkah' : 'Madinah'}</h2>
      <button className="cswap" onClick={() => setCity(city === 'makkah' ? 'madinah' : 'makkah')} aria-label={`Switch to ${city === 'makkah' ? 'Madinah' : 'Makkah'}`}><Icon name="swap" />{city === 'makkah' ? 'Madinah' : 'Makkah'}</button>
    </div>
    {city === 'makkah' ? <Counter /> : <Madinah />}
  </div>
}

/** Masjid an-Nabawi: the Salam to the Prophet ﷺ and the other du'as, Sunnah or the book's. */
function Madinah() {
  const all = useBook(), [src, setSrc] = useSource()
  const gs = all ? groups(all, MADINAH.book) : [], book = gs.length > 0 // an older saved list has no Madinah du'as
  return <>
    {book && <SourceSwitch src={src} setSrc={setSrc} />}
    <section className="rdua" aria-label="Du‘as in Madinah">
      <p className="lbl">{book && src === 'book' ? 'From Rafiq-ul-Haramayn' : 'Masjid an-Nabawi'}</p>
      {book && src === 'book'
        ? gs.map(g => <div key={g.heading}><h3>{g.heading}</h3>{g.duas.map(d => <BookDuaCard key={d.id} d={d} />)}</div>)
        : MADINAH.duas.map(k => <DuaCard key={k} k={k} />)}
      <div className="stepcard"><ul>{MADINAH.points.map((p, i) => <li key={i}><span>{p.who && <span className={`who ${p.who}`}>{TRAVELLERS[p.who]}</span>}{p.text}</span></li>)}</ul></div>
    </section>
  </>
}

function Counter() {
  const [mode, setMode] = useStored<'tawaf' | 'sai'>('mode', 'tawaf')
  const [tawaf, setTawaf] = useStored('n.tawaf', 0)
  const [sai, setSai] = useStored('n.sai', 0)
  const [n, setN] = mode === 'sai' ? [sai, setSai] : [tawaf, setTawaf]
  const [armed, setArmed] = useState(false)
  const book = useBook(), [src, setSrc] = useSource()
  const timer = useRef(0)
  useEffect(() => () => clearTimeout(timer.current), [])

  const tap = () => { if (n < 7) { setN(n + 1); navigator.vibrate?.(n === 6 ? [60, 60, 140] : 25) } }
  const reset = () => {
    clearTimeout(timer.current)
    if (armed) { setN(0); setArmed(false) }
    else { setArmed(true); timer.current = window.setTimeout(() => setArmed(false), 3000) }
  }
  const pick = (m: 'tawaf' | 'sai') => { setMode(m); setArmed(false); clearTimeout(timer.current) }

  const hint = n >= 7 ? 'Complete. Alhamdulillah'
    : mode === 'tawaf' ? (n === 0 ? 'Start at the Black Stone' : n < 3 ? 'Men: brisk walk' : 'Walk normally')
    : (n % 2 === 0 ? 'Safa → Marwah' : 'Marwah → Safa')

  return <>
    <Seg value={mode} options={[['tawaf', 'Tawaf'], ['sai', 'Sa‘i']]} onChange={pick} label="Counting" />
    <div className="ring">
      <svg viewBox="0 0 200 200">
        <defs><linearGradient id="rg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#e9c98f" /><stop offset="1" stopColor="#8fe3cf" /></linearGradient></defs>
        {Array.from({ length: 7 }, (_, i) => <circle key={i} cx="100" cy="100" r="86" stroke={i < n ? 'url(#rg)' : '#233130'} strokeDasharray={`${SEG} ${C - SEG}`} strokeDashoffset={-i * C / 7 - GAP / 2} />)}
      </svg>
      <button className="tap" aria-label="Add one round" onClick={tap}>
        <small>{mode === 'tawaf' ? 'Round' : 'Length'}</small><b><PopNumber value={n} /></b><small>of 7</small>
        <SwapText text={hint} />{n >= 7 && <SuccessCheck size={22} />}
      </button>
    </div>
    <p className="msg">{n >= 7 ? (mode === 'tawaf' ? 'Now pray two rak‘ah and drink Zamzam.' : 'Sa‘i done. Next: halq or taqsir.') : 'Tap the circle after each round.'}</p>
    <div className="ctrl">
      <button className="btn ghost" onClick={() => setN(Math.max(0, n - 1))}>Undo</button>
      <button className="btn ghost" onClick={reset}>{armed ? 'Tap again' : 'Reset'}</button>
    </div>
    {n < 7 && book && <SourceSwitch src={src} setSrc={setSrc} />}
    {n < 7 && book && src === 'book' && <BookRound mode={mode} round={n + 1} all={book} />}
    {n < 7 && (!book || src === 'sunnah') && (() => { const r = roundDuas(mode, n + 1); return (
      <section className="rdua" aria-label="Du‘as for this round">
        <p className="lbl">Du‘as for this {mode === 'tawaf' ? 'round' : 'length'}</p>
        <h3>{r.title}</h3>
        {r.keys.map(k => <DuaCard key={k} k={k} />)}
        <p className="note">No du‘a is fixed for a particular round, so these repeat each time. Add your own du‘as, in any language.</p>
      </section>
    ) })()}
  </>
}

/** The round's du'as from Rafiq-ul-Haramayn: the ones said every round first, then this round's own. */
function BookRound({ mode, round, all }: { mode: 'tawaf' | 'sai'; round: number; all: BookDuas }) {
  const parts = duasForRound(all, mode, round)
  return (
    <section className="rdua" aria-label="Du‘as for this round">
      <p className="lbl">From Rafiq-ul-Haramayn</p>
      {parts.map(p => <div key={p.heading}>
        <h3>{p.heading}</h3>
        {p.duas.map(d => <BookDuaCard key={d.id} d={d} />)}
      </div>)}
      {mode === 'sai' && <p className="note">The book gives the same du‘as for every length of Sa‘i.</p>}
    </section>
  )
}

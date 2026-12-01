import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { DUAS, roundDuas } from '../data/trip'
import { bookDuas, duasForRound, loadBookDuas, type BookDua, type BookDuas } from '../data/bookDuas'
import { useStored } from '../lib/hooks'

const C = 2 * Math.PI * 86, GAP = 22 // gap must exceed the round caps' overlap
const SEG = C / 7 - GAP

export default function Count() {
  const [mode, setMode] = useStored<'tawaf' | 'sai'>('mode', 'tawaf')
  const [tawaf, setTawaf] = useStored('n.tawaf', 0)
  const [sai, setSai] = useStored('n.sai', 0)
  const [n, setN] = mode === 'sai' ? [sai, setSai] : [tawaf, setTawaf]
  const [armed, setArmed] = useState(false)
  const [book, setBook] = useState<BookDuas | null>(bookDuas)
  const [src, setSrc] = useStored<'book' | 'sunnah'>('duas.source', 'book')
  useEffect(() => { if (!book) loadBookDuas().then(setBook, () => {}) }, [book]) // falls back to the short du'as below if offline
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

  return <div className="ctr">
    <div className="seg">
      <button className={mode === 'tawaf' ? 'on' : ''} onClick={() => pick('tawaf')}>Tawaf</button>
      <button className={mode === 'sai' ? 'on' : ''} onClick={() => pick('sai')}>Sa‘i</button>
    </div>
    <div className="ring">
      <svg viewBox="0 0 200 200">
        <defs><linearGradient id="rg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#e9c98f" /><stop offset="1" stopColor="#8fe3cf" /></linearGradient></defs>
        {Array.from({ length: 7 }, (_, i) => <circle key={i} cx="100" cy="100" r="86" stroke={i < n ? 'url(#rg)' : '#233130'} strokeDasharray={`${SEG} ${C - SEG}`} strokeDashoffset={-i * C / 7 - GAP / 2} />)}
      </svg>
      <button className="tap" aria-label="Add one round" onClick={tap}>
        <small>{mode === 'tawaf' ? 'Round' : 'Length'}</small><b>{n}</b><small>of 7</small>
        <span>{hint}</span>
      </button>
    </div>
    <p className="msg">{n >= 7 ? (mode === 'tawaf' ? 'Now pray two rak‘ah and drink Zamzam.' : 'Sa‘i done. Next: halq or taqsir.') : 'Tap the circle after each round.'}</p>
    <div className="ctrl">
      <button className="btn ghost" onClick={() => setN(Math.max(0, n - 1))}>Undo</button>
      <button className="btn ghost" onClick={reset}>{armed ? 'Tap again' : 'Reset'}</button>
    </div>
    {n < 7 && book && <div className="seg dsrc" role="group" aria-label="Which du‘as">
      <button className={src === 'sunnah' ? 'on' : ''} aria-pressed={src === 'sunnah'} onClick={() => setSrc('sunnah')}>Sunnah only</button>
      <button className={src === 'book' ? 'on' : ''} aria-pressed={src === 'book'} onClick={() => setSrc('book')}>Book’s du‘as</button>
    </div>}
    {n < 7 && book && src === 'book' && <BookRound mode={mode} round={n + 1} all={book} />}
    {n < 7 && (!book || src === 'sunnah') && (() => { const r = roundDuas(mode, n + 1); return (
      <section className="rdua" aria-label="Du‘as for this round">
        <p className="lbl">Du‘as for this {mode === 'tawaf' ? 'round' : 'length'}</p>
        <h3>{r.title}</h3>
        {r.keys.map(k => { const d = DUAS[k]; return (
          <div className="dua" key={k}><p className="w">{d.when}</p><p className="a" lang="ar">{d.ar}</p><p className="t">{d.tr}</p><p className="e">{d.en}</p></div>
        ) })}
        <p className="note">No du‘a is fixed for a particular round, so these repeat each time. Add your own du‘as, in any language.</p>
      </section>
    ) })()}
  </div>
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

function BookDuaCard({ d }: { d: BookDua }) {
  const go = useNavigate()
  const open = () => {
    try { localStorage.setItem('up.read.book', JSON.stringify('en')); localStorage.setItem('up.read.page.en', JSON.stringify(d.page)) } catch { /* private mode */ }
    go('/read')
  }
  const long = d.en.length > 500
  return (
    <div className="dua bdua">
      <p className="w">{d.when}</p>
      {d.imgs.map(i => <img key={i.src} src={i.src} width={i.w} height={i.h} alt={i === d.imgs[0] ? `${d.title}, in Arabic` : ''} loading="lazy" />)}
      {d.tr && <p className="t">{d.tr}</p>}
      {long ? <details><summary>English translation</summary><p className="e">{d.en}</p></details> : <p className="e">{d.en}</p>}
      <button className="bookref" onClick={open}>Open in the book, page {d.page}</button>
    </div>
  )
}

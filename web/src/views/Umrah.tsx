import { useEffect, useRef } from 'react'
import { RITES, TRAVELLERS } from '../data/trip'
import { DuaCard } from '../components/Duas'
import { SuccessCheck } from '../components/Motion'
import { useStored } from '../lib/hooks'
import { useSynced } from '../lib/sync'

export default function Umrah() {
  const [step, setStep] = useStored('step', 0)
  const [done, setDone] = useSynced('rites', [] as number[])
  const top = useRef<HTMLHeadingElement>(null)
  const last = RITES.length - 1
  const s = Math.min(Math.max(step, 0), last)
  const r = RITES[s], ok = done.includes(s)
  const prev = useRef(s), dir = useRef<'fwd' | 'back' | null>(null) // the step card slides in from the side you're heading
  if (prev.current !== s) { dir.current = s < prev.current ? 'back' : 'fwd'; prev.current = s }

  useEffect(() => { const v = top.current?.closest('.view'); if (v) v.scrollTop = 0 }, [s])

  return <>
    <h2 ref={top}>Your Umrah, step by step</h2>
    <div className="umrah">
    <ol className="steplist" aria-label="Steps">
      {RITES.map((x, i) => <li key={i}><button className={i === s ? 'cur' : done.includes(i) ? 'ok' : ''} aria-current={i === s ? 'step' : undefined} onClick={() => setStep(i)}>
        <span className="num">{done.includes(i) ? '✓' : i + 1}</span><span><b>{x.title}</b><small>{x.sub}</small></span>
      </button></li>)}
    </ol>
    <div className="umain">
    <div className="steps">
      {RITES.map((x, i) => <button key={i} className={i === s ? 'cur' : done.includes(i) ? 'ok' : ''} aria-label={`Step ${i + 1}: ${x.title}`} onClick={() => setStep(i)} />)}
    </div>
    <div key={s} className={'stepcard' + (dir.current ? ' t-page-in' : '')} data-dir={dir.current ?? undefined}>
      <p className="n">Step {s + 1} of {RITES.length}{ok && <span className="badge done" style={{ margin: 0 }}>Done<SuccessCheck size={12} /></span>}</p>
      <h3>{r.title}</h3><p className="s">{r.sub}</p>
      <ul>{r.points.map((p, i) => <li key={i}><span>{p.who && <span className={`who ${p.who}`}>{TRAVELLERS[p.who]}</span>}{p.text}</span></li>)}</ul>
      {(r.duas ?? []).map(k => <DuaCard key={k} k={k} />)}
    </div>
    <div className="nav2">
      <button className="btn ghost" disabled={s === 0} style={s === 0 ? { opacity: .4 } : undefined} onClick={() => setStep(s - 1)}>Back</button>
      <button className={`btn ${ok ? 'ghost' : 'sand'}`} onClick={() => setDone(ok ? done.filter(x => x !== s) : [...done, s])}>{ok ? 'Undo done' : 'Mark as done'}</button>
      <button className="btn ghost" disabled={s === last} style={s === last ? { opacity: .4 } : undefined} onClick={() => setStep(s + 1)}>Next</button>
    </div>
    </div>
    </div>
  </>
}

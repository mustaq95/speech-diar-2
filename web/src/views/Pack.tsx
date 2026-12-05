import { useRef, useState, type FormEvent } from 'react'
import { PACK } from '../data/trip'
import { useSynced } from '../lib/sync'

export default function Pack() {
  const [items, setItems] = useSynced('pack', PACK)
  const [packed, setPacked] = useSynced('packed', [] as string[])
  const [text, setText] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const got = packed.filter(x => items.includes(x))

  const toggle = (t: string, on: boolean) => setPacked(p => on ? [...p.filter(x => x !== t), t] : p.filter(x => x !== t))
  const add = (e: FormEvent) => {
    e.preventDefault()
    const n = text.trim()
    if (n) { setItems(it => [...it, n]); setText('') }
    input.current?.focus()
  }

  return <>
    <h2>Packing list</h2>
    <div className="prog"><div className="bar"><i style={{ width: `${items.length ? got.length / items.length * 100 : 0}%` }} /></div><span>{got.length}/{items.length}</span></div>
    <div className="tile" style={{ paddingBlock: 6 }}>
      {items.map((p, i) => <div className="chk" key={i + p}>
        <label htmlFor={`pk${i}`}><span className="t-check cbox"><input type="checkbox" id={`pk${i}`} checked={got.includes(p)} onChange={e => toggle(p, e.target.checked)} /><svg viewBox="0 0 10.1668 10.1668" aria-hidden="true"><path d="M1 5.52L3.92 9.17L9.17 1" /></svg></span><span>{p}</span></label>
        <button className="del" aria-label={`Delete ${p}`} onClick={() => setItems(it => it.filter((_, j) => j !== i))}>×</button>
      </div>)}
      <form className="add" style={{ marginBlock: '10px 8px' }} onSubmit={add}>
        <input ref={input} value={text} onChange={e => setText(e.target.value)} placeholder="Add an item" aria-label="New packing item" required />
        <button className="btn">Add</button>
      </form>
    </div>
  </>
}

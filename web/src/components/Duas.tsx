// Du'a cards shared by the Umrah steps and the Tawaf/Sa'i counter, and the "Sunnah only / Book's du'as" switch.
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { DUAS } from '../data/trip'
import { bookDuas, loadBookDuas, type BookDua, type BookDuas } from '../data/bookDuas'
import { useStored } from '../lib/hooks'

/** The book's du'as once loaded; null while loading or offline (then only the Sunnah du'as show). */
export function useBook() {
  const [book, setBook] = useState<BookDuas | null>(bookDuas)
  useEffect(() => { if (!book) loadBookDuas().then(setBook, () => {}) }, [book])
  return book
}

export const useSource = () => useStored<'book' | 'sunnah'>('duas.source', 'book')

export function SourceSwitch({ src, setSrc }: { src: 'book' | 'sunnah'; setSrc: (s: 'book' | 'sunnah') => void }) {
  return <div className="seg dsrc" role="group" aria-label="Which du‘as">
    <button className={src === 'sunnah' ? 'on' : ''} aria-pressed={src === 'sunnah'} onClick={() => setSrc('sunnah')}>Sunnah only</button>
    <button className={src === 'book' ? 'on' : ''} aria-pressed={src === 'book'} onClick={() => setSrc('book')}>Book’s du‘as</button>
  </div>
}

export function DuaCard({ k }: { k: string }) {
  const d = DUAS[k]
  return <div className="dua"><p className="w">{d.when}</p><p className="a" lang="ar">{d.ar}</p><p className="t">{d.tr}</p><p className="e">{d.en}</p>{d.ref && <p className="ref">{d.ref}</p>}</div>
}

export function BookDuaCard({ d }: { d: BookDua }) {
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
      {d.ar && <p className="a" lang="ar">{d.ar}</p>}
      {d.tr && <p className="t">{d.tr}</p>}
      {long ? <details><summary>English translation</summary><p className="e">{d.en}</p></details> : <p className="e">{d.en}</p>}
      <button className="bookref" onClick={open}>Open in the book, page {d.page}</button>
    </div>
  )
}

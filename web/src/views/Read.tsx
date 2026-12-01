import { useDeferredValue, useEffect, useRef, useState, type TouchEvent } from 'react'
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist/legacy/build/pdf'
import { BOOKS } from '../data/books'
import { useStored } from '../lib/hooks'
import { searchPages } from '../lib/search'

// Loaded once per book and kept while the app is open, so switching tabs or books is instant.
const docs = new Map<string, Promise<PDFDocumentProxy>>()
const texts = new Map<string, Promise<string[]>>()

function openPdf(url: string) {
  if (!docs.has(url)) {
    docs.set(url, (async () => {
      const [pdfjs, worker] = await Promise.all([import('pdfjs-dist/legacy/build/pdf'), import('pdfjs-dist/legacy/build/pdf.worker.min.js?url')])
      pdfjs.GlobalWorkerOptions.workerSrc = worker.default
      return pdfjs.getDocument(url).promise
    })())
    docs.get(url)!.catch(() => docs.delete(url)) // let "Try again" refetch
  }
  return docs.get(url)!
}
function loadText(url: string) {
  if (!texts.has(url)) {
    texts.set(url, fetch(url).then(r => { if (!r.ok) throw new Error(String(r.status)); return r.json() }))
    texts.get(url)!.catch(() => texts.delete(url))
  }
  return texts.get(url)!
}

const ZOOMS = [1, 1.25, 1.5, 2, 2.5]

export default function Read() {
  const [bookId, setBookId] = useStored('read.book', BOOKS[0].id)
  const book = BOOKS.find(b => b.id === bookId) ?? BOOKS[0]
  const [page, setPage] = useStored('read.page.' + book.id, 1)
  const [zoom, setZoom] = useStored('read.zoom', 0)
  const [query, setQuery] = useState('')
  const q = useDeferredValue(query.trim())
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null)
  const [pages, setPages] = useState<string[] | null>(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [pageInput, setPageInput] = useState(String(page))
  const canvas = useRef<HTMLCanvasElement>(null)
  const frame = useRef<HTMLDivElement>(null)
  const swipe = useRef<number | null>(null)
  const total = doc?.numPages ?? 0

  useEffect(() => { setPageInput(String(page)) }, [page])

  // Open the selected book.
  useEffect(() => {
    let off = false
    setDoc(null); setError('')
    openPdf(book.pdf).then(d => { if (!off) setDoc(d) }, () => { if (!off) setError('Couldn’t open this book. Check your connection and try again.') })
    return () => { off = true }
  }, [book.pdf, attempt])

  // Fetch the search text the first time someone searches this book.
  useEffect(() => {
    if (q.length < 2) return
    let off = false
    setPages(null)
    loadText(book.text).then(p => { if (!off) setPages(p) }, () => { if (!off) setError('Couldn’t load search for this book. Try again.') })
    return () => { off = true }
  }, [book.text, q.length >= 2]) // eslint-disable-line react-hooks/exhaustive-deps

  // Draw the current page sharp for this screen, at the chosen zoom.
  useEffect(() => {
    if (!doc || !canvas.current || !frame.current || q.length >= 2) return
    let task: RenderTask | null = null, off = false
    const n = Math.min(Math.max(1, page), doc.numPages)
    doc.getPage(n).then(p => {
      if (off || !canvas.current || !frame.current) return
      const fit = frame.current.clientWidth / p.getViewport({ scale: 1 }).width
      const vp = p.getViewport({ scale: fit * ZOOMS[zoom] })
      const dpr = Math.min(window.devicePixelRatio || 1, 3)
      const c = canvas.current
      c.width = Math.floor(vp.width * dpr); c.height = Math.floor(vp.height * dpr)
      c.style.width = `${Math.floor(vp.width)}px`; c.style.height = `${Math.floor(vp.height)}px`
      task = p.render({ canvasContext: c.getContext('2d')!, viewport: vp, transform: dpr === 1 ? undefined : [dpr, 0, 0, dpr, 0, 0] })
      task.promise.catch(() => { /* cancelled by a newer page */ })
    })
    return () => { off = true; task?.cancel() }
  }, [doc, page, zoom, q.length >= 2]) // eslint-disable-line react-hooks/exhaustive-deps

  const go = (n: number) => {
    if (!total) return
    setPage(Math.min(Math.max(1, n), total))
    frame.current?.scrollTo({ top: 0, left: 0 })
    frame.current?.closest('.view')?.scrollTo({ top: 0 })
  }
  const onTouchStart = (e: TouchEvent) => { swipe.current = zoom === 0 && e.touches.length === 1 ? e.touches[0].clientX : null }
  const onTouchEnd = (e: TouchEvent) => {
    if (swipe.current == null) return
    const dx = e.changedTouches[0].clientX - swipe.current
    if (Math.abs(dx) > 60) go(page + (dx < 0 ? 1 : -1)) // swipe left for the next page
    swipe.current = null
  }

  const hits = q.length >= 2 && pages ? searchPages(pages, q) : []

  return <div className="read">
    <div className="readbar">
      <label className="sr" htmlFor="book">Book</label>
      <select id="book" value={book.id} onChange={e => { setBookId(e.target.value); setQuery('') }}>
        {BOOKS.map(b => <option key={b.id} value={b.id}>{b.title}</option>)}
      </select>
      <label className="sr" htmlFor="booksearch">Search this book</label>
      <input id="booksearch" type="search" placeholder="Search this book" value={query} onChange={e => setQuery(e.target.value)} autoComplete="off" enterKeyHint="search" />
    </div>

    {error && <p className="readmsg">{error} <button className="btn ghost" onClick={() => { setError(''); setAttempt(a => a + 1) }}>Try again</button></p>}

    {q.length >= 2 ? (
      <div className="results" aria-live="polite">
        {!pages ? <p className="readmsg">Searching…</p>
          : !hits.length ? <p className="readmsg">No pages mention “{q}”. Try a shorter word, like “tawaf” or “ihram”.</p>
          : <>
            <p className="lbl">{hits.length === 80 ? 'First 80 pages' : `${hits.length} page${hits.length > 1 ? 's' : ''}`} mentioning “{q}”</p>
            {hits.map(h => <button key={h.page} className="hit" onClick={() => { setQuery(''); go(h.page) }}>
              <span className="hp">Page {h.page}{h.count > 1 && <small>{h.count} matches</small>}</span>
              <span className="hs">{h.before}<mark>{h.match}</mark>{h.after}</span>
            </button>)}
          </>}
      </div>
    ) : <>
      <div className="pager">
        <button className="btn ghost" onClick={() => go(page - 1)} disabled={!total || page <= 1} aria-label="Previous page">‹</button>
        <form onSubmit={e => { e.preventDefault(); go(parseInt(pageInput, 10) || page) }}>
          <label className="sr" htmlFor="pagenum">Page number</label>
          <input id="pagenum" inputMode="numeric" value={pageInput} onChange={e => setPageInput(e.target.value.replace(/\D/g, ''))} onBlur={() => go(parseInt(pageInput, 10) || page)} />
          <span>of {total || '…'}</span>
        </form>
        <button className="btn ghost" onClick={() => go(page + 1)} disabled={!total || page >= total} aria-label="Next page">›</button>
        <span className="zoom">
          <button className="btn ghost" onClick={() => setZoom(z => Math.max(0, z - 1))} disabled={zoom === 0} aria-label="Zoom out">−</button>
          <button className="btn ghost" onClick={() => setZoom(z => Math.min(ZOOMS.length - 1, z + 1))} disabled={zoom === ZOOMS.length - 1} aria-label="Zoom in">+</button>
        </span>
      </div>
      <div className="pageframe" ref={frame} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
        {!doc && !error && <p className="readmsg">Opening the book…</p>}
        <canvas ref={canvas} hidden={!doc} role="img" aria-label={`${book.title}, page ${page}`} />
      </div>
    </>}
  </div>
}

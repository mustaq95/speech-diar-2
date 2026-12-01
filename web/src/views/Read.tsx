import { useDeferredValue, useEffect, useRef, useState } from 'react'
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
  const shownBook = useRef(book.id)
  const [zoom, setZoom] = useStored('read.zoom', 0)
  const [query, setQuery] = useState('')
  const q = useDeferredValue(query.trim())
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null)
  const [text, setText] = useState<{ book: string; pages: string[] } | null>(null)
  const pages = text?.book === book.id ? text.pages : null // never search one book with another's text
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [pageInput, setPageInput] = useState(String(page))
  const frame = useRef<HTMLDivElement>(null)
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
    loadText(book.text).then(p => { if (!off) setText({ book: book.id, pages: p }) }, () => { if (!off) setError('Couldn’t load search for this book. Try again.') })
    return () => { off = true }
  }, [book.id, book.text, q.length >= 2]) // eslint-disable-line react-hooks/exhaustive-deps

  // Continuous scroll: every page gets a placeholder of the right height; PageCanvas draws only those near the screen.
  const searching = q.length >= 2
  const [width, setWidth] = useState(0)
  const [aspect, setAspect] = useState(0) // the real page shape; no pages are laid out until it is known
  useEffect(() => { setAspect(0); doc?.getPage(1).then(p => { const v = p.getViewport({ scale: 1 }); setAspect(v.height / v.width) }) }, [doc])
  const want = useRef(page) // the page to show; scroll events only update it once we have scrolled there
  if (shownBook.current !== book.id) { shownBook.current = book.id; want.current = page } // another book: its own page
  const restoring = useRef(false)
  useEffect(() => {
    const el = frame.current
    if (!el) return
    const ro = new ResizeObserver(() => setWidth(el.clientWidth))
    ro.observe(el); setWidth(el.clientWidth)
    return () => ro.disconnect()
  }, [doc, searching])
  const pageW = Math.floor(width * ZOOMS[zoom]), pageH = Math.round(pageW * aspect), GAP = 10
  const view = () => frame.current?.closest('.view') as HTMLElement | null
  // Page n's scroll position, keeping it clear of the pinned page controls above it.
  const topOf = (n: number) => frame.current!.offsetTop + (n - 1) * (pageH + GAP) - ((frame.current!.previousElementSibling as HTMLElement | null)?.offsetHeight ?? 0) - 8

  // Back on the reader (open, new book, after a search): scroll to the remembered page.
  useEffect(() => {
    if (!doc || !pageH || searching || !frame.current) return
    restoring.current = true
    view()?.scrollTo({ top: topOf(Math.min(Math.max(1, want.current), doc.numPages)) })
    const t = setTimeout(() => { restoring.current = false }, 300) // let layout settle before scrolling counts again
    return () => clearTimeout(t)
  }, [doc, pageH, searching]) // eslint-disable-line react-hooks/exhaustive-deps

  // While scrolling, the page under the top third of the screen is the current page.
  useEffect(() => {
    const v = view()
    if (!v || !doc || !pageH || searching) return
    let raf = 0
    const onScroll = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => {
      if (!frame.current || restoring.current) return
      const n = Math.floor((v.scrollTop + v.clientHeight / 3 - frame.current.offsetTop) / (pageH + GAP)) + 1
      want.current = Math.min(Math.max(1, n), doc.numPages)
      setPage(want.current)
    }) }
    v.addEventListener('scroll', onScroll, { passive: true })
    return () => { v.removeEventListener('scroll', onScroll); cancelAnimationFrame(raf) }
  }, [doc, pageH, searching]) // eslint-disable-line react-hooks/exhaustive-deps

  const go = (n: number) => {
    if (!total) return
    const t = Math.min(Math.max(1, n), total)
    want.current = t
    setPage(t)
    if (frame.current && pageH) view()?.scrollTo({ top: topOf(t) })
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
      <div className="pageframe" ref={frame}>
        {!doc && !error && <p className="readmsg">Opening the book…</p>}
        {doc && pageW > 0 && pageH > 0 && <div className="pages" style={{ width: pageW, gap: GAP }}>
          {Array.from({ length: doc.numPages }, (_, i) => <PageCanvas key={`${book.id}-${i}`} doc={doc} n={i + 1} width={pageW} height={pageH} label={`${book.title}, page ${i + 1}`} />)}
        </div>}
      </div>
    </>}
  </div>
}

/** One page: a placeholder of the right size, drawn only while within about a screen of view and cleared after. */
function PageCanvas({ doc, n, width, height, label }: { doc: PDFDocumentProxy; n: number; width: number; height: number; label: string }) {
  const box = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [near, setNear] = useState(false)
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => setNear(e.isIntersecting), { rootMargin: '1200px 0px' })
    io.observe(box.current!)
    return () => io.disconnect()
  }, [])
  useEffect(() => {
    const c = canvas.current
    if (!near || !c) return
    let task: RenderTask | null = null, off = false
    doc.getPage(n).then(p => {
      if (off) return
      const vp = p.getViewport({ scale: width / p.getViewport({ scale: 1 }).width })
      // Sharp on retina, but capped near 4 megapixels a page: iOS Safari kills tabs that hold too much canvas memory.
      const px = Math.min(window.devicePixelRatio || 1, 3, Math.sqrt(4e6 / (vp.width * vp.height)))
      c.width = Math.floor(vp.width * px); c.height = Math.floor(vp.height * px)
      task = p.render({ canvasContext: c.getContext('2d')!, viewport: vp, transform: px === 1 ? undefined : [px, 0, 0, px, 0, 0] })
      task.promise.catch(() => { /* scrolled away or zoom changed */ })
    })
    return () => { off = true; task?.cancel(); c.width = 0; c.height = 0 } // free the memory once far away
  }, [near, doc, n, width])
  return <div ref={box} className="pg" style={{ height }}>
    <canvas ref={canvas} role="img" aria-label={label} style={{ width, height }} />
  </div>
}

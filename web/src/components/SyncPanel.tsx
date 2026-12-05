import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { useNow } from '../lib/hooks'
import { useReveal } from './Motion'
import { checkStatus, createTripCode, joinTrip, leaveTrip, syncNow, useSyncStatus, type SyncStatus } from '../lib/sync'

function ago(t: number) {
  const m = Math.floor((Date.now() - t) / 60_000)
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : `${Math.floor(m / 60)} h ago`
}

function statusLine(s: SyncStatus) {
  if (s.state === 'offline') return "Offline. Changes will sync when you're back online."
  if (s.state === 'error') return s.error ?? 'Sync failed.'
  if (s.state === 'synced' && s.lastSynced) return `Synced ${ago(s.lastSynced)}`
  return 'Syncing…'
}

/** Select an element's text so it can be copied by hand when the clipboard is blocked. */
function select(el: HTMLElement | null) {
  const sel = window.getSelection()
  if (!el || !sel) return
  const r = document.createRange()
  r.selectNodeContents(el)
  sel.removeAllRanges()
  sel.addRange(r)
}

export default function SyncPanel({ onClose: done }: { onClose: () => void }) {
  const s = useSyncStatus()
  const [open, onClose] = useReveal(done, '--panel-close-dur', 350)
  useNow() // keeps "Synced 2 min ago" current
  const box = useRef<HTMLDivElement>(null), field = useRef<HTMLInputElement>(null), codeEl = useRef<HTMLParagraphElement>(null), linkEl = useRef<HTMLParagraphElement>(null)
  const [input, setInput] = useState(''), [bad, setBad] = useState(false), [copied, setCopied] = useState('')
  const link = s.code ? `${location.origin}/?trip=${s.code}` : ''
  const opened = useRef(Date.now()) // iPhone can deliver the opening tap to the backdrop that just appeared under the finger; ignore it

  useEffect(() => {
    const back = document.activeElement as HTMLElement | null
    if (s.enabled === null) void checkStatus()
    return () => back?.focus()
  }, [])
  // Focus the first control whenever the content changes shape (no code / code / not set up).
  useEffect(() => { box.current?.querySelector<HTMLElement>('button,input')?.focus() }, [s.enabled === false, !!s.code])

  const copy = (text: string, what: string, el: HTMLElement | null) => {
    (navigator.clipboard?.writeText(text) ?? Promise.reject()).then(() => { setCopied(what); setTimeout(() => setCopied(''), 2000) }, () => select(el))
  }
  const join = (e: FormEvent) => {
    e.preventDefault()
    if (!joinTrip(input)) { const el = field.current; el?.classList.remove('is-shaking'); void el?.offsetWidth; el?.classList.add('is-shaking'); return setBad(true) }
    setInput(''); setBad(false)
  }
  const keys = (e: KeyboardEvent) => {
    if (e.key === 'Escape') return onClose()
    if (e.key !== 'Tab') return
    // Keep Tab inside the sheet.
    const f = box.current?.querySelectorAll<HTMLElement>('button,input')
    if (!f?.length) return
    const first = f[0], last = f[f.length - 1]
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
  }

  return (
    <div className="sheet-bg" data-open={open} onClick={e => e.target === e.currentTarget && Date.now() - opened.current > 500 && onClose()} onKeyDown={keys}>
      <div className="sheet t-panel-slide" data-open={open} ref={box} role="dialog" aria-modal="true" aria-labelledby="sync-title">
        <h3 id="sync-title">Sync between phones</h3>
        {s.enabled === false ? (
          <>
            <p>Sync isn't switched on yet, so each phone keeps its own copy. Everything you add is saved on this phone.</p>
            <p className="lbl">To switch it on (once, about 2 minutes): in Vercel open the umrah-pass project, then Storage › Create Database › Upstash for Redis, and connect it to umrah-pass.</p>
            <button className="btn ghost" onClick={onClose}>Close</button>
          </>
        ) : !s.code ? (
          <>
            <p>Share one trip code so your plan, packing list and Umrah progress stay the same on both phones.</p>
            <button className="btn sand" onClick={() => joinTrip(createTripCode())}>Create trip code</button>
            <form className="add" onSubmit={join} noValidate>
              <input ref={field} className="t-input" onAnimationEnd={e => e.currentTarget.classList.remove('is-shaking')} aria-label="Join with a code" value={input} placeholder="Join with a code" autoComplete="off" autoCapitalize="characters" spellCheck={false}
                aria-invalid={bad} aria-describedby={bad ? 'sync-bad' : undefined} onChange={e => { setInput(e.target.value); setBad(false) }} />
              <button className="btn" type="submit">Join</button>
            </form>
            {bad && <p className="sync-bad" id="sync-bad">Enter the code from the other phone, like ABCD-EFGH-JKMN.</p>}
          </>
        ) : (
          <>
            <div>
              <p className="lbl">Trip code</p>
              <div className="sync-row">
                <p className="sync-code" ref={codeEl}>{s.code}</p>
                <button className="btn ghost" onClick={() => copy(s.code!, 'code', codeEl.current)}>{copied === 'code' ? 'Copied' : 'Copy'}</button>
              </div>
            </div>
            <div>
              <p className="lbl">Link for the other phone</p>
              <div className="sync-row">
                <p className="sync-link" ref={linkEl}>{link}</p>
                <button className="btn ghost" onClick={() => copy(link, 'link', linkEl.current)}>{copied === 'link' ? 'Copied' : 'Copy link'}</button>
              </div>
            </div>
            <p className={'sync-line ' + s.state} role="status">{statusLine(s)}</p>
            <div className="sync-actions">
              <button className="btn" onClick={() => void syncNow()}>Sync now</button>
              <button className="btn ghost" onClick={leaveTrip}>Stop syncing on this phone</button>
            </div>
          </>
        )}
        <button className="sync-x" onClick={onClose} aria-label="Close">×</button>
      </div>
    </div>
  )
}

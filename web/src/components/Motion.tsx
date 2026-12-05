// React wiring for the transitions.dev snippets in transitions.css.
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'

/** A duration token from :root, in ms (so JS timing follows the CSS). */
export const cssMs = (name: string, fallback: number) => {
  const raw = getComputedStyle(document.documentElement).getPropertyValue(name).trim(), v = parseFloat(raw)
  return !Number.isFinite(v) ? fallback : raw.endsWith('ms') ? v : raw.endsWith('s') ? v * 1000 : v // the minifier turns 350ms into .35s
}

/** Tabs sliding: moves `.t-tabs-pill` inside `bar` onto its `.on` item; snaps on first paint and on resize. */
export function usePill(bar: RefObject<HTMLElement>, key: unknown) {
  const first = useRef(true)
  const move = (animate: boolean) => {
    const b = bar.current, pill = b?.querySelector<HTMLElement>('.t-tabs-pill')
    if (!b || !pill) return
    const t = b.querySelector<HTMLElement>(':scope > .on')
    pill.style.opacity = t ? '' : '0'
    if (!t) return
    const set = () => { pill.style.translate = `${t.offsetLeft}px 0`; pill.style.width = `${t.offsetWidth}px`; pill.style.top = `${t.offsetTop}px`; pill.style.height = `${t.offsetHeight}px` }
    if (animate) {
      // Liquid glass: the pill stretches along its path while it travels, then settles (more for a longer trip)
      const d = Math.abs(t.offsetLeft - parseFloat(pill.style.translate || '0'))
      if (d > 4 && !matchMedia('(prefers-reduced-motion: reduce)').matches)
        pill.animate([{ scale: '1 1' }, { scale: `${1 + Math.min(0.22, d / 500)} ${1 - Math.min(0.12, d / 900)}`, offset: 0.3 }, { scale: '1 1' }],
          { duration: cssMs('--tabs-dur', 250), easing: 'ease-out' })
      return set()
    }
    const prev = pill.style.transition
    pill.style.transition = 'none'; set(); void pill.offsetWidth; pill.style.transition = prev
  }
  useLayoutEffect(() => { move(!first.current); first.current = false }, [key])
  useEffect(() => {
    const b = bar.current
    if (!b) return
    const ro = new ResizeObserver(() => move(false)) // fonts loading and rotation change the items' widths
    ro.observe(b)
    return () => ro.disconnect()
  }, [])
}

/** Open on the next frame (so the open transition runs), and close by transitioning out before unmounting. */
export function useReveal(onClose: () => void, closeVar: string, closeFallback: number) {
  const [open, setOpen] = useState(false)
  useEffect(() => { const r = requestAnimationFrame(() => requestAnimationFrame(() => setOpen(true))); return () => cancelAnimationFrame(r) }, [])
  const timer = useRef(0)
  useEffect(() => () => clearTimeout(timer.current), [])
  const close = () => { if (!open && timer.current) return; setOpen(false); timer.current = window.setTimeout(onClose, cssMs(closeVar, closeFallback)) }
  return [open, close] as const
}

/** Number pop-in: the changed digits swap on a 3D drum. */
export function PopNumber({ value }: { value: number }) {
  const prev = useRef(String(value)), [from, setFrom] = useState<string | null>(null)
  const now = String(value)
  useLayoutEffect(() => { if (prev.current !== now) { setFrom(prev.current); prev.current = now } }, [now])
  if (from == null) return <span className="t-digit-group">{now}</span>
  let same = 0
  while (same < from.length && same < now.length && from[same] === now[same]) same++
  return <span className="t-digit-group is-animating" key={now}>{[...now].map((ch, i) => {
    if (i < same) return <span key={i} className="t-digit" data-same="">{ch}</span>
    const end = now.length - 1 - i, old = from[from.length - (now.length - i)]
    return <span key={i} className="t-digit-slot" data-stagger={end === 1 ? '1' : end === 0 ? '2' : undefined}>
      {old && <span className="t-digit-old" data-d={old} aria-hidden="true" />}<span className="t-digit">{ch}</span>
    </span>
  })}</span>
}

/** Text states swap: old text leaves up with a blur, the new one rises in. */
export function SwapText({ text, className = '' }: { text: string; className?: string }) {
  const el = useRef<HTMLSpanElement>(null), [shown, setShown] = useState(text)
  useEffect(() => {
    if (text === shown) { el.current?.classList.remove('is-exit'); return }
    const e = el.current!
    e.classList.add('is-exit')
    const t = setTimeout(() => {
      e.classList.remove('is-exit'); e.classList.add('is-enter-start')
      setShown(text)
    }, cssMs('--text-swap-dur', 150))
    return () => clearTimeout(t)
  }, [text])
  useLayoutEffect(() => { const e = el.current!; if (e.classList.contains('is-enter-start')) { void e.offsetHeight; e.classList.remove('is-enter-start') } }, [shown])
  return <span ref={el} className={'t-text-swap ' + className} aria-live="polite">{shown}</span>
}

/** Success check: fades, turns, bobs and draws itself in when mounted. */
export function SuccessCheck({ size = 20 }: { size?: number }) {
  const path = useRef<SVGPathElement>(null)
  useLayoutEffect(() => { const p = path.current; if (p) { const len = String(Math.ceil(p.getTotalLength()) + 1); p.style.strokeDasharray = len; p.style.strokeDashoffset = len } }, [])
  return <span className="t-success-check" data-state="in" aria-hidden="true">
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path ref={path} d="M5 12.5l4.5 4.5L19 7.5" /></svg>
  </span>
}

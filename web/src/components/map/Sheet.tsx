// Bottom sheet with three heights (peek, half, full). Drag the top strip, or tap the handle to step through them.
// Only the sheet's transform changes while dragging, so it stays smooth; React hears about the new height once, on release.
import { useRef, type PointerEvent as RPointerEvent, type ReactNode, type RefObject } from 'react'
import { project, spring } from '../../lib/spring'

export type Snap = 'peek' | 'half' | 'full'
export type Sizes = Record<Snap, number>
const SNAPS: Snap[] = ['peek', 'half', 'full']
const NEXT: Record<Snap, Snap> = { peek: 'half', half: 'full', full: 'peek' }

/** Sheet heights for a map area H px tall: a fixed peek, then about half and most of the map. */
export const sheetSizes = (H: number): Sizes => {
  const peek = Math.min(180, Math.round(H * 0.5))
  return { peek, half: Math.max(peek + 60, Math.round(H * 0.45)), full: Math.max(peek + 120, Math.round(H * 0.85)) }
}

export default function Sheet({ sizes, snap, onSnap, under, hidden, head, children, bodyRef }: {
  sizes: Sizes; snap: Snap; onSnap: (s: Snap) => void
  under: number // px the sheet continues below the map, behind the tab bar
  hidden: number // px cut off the sheet's bottom so it doesn't show below the map (0 where the tab bar covers it)
  head: ReactNode; children: ReactNode; bodyRef?: RefObject<HTMLDivElement>
}) {
  const el = useRef<HTMLDivElement>(null)
  const show = (h: number) => { if (el.current) el.current.style.transform = `translate3d(0,${Math.round(sizes.full - h)}px,0)` }
  /** The height on screen right now, even mid-animation (so a grab never jumps). */
  const shown = () => el.current ? sizes.full - new DOMMatrix(getComputedStyle(el.current).transform).m42 : sizes[snap]
  /** One transition for the sheet and its body's clip; '' goes back to the stylesheet's spring. */
  const ease = (t: string) => {
    const s = el.current, b = s?.querySelector<HTMLElement>('.sh-body')
    if (!s || !b || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    s.style.transition = t ? `transform ${t}` : ''; b.style.transition = t ? `clip-path ${t}` : ''
    if (t && t !== '0s') s.addEventListener('transitionend', e => { if (e.target === s) ease('') }, { once: true })
  }

  // Follow the pointer on window from pointerdown, so a fast drag that leaves the strip still counts and the
  // buttons in the strip still get their clicks (no pointer capture).
  const down = (e: RPointerEvent) => {
    if (e.button > 0) return
    // Touching a moving sheet stops it under the finger (Apple: every animation can be grabbed mid-flight).
    const now = shown(), moving = Math.abs(now - sizes[snap]) > 1
    if (moving) { ease('0s'); show(now) }
    const d = { id: e.pointerId, y0: e.clientY, h0: now, h: now, y: e.clientY, t: e.timeStamp, v: 0, on: false }
    const move = (e: PointerEvent) => {
      if (e.pointerId !== d.id) return
      const dy = e.clientY - d.y0
      if (!d.on) {
        if (Math.abs(dy) < 8) return // a tap, not a drag
        d.on = true; ease(''); el.current?.classList.add('drag') // the stylesheet's .drag turns transitions off
      }
      if (e.timeStamp > d.t) d.v = (e.clientY - d.y) / (e.timeStamp - d.t)
      d.y = e.clientY; d.t = e.timeStamp
      const h = d.h0 - dy, lo = sizes.peek, hi = sizes.full
      d.h = h > hi ? hi + (h - hi) / 4 : h < lo ? lo - (lo - h) / 4 : h // rubber band past the ends
      show(d.h)
    }
    const up = (e: PointerEvent) => {
      if (e.pointerId !== d.id) return
      removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up)
      if (!d.on) { if (moving) { ease(`${spring(1, 0.3).ms}ms ${spring(1, 0.3).easing}`); show(sizes[snap]) } return } // a tap: carry on
      el.current?.classList.remove('drag')
      // Snap to the height nearest where the flick would come to rest, then keep the finger's speed into the spring.
      const v = e.timeStamp - d.t > 80 ? 0 : d.v // a finger that stopped before lifting threw nothing
      const aim = d.h - project(v)
      const to = SNAPS.reduce((a, b) => (Math.abs(sizes[b] - aim) < Math.abs(sizes[a] - aim) ? b : a))
      const gap = sizes[to] - d.h, rel = Math.abs(gap) > 1 ? Math.max(-30, Math.min(30, (-v * 1000) / gap)) : 0
      const sp = spring(Math.abs(v) > 0.3 ? 0.8 : 1, 0.3, rel) // bounce only when a flick carried momentum
      ease(`${sp.ms}ms ${sp.easing}`)
      show(sizes[to]); onSnap(to)
      const stop = (e: Event) => e.stopPropagation() // the drag's own click is not a tap on the handle
      addEventListener('click', stop, true); setTimeout(() => removeEventListener('click', stop, true), 0)
    }
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up)
  }

  return <div ref={el} className="msheet" data-snap={snap} style={{ height: sizes.full + under, bottom: -under, transform: `translate3d(0,${sizes.full - sizes[snap]}px,0)` }}>
    <div className="sh-grab" onPointerDown={down}>
      <button className="sh-handle" onClick={() => onSnap(NEXT[snap])} aria-label={`Resize panel (now ${snap === 'peek' ? 'small' : snap === 'half' ? 'half' : 'full'})`}><i /></button>
      {head}
    </div>
    {/* Clipped where nothing covers it (desktop); the clip moves with the sheet (same transition). */}
    <div ref={bodyRef} className="sh-body" style={{ paddingBottom: sizes.full - sizes[snap] + under + 20, clipPath: `inset(0 0 ${sizes.full - sizes[snap] + hidden}px 0)` }}>{children}</div>
  </div>
}

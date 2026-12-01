// Bottom sheet with three heights (peek, half, full). Drag the top strip, or tap the handle to step through them.
// Only the sheet's transform changes while dragging, so it stays smooth; React hears about the new height once, on release.
import { useRef, type PointerEvent as RPointerEvent, type ReactNode, type RefObject } from 'react'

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

  // Follow the pointer on window from pointerdown, so a fast drag that leaves the strip still counts and the
  // buttons in the strip still get their clicks (no pointer capture).
  const down = (e: RPointerEvent) => {
    if (e.button > 0) return
    const d = { id: e.pointerId, y0: e.clientY, h0: sizes[snap], y: e.clientY, t: e.timeStamp, v: 0, on: false }
    const move = (e: PointerEvent) => {
      if (e.pointerId !== d.id) return
      const dy = e.clientY - d.y0
      if (!d.on) {
        if (Math.abs(dy) < 8) return // a tap, not a drag
        d.on = true; el.current?.classList.add('drag')
      }
      if (e.timeStamp > d.t) d.v = (e.clientY - d.y) / (e.timeStamp - d.t)
      d.y = e.clientY; d.t = e.timeStamp
      const h = d.h0 - dy, lo = sizes.peek, hi = sizes.full
      show(h > hi ? hi + (h - hi) / 4 : h < lo ? lo - (lo - h) / 4 : h) // rubber band past the ends
    }
    const up = (e: PointerEvent) => {
      if (e.pointerId !== d.id) return
      removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up)
      if (!d.on) return
      el.current?.classList.remove('drag')
      const h = d.h0 - (e.clientY - d.y0) - d.v * 200 // a flick carries on for ~200 ms
      const to = SNAPS.reduce((a, b) => (Math.abs(sizes[b] - h) < Math.abs(sizes[a] - h) ? b : a))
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

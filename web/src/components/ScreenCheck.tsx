import { useEffect, useRef, useState } from 'react'
import { useReveal } from './Motion'

// Shows what this iPhone reports about its screen, so a screenshot can pin down layout gaps in home-screen mode.
function measure() {
  const probe = document.createElement('div')
  probe.style.cssText = 'position:fixed;visibility:hidden;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)'
  document.body.append(probe)
  const cs = getComputedStyle(probe), px = (v: string) => Math.round(parseFloat(v))
  const safe = `${px(cs.paddingTop)} / ${px(cs.paddingBottom)} / ${px(cs.paddingLeft)} / ${px(cs.paddingRight)}`
  probe.remove()
  const tabs = document.querySelector('.tabs')?.getBoundingClientRect(), app = document.querySelector('.app')?.getBoundingClientRect()
  return [
    ['Home-screen app', String((navigator as Navigator & { standalone?: boolean }).standalone === true || matchMedia('(display-mode: standalone)').matches)],
    ['Screen', `${screen.width} × ${screen.height}`],
    ['Window', `${innerWidth} × ${innerHeight}`],
    ['Visible area', `${Math.round(visualViewport?.width ?? 0)} × ${Math.round(visualViewport?.height ?? 0)}`],
    ['Page height', `${document.documentElement.clientHeight}`],
    ['Safe areas (top / bottom / left / right)', safe],
    ['App box (top → bottom)', app ? `${Math.round(app.top)} → ${Math.round(app.bottom)}` : '–'],
    ['Tab bar (top → bottom)', tabs ? `${Math.round(tabs.top)} → ${Math.round(tabs.bottom)}` : '–'],
    ['Window gap fixed', getComputedStyle(document.documentElement).getPropertyValue('--lift').trim() || '0px'],
    ['Pixel ratio', String(devicePixelRatio)],
    ['Browser', navigator.userAgent.replace(/^Mozilla\/5\.0 /, '')],
  ]
}

export default function ScreenCheck({ onClose: done }: { onClose: () => void }) {
  const [open, onClose] = useReveal(done, '--panel-close-dur', 350)
  const [rows, setRows] = useState(measure)
  const close = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    close.current?.focus()
    const update = () => setRows(measure())
    addEventListener('resize', update)
    return () => removeEventListener('resize', update)
  }, [])
  return (
    <div className="sheet-bg" data-open={open} onClick={e => e.target === e.currentTarget && onClose()} onKeyDown={e => e.key === 'Escape' && onClose()}>
      <div className="sheet t-panel-slide" data-open={open} role="dialog" aria-modal="true" aria-labelledby="sc-title">
        <h3 id="sc-title">Screen check</h3>
        <p>Take a screenshot of this and send it to Claude. It shows exactly how your iPhone sizes the app.</p>
        <dl className="sc">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        <button className="btn ghost" ref={close} onClick={onClose}>Close</button>
      </div>
    </div>
  )
}

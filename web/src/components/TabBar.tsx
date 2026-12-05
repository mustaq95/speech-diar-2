import { useLayoutEffect, useRef } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { usePill } from './Motion'

const s = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' } as const
const TABS = [
  { to: '/today', label: 'Today', icon: <svg viewBox="0 0 24 24" {...s}><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg> },
  { to: '/umrah', label: 'Umrah', icon: <svg viewBox="0 0 24 24" {...s}><path d="M4 9l8-4 8 4v10H4z" /><path d="M4 12h16" /></svg> },
  { to: '/count', label: 'Count', icon: <svg viewBox="0 0 24 24" {...s}><circle cx="12" cy="12" r="9" strokeDasharray="4 3" /><path d="M12 7v5l3 2" /></svg> },
  { to: '/plan', label: 'Plan', icon: <svg viewBox="0 0 24 24" {...s}><rect x="3" y="5" width="18" height="16" rx="3" /><path d="M3 10h18M8 3v4M16 3v4" /></svg> },
  { to: '/read', label: 'Read', icon: <svg viewBox="0 0 24 24" {...s}><path d="M12 6.5C10 5 7 4.5 3.5 5v13c3.5-.5 6.5 0 8.5 1.5 2-1.5 5-2 8.5-1.5V5C17 4.5 14 5 12 6.5z" /><path d="M12 6.5v13" /></svg> },
  { to: '/pack', label: 'Pack', icon: <svg viewBox="0 0 24 24" {...s}><rect x="4" y="7" width="16" height="14" rx="3" /><path d="M9 7V4h6v3M9 13l2 2 4-4" /></svg> },
]

export default function TabBar() {
  const { pathname } = useLocation(), nav = useRef<HTMLElement>(null), last = useRef(-1)
  usePill(nav, pathname)
  useLayoutEffect(() => { // pages slide in from the side of the tab they come from
    const i = TABS.findIndex(t => t.to === pathname)
    if (i >= 0 && last.current >= 0) document.documentElement.dataset.dir = i < last.current ? 'back' : 'fwd'
    if (i >= 0) last.current = i
  }, [pathname])
  return (
    <nav className="tabs" ref={nav} aria-label="Sections">
      <span className="t-tabs-pill" aria-hidden="true" />
      {TABS.map(t => <NavLink key={t.to} to={t.to} className={({ isActive }) => (isActive ? 'on' : '')}>{t.icon}{t.label}</NavLink>)}
    </nav>
  )
}

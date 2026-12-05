import { useEffect, useRef, useState } from 'react'
import { NavLink } from 'react-router-dom'
import { TRAVELLERS } from '../data/trip'
import { useNow } from '../lib/hooks'
import { useSyncStatus } from '../lib/sync'
import { dayLabel, greeting, hm, place } from '../lib/time'
import SyncPanel from './SyncPanel'
import ScreenCheck from './ScreenCheck'

export default function Header() {
  const now = useNow(), [city, tz] = place(now)
  const sync = useSyncStatus(), [open, setOpen] = useState(false), [check, setCheck] = useState(false)
  const el = useRef<HTMLElement>(null)
  useEffect(() => { // screens scroll under the glass header, so they start this far down
    const h = el.current!, ro = new ResizeObserver(() => document.documentElement.style.setProperty('--hh', h.offsetHeight + 'px'))
    ro.observe(h)
    return () => ro.disconnect()
  }, [])
  return (
    <header ref={el}>
      <div className="me">
        <div className="av" aria-hidden="true"><span>{TRAVELLERS.m[0]}</span><span>{TRAVELLERS.g[0]}</span></div>
        <div><p id="greet">{greeting(now)}, {city === 'In the air' ? 'in the air' : city}</p><b>{TRAVELLERS.m} &amp; {TRAVELLERS.g}</b></div>
      </div>
      <div className="hd-r">
        <NavLink to="/map" className={({ isActive }) => 'syncb mapb' + (isActive ? ' on' : '')} aria-label="Map">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 21s-7-6-7-11.5a7 7 0 0 1 14 0C19 15 12 21 12 21z" /><circle cx="12" cy="9.5" r="2.5" />
          </svg>
        </NavLink>
        <button className="syncb" onClick={() => setOpen(true)} aria-label={`Sync: ${sync.state}`} aria-haspopup="dialog" aria-expanded={open}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M20 11a8 8 0 0 0-14.3-4.9L4 8M4 4v4h4M4 13a8 8 0 0 0 14.3 4.9L20 16M20 20v-4h-4" />
          </svg>
          <i className={sync.state} />
        </button>
        <button className="clock" id="clock" onClick={() => setCheck(true)} aria-label={`${dayLabel(now, tz)}, ${hm(now, tz)}. Open screen check`}><span>{dayLabel(now, tz)}</span>{hm(now, tz)}</button>
      </div>
      {open && <SyncPanel onClose={() => setOpen(false)} />}
      {check && <ScreenCheck onClose={() => setCheck(false)} />}
    </header>
  )
}

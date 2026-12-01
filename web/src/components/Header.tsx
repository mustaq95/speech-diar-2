import { useState } from 'react'
import { TRAVELLERS } from '../data/trip'
import { useNow } from '../lib/hooks'
import { useSyncStatus } from '../lib/sync'
import { dayLabel, greeting, hm, place } from '../lib/time'
import SyncPanel from './SyncPanel'

export default function Header() {
  const now = useNow(), [city, tz] = place(now)
  const sync = useSyncStatus(), [open, setOpen] = useState(false)
  return (
    <header>
      <div className="me">
        <div className="av" aria-hidden="true"><span>{TRAVELLERS.m[0]}</span><span>{TRAVELLERS.g[0]}</span></div>
        <div><p id="greet">{greeting(now)}, {city === 'In the air' ? 'in the air' : city}</p><b>{TRAVELLERS.m} &amp; {TRAVELLERS.g}</b></div>
      </div>
      <div className="hd-r">
        <button className="syncb" onClick={() => setOpen(true)} aria-label={`Sync: ${sync.state}`} aria-haspopup="dialog" aria-expanded={open}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M20 11a8 8 0 0 0-14.3-4.9L4 8M4 4v4h4M4 13a8 8 0 0 0 14.3 4.9L20 16M20 20v-4h-4" />
          </svg>
          <i className={sync.state} />
        </button>
        <div className="clock" id="clock"><span>{dayLabel(now, tz)}</span>{hm(now, tz)}</div>
      </div>
      {open && <SyncPanel onClose={() => setOpen(false)} />}
    </header>
  )
}

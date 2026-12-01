import { useCallback, useEffect, useState } from 'react'

// ?now=ISO starts the clock at that moment and keeps it ticking (for previews and tests).
const T0 = Date.now()
const Q = new URLSearchParams(location.search).get('now')
export const currentTime = () => (Q ? new Date(Date.parse(Q) + Date.now() - T0) : new Date())

/** The current time, re-rendering every second. */
export function useNow(): Date {
  const [now, setNow] = useState(currentTime)
  useEffect(() => { const t = setInterval(() => setNow(currentTime()), 1000); return () => clearInterval(t) }, [])
  return now
}

/** State saved to this device's localStorage. Falls back to memory when storage is blocked. */
export function useStored<T>(key: string, initial: T): [T, (v: T | ((p: T) => T)) => void] {
  const k = 'up.' + key
  const read = (): T => { try { const v = localStorage.getItem(k); return v == null ? initial : (JSON.parse(v) as T) } catch { return initial } }
  const [state, setState] = useState(() => ({ k, value: read() }))
  // When the key changes (another day, another list), load that key's value instead of carrying the old one over.
  const current = state.k === k ? state : { k, value: read() }
  if (current !== state) setState(current)
  const set = useCallback((v: T | ((p: T) => T)) => setState(s => {
    const value = typeof v === 'function' ? (v as (p: T) => T)(s.value) : v
    try { localStorage.setItem(s.k, JSON.stringify(value)) } catch { /* storage blocked: keep in memory */ }
    return { k: s.k, value }
  }), [])
  return [current.value, set]
}

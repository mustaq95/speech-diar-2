import { useEffect, useState } from 'react'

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
  const [value, setValue] = useState<T>(() => {
    try { const v = localStorage.getItem(k); return v == null ? initial : (JSON.parse(v) as T) } catch { return initial }
  })
  useEffect(() => { try { localStorage.setItem(k, JSON.stringify(value)) } catch { /* storage blocked: keep in memory */ } }, [k, value])
  return [value, setValue]
}

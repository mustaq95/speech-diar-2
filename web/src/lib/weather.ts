import { useEffect, useState } from 'react'
import type { CityKey, TypicalWeather } from '../data/trip'

/** Shape returned by GET /api/weather (see api/index.py). */
export type WeatherDay = { max: number; min: number; code: number; rain: number }
export type WeatherResponse = { updated: string; source: string; days: Record<string, Partial<Record<CityKey, WeatherDay>>> }
export type ShownWeather = TypicalWeather & { live: boolean; rain?: number }

// WMO weather codes → a small text icon.
export const icon = (code: number) => (code <= 1 ? '☀︎' : code <= 3 ? '⛅︎' : code <= 48 ? '🌫' : code <= 67 || (code >= 80 && code <= 82) ? '🌧' : code >= 95 ? '⛈' : '☁︎')

/** Live forecast from our API, or null while loading / when it fails (callers then show typical values). */
export function useWeather(): WeatherResponse | null {
  const [data, setData] = useState<WeatherResponse | null>(null)
  useEffect(() => {
    let off = false
    fetch('/api/weather').then(r => (r.ok ? r.json() : null)).then(d => { if (!off && d?.days) setData(d) }).catch(() => {})
    return () => { off = true }
  }, [])
  return data
}

/** Merge a day's typical weather with the live forecast when we have it. */
export function weatherFor(dayId: string, typical: TypicalWeather[], live: WeatherResponse | null): ShownWeather[] {
  return typical.map(t => {
    const w = live?.days[dayId]?.[t.city]
    return w ? { city: t.city, icon: icon(w.code), max: Math.round(w.max), min: Math.round(w.min), rain: w.rain, live: true } : { ...t, live: false }
  })
}

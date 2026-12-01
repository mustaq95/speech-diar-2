import { useCallback, useSyncExternalStore } from 'react'
import { useStored } from './hooks'

// Phone-to-phone sync (contract: SYNC.md). Values live in localStorage exactly like useStored ('up.'+key),
// with the last local change time in 'up.t.'+key. Last write wins per key, on the server and here.

type Item = { value: unknown; updated: number }
type SyncState = 'off' | 'syncing' | 'synced' | 'offline' | 'error'
export type SyncStatus = { enabled: boolean | null; code: string | null; state: SyncState; lastSynced: number | null; error?: string }

const SYNCED = /^(events\.\d{4}-\d{2}-\d{2}|pack|packed|rites|meet|loc\.[mg])$/
const CODE = /^[A-Za-z0-9-]{8,64}$/
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
export const isSyncedKey = (key: string) => SYNCED.test(key)

const ls = {
  get: (k: string) => { try { return localStorage.getItem(k) } catch { return null } },
  set: (k: string, v: string) => { try { localStorage.setItem(k, v) } catch { /* storage blocked: keep in memory */ } },
  del: (k: string) => { try { localStorage.removeItem(k) } catch { /* storage blocked */ } },
}

/** A fresh trip code: 12 random characters without look-alikes, as XXXX-XXXX-XXXX. */
export function createTripCode(): string {
  const b = crypto.getRandomValues(new Uint8Array(12))
  const s = Array.from(b, n => ALPHABET[n % ALPHABET.length]).join('') // 256 % 32 == 0, so no bias
  return `${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8)}`
}

/** Uppercased code, or null when it is not 8–64 letters, digits or dashes. */
export const normalizeCode = (code: string) => { const c = code.trim().toUpperCase(); return CODE.test(c) ? c : null }

// ---- Values ----

const mem = new Map<string, Item>()
const subs = new Map<string, Set<() => void>>()

function load(key: string): Item | undefined {
  if (mem.has(key)) return mem.get(key)
  const v = ls.get('up.' + key)
  if (v == null) return undefined
  try { const it = { value: JSON.parse(v), updated: Number(ls.get('up.t.' + key)) || 0 }; mem.set(key, it); return it } catch { return undefined }
}

/** The current value of a key (initial when nothing is stored). Cached, so it is stable between renders. */
export function getValue<T>(key: string, initial: T): T {
  let it = load(key)
  if (!it) mem.set(key, (it = { value: initial, updated: 0 }))
  return it.value as T
}

function put(key: string, it: Item) {
  mem.set(key, it)
  ls.set('up.' + key, JSON.stringify(it.value))
  if (isSyncedKey(key)) ls.set('up.t.' + key, String(it.updated))
  subs.get(key)?.forEach(f => f())
}

/** Change a value now; synced keys are also queued for the server. */
export function setValue<T>(key: string, v: T | ((p: T) => T), initial?: T) {
  const prev = load(key)?.value ?? initial
  const value = typeof v === 'function' ? (v as (p: T) => T)(prev as T) : v
  put(key, { value, updated: Date.now() })
  if (!isSyncedKey(key)) return
  pending.add(key)
  savePending()
  emit()
  schedule()
}

function subscribeKey(key: string, f: () => void) {
  let s = subs.get(key)
  if (!s) subs.set(key, (s = new Set()))
  s.add(f)
  return () => { s.delete(f) }
}

/** Same as useStored, but keys listed in SYNC.md are shared with the other phone and every user of a key rerenders. */
export function useSynced<T>(key: string, initial: T): [T, (v: T | ((p: T) => T)) => void] {
  const synced = isSyncedKey(key)
  const local = useStored(key, initial)
  const sub = useCallback((f: () => void) => subscribeKey(key, f), [key])
  const value = useSyncExternalStore(sub, () => (synced ? getValue(key, initial) : null))
  const set = useCallback((v: T | ((p: T) => T)) => setValue(key, v, initial), [key])
  return synced ? [value as T, set] : local
}

// ---- Queue and status ----

const pending = new Set<string>()
const savePending = () => ls.set('up.pending', JSON.stringify([...pending]))

let code: string | null = null
let enabled: boolean | null = null
let offline = false
let error: string | undefined
let lastSynced: number | null = null
let running: Promise<void> | null = null
let again = false
let timer: ReturnType<typeof setTimeout> | undefined

const statusSubs = new Set<() => void>()
let snap: SyncStatus = status()

function status(): SyncStatus {
  const state: SyncState = !code || enabled === false ? 'off' : error ? 'error' : offline ? 'offline'
    : running || pending.size || lastSynced == null ? 'syncing' : 'synced'
  return { enabled, code, state, lastSynced, ...(error ? { error } : {}) }
}
function emit() { snap = status(); statusSubs.forEach(f => f()) }

export function useSyncStatus(): SyncStatus {
  return useSyncExternalStore(f => { statusSubs.add(f); return () => { statusSubs.delete(f) } }, () => snap)
}

/** Ask the server whether sync is set up. Sends no trip data. */
export async function checkStatus() {
  try { const r = await fetch('/api/sync/status'); if (r.ok) enabled = (await r.json()).enabled === true; offline = false }
  catch { offline = true }
  emit()
}

/** Save a code (uppercased) and sync now. False when the code is not valid. */
export function joinTrip(input: string): boolean {
  const c = normalizeCode(input)
  if (!c) return false
  code = c
  ls.set('up.tripCode', c)
  error = undefined
  lastSynced = null
  // Offer everything this phone has changed; the server keeps whichever side is newer.
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (k?.startsWith('up.t.') && isSyncedKey(k.slice(5))) pending.add(k.slice(5))
    }
  } catch { /* storage blocked */ }
  savePending()
  emit()
  void syncNow()
  return true
}

/** Forget the code on this phone. Local data stays. */
export function leaveTrip() {
  code = null
  ls.del('up.tripCode')
  error = undefined
  lastSynced = null
  offline = false
  emit()
}

function schedule() {
  clearTimeout(timer)
  if (code) timer = setTimeout(() => void syncNow(), 800)
}

/** Send queued changes, then fetch the other phone's. Does nothing without a trip code. */
export function syncNow(): Promise<void> {
  if (running) { again = true; return running }
  running = (async () => { do { again = false; await runOnce() } while (again) })()
    .finally(() => { running = null; emit() })
  emit()
  return running
}

async function fail(r: Response) {
  const j = await r.json().catch(() => ({}))
  if (r.status === 503) enabled = false
  return (typeof j.error === 'string' && j.error) || `Sync failed (${r.status}).`
}

async function runOnce() {
  const c = code
  if (!c) return
  try {
    if (enabled !== true) {
      const r = await fetch('/api/sync/status')
      if (!r.ok) { error = `Sync failed (${r.status}).`; offline = false; return }
      enabled = (await r.json()).enabled === true
      if (!enabled) return
    }
    let runError: string | undefined
    const headers = { 'Content-Type': 'application/json', 'X-Trip-Code': c }
    for (const key of [...pending]) {
      const it = load(key)
      if (!it) { pending.delete(key); continue }
      const r = await fetch('/api/sync', { method: 'PUT', headers, body: JSON.stringify({ key, value: it.value, updated: it.updated }) })
      if (!r.ok) {
        const msg = await fail(r)
        if (r.status !== 400) { error = msg; offline = false; return }
        runError = msg // a bad key or a too-large value will never succeed: keep it on this phone only
        pending.delete(key)
      } else {
        const j = await r.json()
        if (j.saved === false && j.item && j.item.updated > (load(key)?.updated ?? 0)) put(key, j.item)
        if ((load(key)?.updated ?? 0) <= Math.max(it.updated, j.item?.updated ?? 0)) pending.delete(key)
      }
      savePending()
    }
    const r = await fetch('/api/sync', { headers: { 'X-Trip-Code': c } })
    if (!r.ok) { error = await fail(r); offline = false; return }
    const { items } = (await r.json()) as { items?: Record<string, Item> }
    for (const [key, it] of Object.entries(items ?? {})) {
      if (!isSyncedKey(key) || typeof it?.updated !== 'number') continue
      if (it.updated > (load(key)?.updated ?? 0)) { put(key, it); pending.delete(key) }
    }
    savePending()
    lastSynced = Date.now()
    error = runError
    offline = false
  } catch {
    offline = true // network down: the queue stays for the next try
  }
}

// ---- Start ----

const tick = () => { if (enabled !== false && document.visibilityState === 'visible') void syncNow() }

/** Read the stored code (taking ?trip=CODE from the link first), restore the queue and start the sync loop. */
export function start() {
  const q = new URLSearchParams(location.search)
  const fromLink = q.get('trip')
  if (fromLink != null) {
    const c = normalizeCode(fromLink)
    if (c) ls.set('up.tripCode', c)
    q.delete('trip')
    const s = q.toString()
    history.replaceState(history.state, '', location.pathname + (s ? '?' + s : '') + location.hash)
  }
  code = normalizeCode(ls.get('up.tripCode') ?? '')
  try { for (const k of JSON.parse(ls.get('up.pending') ?? '[]')) if (isSyncedKey(k)) pending.add(k) } catch { /* bad queue: start empty */ }
  window.addEventListener('online', tick)
  document.addEventListener('visibilitychange', tick)
  setInterval(tick, 4_000) // near real time while the app is open; tick skips hidden pages, so idle phones cost nothing
  emit()
  void syncNow()
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') start()

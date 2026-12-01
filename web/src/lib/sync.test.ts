import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

type Item = { value: unknown; updated: number }
type Call = { url: string; method: string; headers: Record<string, string>; body?: { key: string; value: unknown; updated: number } }

let store: Map<string, string>
let calls: Call[]
let server: Map<string, Item>
let hideOnGet: boolean
let down: boolean

// A tiny stand-in for the API in SYNC.md (last write wins per key).
async function fakeFetch(url: string, init: RequestInit = {}) {
  const call: Call = { url, method: init.method ?? 'GET', headers: (init.headers ?? {}) as Record<string, string>, body: init.body ? JSON.parse(String(init.body)) : undefined }
  calls.push(call)
  if (down) throw new TypeError('Failed to fetch')
  const json = (j: unknown) => new Response(JSON.stringify(j), { status: 200 })
  if (url === '/api/sync/status') return json({ enabled: true })
  if (call.method === 'PUT') {
    const { key, value, updated } = call.body!, have = server.get(key)
    if (have && have.updated > updated) return json({ saved: false, item: have })
    server.set(key, { value, updated })
    return json({ saved: true, updated })
  }
  return json({ items: hideOnGet ? {} : Object.fromEntries(server) })
}

async function load(search = '', hash = '#/today') {
  vi.resetModules()
  const location = { search, hash, pathname: '/', origin: 'https://app.test' }
  const history = { state: null, replaceState: vi.fn((_s: unknown, _t: string, url: string) => { const u = new URL(url, location.origin); location.search = u.search; location.hash = u.hash }) }
  vi.stubGlobal('location', location)
  vi.stubGlobal('history', history)
  vi.stubGlobal('window', { addEventListener: vi.fn() })
  vi.stubGlobal('document', { addEventListener: vi.fn(), visibilityState: 'visible' })
  const m = await import('./sync')
  await m.syncNow()
  return { m, history }
}

beforeEach(() => {
  vi.useFakeTimers()
  store = new Map()
  calls = []
  server = new Map()
  hideOnGet = false
  down = false
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, String(v)),
    removeItem: (k: string) => void store.delete(k),
    key: (i: number) => [...store.keys()][i] ?? null,
    get length() { return store.size },
  })
  vi.stubGlobal('fetch', vi.fn(fakeFetch))
})
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers() })

const puts = () => calls.filter(c => c.method === 'PUT')

describe('sync', () => {
  it('creates readable trip codes', async () => {
    const { m } = await load()
    const codes = Array.from({ length: 50 }, m.createTripCode)
    for (const c of codes) expect(c).toMatch(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/)
    expect(new Set(codes).size).toBe(50)
    expect(m.normalizeCode(' abcd-efgh ')).toBe('ABCD-EFGH')
    expect(m.normalizeCode('short')).toBeNull()
    expect(m.normalizeCode('has space here')).toBeNull()
  })

  it('takes ?trip= from the link and keeps the route and other params', async () => {
    const { history } = await load('?trip=abcd-efgh-jkmn&now=2026-12-03T10:00:00%2B03:00', '#/plan')
    expect(store.get('up.tripCode')).toBe('ABCD-EFGH-JKMN')
    expect(history.replaceState).toHaveBeenCalledWith(null, '', '/?now=2026-12-03T10%3A00%3A00%2B03%3A00#/plan')
    expect(calls[0].url).toBe('/api/sync/status')
    expect(calls.find(c => c.url === '/api/sync')?.headers['X-Trip-Code']).toBe('ABCD-EFGH-JKMN')
  })

  it('sends nothing without a trip code', async () => {
    const { m } = await load()
    m.setValue('pack', ['passport'])
    await m.syncNow()
    vi.runOnlyPendingTimers()
    expect(calls).toEqual([])
    expect(JSON.parse(store.get('up.pending')!)).toEqual(['pack'])
  })

  it('saves locally at once and queues a PUT', async () => {
    store.set('up.tripCode', 'ABCD-EFGH-JKMN')
    const { m } = await load()
    m.setValue('pack', ['passport'])
    expect(m.getValue('pack', [])).toEqual(['passport'])
    expect(store.get('up.pack')).toBe('["passport"]')
    const t = Number(store.get('up.t.pack'))
    expect(t).toBeGreaterThan(0)
    await m.syncNow()
    expect(puts()).toHaveLength(1)
    expect(puts()[0].headers).toMatchObject({ 'X-Trip-Code': 'ABCD-EFGH-JKMN', 'Content-Type': 'application/json' })
    expect(puts()[0].body).toEqual({ key: 'pack', value: ['passport'], updated: t })
    expect(JSON.parse(store.get('up.pending')!)).toEqual([])
  })

  it('applies newer remote items and ignores older ones', async () => {
    store.set('up.tripCode', 'ABCD-EFGH-JKMN')
    store.set('up.packed', '["x"]'); store.set('up.t.packed', '1000')
    store.set('up.rites', '[1]'); store.set('up.t.rites', '5000')
    server.set('packed', { value: ['y'], updated: 2000 })
    server.set('rites', { value: [2], updated: 3000 })
    server.set('events.2026-12-03', { value: [{ t: '09:00', title: 'Haram' }], updated: 10 })
    const { m } = await load()
    expect(m.getValue('packed', [])).toEqual(['y'])
    expect(store.get('up.packed')).toBe('["y"]')
    expect(store.get('up.t.packed')).toBe('2000')
    expect(m.getValue('rites', [])).toEqual([1])
    expect(m.getValue('events.2026-12-03', [])).toEqual([{ t: '09:00', title: 'Haram' }])
  })

  it('adopts the server item when a PUT is not saved', async () => {
    store.set('up.tripCode', 'ABCD-EFGH-JKMN')
    hideOnGet = true // only the PUT answer can bring the server's value
    server.set('pack', { value: ['from other phone'], updated: Date.now() + 60_000 })
    const { m } = await load()
    m.setValue('pack', ['mine'])
    await m.syncNow()
    expect(puts()).toHaveLength(1)
    expect(m.getValue('pack', [])).toEqual(['from other phone'])
    expect(store.get('up.pack')).toBe('["from other phone"]')
    expect(JSON.parse(store.get('up.pending')!)).toEqual([])
  })

  it('keeps unsynced keys on this phone', async () => {
    store.set('up.tripCode', 'ABCD-EFGH-JKMN')
    server.set('step', { value: 4, updated: Date.now() + 60_000 })
    const { m } = await load()
    m.setValue('step', 2)
    m.setValue('n.tawaf', 3)
    await m.syncNow()
    expect(puts()).toEqual([])
    expect(store.get('up.step')).toBe('2')
    expect(store.has('up.t.step')).toBe(false)
    expect(m.getValue('step', 0)).toBe(2)
    expect(m.isSyncedKey('events.2026-12-03')).toBe(true)
    expect(m.isSyncedKey('mode')).toBe(false)
  })

  it('keeps the queue when the network is down', async () => {
    store.set('up.tripCode', 'ABCD-EFGH-JKMN')
    const { m } = await load()
    down = true
    m.setValue('rites', [0, 1])
    await m.syncNow()
    expect(JSON.parse(store.get('up.pending')!)).toEqual(['rites'])
    down = false
    await m.syncNow()
    expect(server.get('rites')?.value).toEqual([0, 1])
    expect(JSON.parse(store.get('up.pending')!)).toEqual([])
  })
})

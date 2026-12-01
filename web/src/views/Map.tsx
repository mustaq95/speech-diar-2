// Map screen, laid out like Apple Maps: a full-bleed offline map, one search pill on top, two round buttons on the
// right, and a bottom sheet (peek / half / full) that holds everything else. The map is drawn from /maps/<city>.json:
// static layers once per city, markers and labels again after each pan or zoom settles (only those near the screen).
import { useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent, type ReactNode } from 'react'
import { CITIES, MORE_CATS, SHORTCUTS, catInfo, loadMap, shortcutInfo, type City, type LonLat, type MapData, type ShortcutId } from '../data/mapData'
import { TRAVELLERS, type Who } from '../data/trip'
import { ago, bearing, boxOf, compass, distance, fitView, fmtDist, fmtWalk, mainMosque, placeLabels, projector, rankHits, shortcutHits, spotsOf, type Box, type Hit, type Row, type XY } from '../lib/geo'
import { currentTime, useNow, useStored } from '../lib/hooks'
import { useSynced, useSyncStatus } from '../lib/sync'
import { place as wherePlace } from '../lib/time'
import Sheet, { sheetSizes, type Snap } from '../components/map/Sheet'
import { Arrow, Icon, iconFor, type IconName } from '../components/map/icons'
import './map.css'

type Pos = { lat: number; lon: number; acc: number }
type Loc = Pos & { at: number }
type Meet = { lat: number; lon: number; label: string; city: City; at: number }
type Geo = 'off' | 'wait' | 'on' | 'denied' | 'unavailable'
type View = { k: number; x: number; y: number }
type Item = { hit: Hit; xy: XY; anchor?: boolean; badge?: number; text?: string; lab: number; off: number }

const ll = (p: { lat: number; lon: number }): LonLat => [p.lon, p.lat]
const SHARE_EVERY = 15_000, STALE = 10 * 60_000, LIST_MAX = 80, MARKERS_MAX = 400, FAR = 20_000
// Scale k is px per metre. Gate dots from ~2 km across a phone, numbered gates and footpaths from ~300 m; a picked place shows ~160 m across.
const Z_DOTS = 0.2, Z_NUM = 1.3, K_MAX = 10, K_PLACE = 2.4
const TOP = 66 // bottom edge of the search pill: the free map starts below it
const zoomOf = (k: number) => (k >= Z_NUM ? 2 : k >= Z_DOTS ? 1 : 0)
// Keeps a marker the same size on screen whatever the zoom: --inv is 1/scale, set on the marker layer.
const at = ([x, y]: XY) => ({ transform: `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) scale(var(--inv,1))` })
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches
const dirTo = (from: LonLat, to: LonLat) => `${fmtDist(distance(from, to))} ${compass(bearing(from, to))}`

// Label widths, measured once per text with the label's own font.
const FONT = '"Plus Jakarta Sans",system-ui,-apple-system,sans-serif', F_LM = '700 13px ' + FONT, F_PL = '600 12px ' + FONT, F_GT = '800 12px ' + FONT
const widths = new Map<string, number>()
let ctx: CanvasRenderingContext2D | null | undefined
const textW = (s: string, font: string) => {
  let w = widths.get(font + s)
  if (w == null) {
    ctx ??= document.createElement('canvas').getContext('2d')
    if (ctx) ctx.font = font
    widths.set(font + s, (w = (ctx ? ctx.measureText(s).width : s.length * 7.5) * 1.04 + 2))
  }
  return w
}

const iconOf = (h: Hit): IconName => h.f.k === 'place' ? iconFor(h.f.cat) : h.kind === 'gate' ? 'gate' : /zamzam/i.test(h.f.name ?? '') ? 'zamzam' : h.rank === 0 ? 'haram' : 'pin'
const colorOf = (h: Hit) => (h.f.k === 'place' ? catInfo(h.f.cat).color : h.kind === 'gate' ? '#e9c98f' : /zamzam/i.test(h.f.name ?? '') ? '#4fb8ff' : '#f2f5f3')
const infoOf = (h: Hit) => h.f.k === 'place' ? [catInfo(h.f.cat).one, h.f.info?.level && `Level ${h.f.info.level}`, h.f.info?.cuisine, h.f.info?.hours, h.f.info?.phone].filter(Boolean).join(' · ')
  : h.kind === 'gate' ? 'Mosque gate' : 'Landmark'

export default function MapView() {
  useNow() // keeps "2 min ago" current
  const [city, setCity] = useState<City>(() => (wherePlace(currentTime())[0] === 'Madinah' ? 'madinah' : 'makkah'))
  const [data, setData] = useState<MapData | null>(null), [failed, setFailed] = useState(false)
  useEffect(() => {
    let live = true
    setFailed(false)
    loadMap(city).then(d => live && setData(d), () => live && setFailed(true))
    return () => { live = false }
  }, [city])
  const map = data?.city === city ? data : null
  const proj = useMemo(() => map && projector(map.center), [map])
  const spots = useMemo(() => (map ? spotsOf(map.features) : []), [map])
  const gates = useMemo(() => spots.filter(h => h.kind === 'gate'), [spots])
  const landmarks = useMemo(() => spots.filter(h => h.kind === 'landmark').sort((a, b) => a.rank - b.rank), [spots])
  const anchors = useMemo(() => landmarks.filter(h => h.rank === 0), [landmarks]) // the Ka'bah / Green Dome: always on the map
  const mosque = useMemo(() => (map && proj ? mainMosque(map).map(proj.fwd) : null), [map, proj])
  const nearGate = useMemo(() => { // "Gate 85" for spots within ~150 m of a gate: how people find their way around the Haram
    const m = new WeakMap<Hit, string>()
    return (h: Hit) => {
      if (h.kind === 'gate') return ''
      let v = m.get(h)
      if (v == null) {
        let best = 150, g: Hit | null = null
        for (const x of gates) { const d = distance(h.f.p, x.f.p); if (d < best && x.badge) { best = d; g = x } }
        m.set(h, (v = g ? `Near gate ${g.badge}` : ''))
      }
      return v
    }
  }, [gates])
  const xyOf = useMemo(() => { const m = new WeakMap<Hit, XY>(); return (h: Hit) => { let v = m.get(h); if (!v) m.set(h, (v = proj!.fwd(h.f.p))); return v } }, [proj])

  // People and the shared pins
  const [me, setMe] = useStored<Who | null>('me', null)
  const other: Who = me === 'm' ? 'g' : 'm'
  const sync = useSyncStatus(), syncOn = sync.state !== 'off'
  const [, setMyLoc] = useSynced<Loc | null>('loc.' + (me ?? 'm'), null)
  const [partnerLoc] = useSynced<Loc | null>('loc.' + other, null)
  const partner = me && syncOn ? partnerLoc : null
  const [meet, setMeet] = useSynced<Meet | null>('meet', null)
  const [share, setShare] = useStored('map.share', false)

  // GPS and compass: only after a tap, stopped when leaving the screen.
  const [pos, setPos] = useState<Pos | null>(null), [geo, setGeo] = useState<Geo>('off')
  const [follow, setFollow] = useState(false), followRef = useRef(follow); followRef.current = follow
  const [toastOff, setToastOff] = useState(false), [howTo, setHowTo] = useState(false), [far, setFar] = useState(false)
  const watch = useRef<number>(), heading = useRef<number | null>(null), cone = useRef<SVGPathElement | null>(null)
  const showHeading = () => { const c = cone.current, h = heading.current; if (c && h != null) { c.style.display = 'block'; c.style.transform = `rotate(${h}deg)` } }
  const orient = useRef((e: Event) => {
    const o = e as DeviceOrientationEvent & { webkitCompassHeading?: number }
    const h = o.webkitCompassHeading ?? (o.absolute && o.alpha != null ? 360 - o.alpha : null)
    if (h != null) { heading.current = h; showHeading() }
  }).current
  const orientEvent = 'ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation'
  const startCompass = () => {
    const D = (window as { DeviceOrientationEvent?: { requestPermission?: () => Promise<string> } }).DeviceOrientationEvent
    if (!D) return // no compass: no heading cone
    const on = () => window.addEventListener(orientEvent, orient)
    if (D.requestPermission) D.requestPermission().then(r => r === 'granted' && on(), () => {}) // iPhone asks, and only from a tap
    else on()
  }
  const startGeo = () => {
    setToastOff(false); setFar(false)
    if (!navigator.geolocation) return setGeo('unavailable')
    setFollow(true)
    if (watch.current != null) return
    setGeo('wait') // location only: the compass is a second tap, so iPhone never shows two permission prompts at once
    watch.current = navigator.geolocation.watchPosition(
      p => { setPos({ lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy }); setGeo('on') },
      e => {
        if (e.code !== e.PERMISSION_DENIED) return setGeo(g => (g === 'on' ? g : 'unavailable')) // keep watching: GPS often comes back
        navigator.geolocation.clearWatch(watch.current!); watch.current = undefined; setGeo('denied'); setFollow(false)
      },
      { enableHighAccuracy: true, maximumAge: 10_000, timeout: 30_000 })
  }
  useEffect(() => () => {
    if (watch.current != null) navigator.geolocation.clearWatch(watch.current)
    window.removeEventListener(orientEvent, orient)
  }, [])

  // Share my position every 15 s while the map is open.
  const posRef = useRef(pos); posRef.current = pos
  const sharing = share && !!me && syncOn && !!pos
  useEffect(() => {
    if (!sharing) return
    const send = () => { const p = posRef.current; if (p) setMyLoc({ lat: p.lat, lon: p.lon, acc: Math.round(p.acc), at: Date.now() }) }
    send()
    const t = setInterval(send, SHARE_EVERY)
    return () => clearInterval(t)
  }, [sharing, setMyLoc])

  // What the sheet shows: search results, a shortcut's results, more types, a picked spot, or the pin picker.
  const [q, setQ] = useState(''), dq = useDeferredValue(q)
  const [cut, setCut] = useState<ShortcutId | null>(null), [more, setMore] = useState(false)
  const [sel, setSel] = useState<Hit | null>(null), [picking, setPicking] = useState(false)
  const [snap, setSnap] = useState<Snap>('peek'), [settings, setSettings] = useState(false), [meetMenu, setMeetMenu] = useState(false)
  const here = pos && ll(pos)
  const searching = !!dq.trim()
  const results = useMemo(() => (searching ? spots : cut ? shortcutHits(spots, cut) : null), [spots, searching, cut])
  const rows = useMemo(() => results && rankHits(results, searching ? dq : '', here), [results, searching, dq, here?.[0], here?.[1]])

  // View: scale k (px per metre) and offset, written straight to the DOM so panning never re-renders React.
  const mapRef = useRef<HTMLDivElement>(null), svgRef = useRef<SVGSVGElement>(null), gRef = useRef<SVGGElement>(null), dynRef = useRef<SVGGElement>(null)
  const bodyRef = useRef<HTMLDivElement>(null), twoRef = useRef<HTMLElement>(null), inputRef = useRef<HTMLInputElement>(null)
  const vw = useRef({ k: 1, x: 0, y: 0, w: 0, h: 0, kMin: 0.05 }), lastK = useRef(0)
  const [H, setH] = useState(0), [under, setUnder] = useState(0), [hidden, setHidden] = useState(0)
  const sizes = useMemo(() => sheetSizes(H), [H])
  const [tick, setTick] = useState(0), settleT = useRef<number>()
  const settle = () => { clearTimeout(settleT.current); settleT.current = window.setTimeout(() => setTick(t => t + 1), 120) }
  useEffect(() => {
    document.fonts?.ready.then(() => { widths.clear(); setTick(t => t + 1) })
    return () => clearTimeout(settleT.current)
  }, [])
  const apply = () => {
    const c = vw.current, g = gRef.current, s = svgRef.current
    if (!g || !s) return
    g.setAttribute('transform', `translate(${c.x.toFixed(1)} ${c.y.toFixed(1)}) scale(${c.k})`)
    if (c.k !== lastK.current) { lastK.current = c.k; dynRef.current?.style.setProperty('--inv', String(1 / c.k)); s.dataset.z = String(zoomOf(c.k)) }
    settle()
  }
  const clampK = (k: number) => Math.min(Math.max(k, vw.current.kMin), K_MAX)
  const zoomAt = (f: number, px: number, py: number) => {
    const c = vw.current, k = clampK(c.k * f)
    c.x = px - ((px - c.x) * k) / c.k; c.y = py - ((py - c.y) * k) / c.k; c.k = k
  }
  const zoom = (f: number) => { zoomAt(f, vw.current.w / 2, vw.current.h / 2); apply() }
  // Views that put things in the free part of the map: below the search pill, above the sheet at height s.
  const viewAt = (p: XY, k: number, s: Snap = snap): View => {
    const c = vw.current, kk = clampK(k), mid = (TOP + c.h - sheetSizes(c.h)[s]) / 2
    return { k: kk, x: c.w / 2 - p[0] * kk, y: mid - p[1] * kk }
  }
  const viewBox = (b: Box, s: Snap = snap, kMax = K_MAX): View => {
    const c = vw.current, v = fitView(b, { w: c.w, h: c.h, top: TOP + 14, bottom: sheetSizes(c.h)[s] + 18, side: 30 }, kMax), k = clampK(v.k)
    return k === v.k ? v : viewAt([(b[0] + b[2]) / 2, (b[1] + b[3]) / 2], k, s)
  }
  const home = (s: Snap = snap) => (mosque ? viewBox(boxOf(mosque), s) : viewAt([0, 0], 1, s))
  const anim = useRef(0), animEnd = useRef<number>()
  const go = (t: View, smooth = !reduced()) => {
    cancelAnimationFrame(anim.current); clearTimeout(animEnd.current)
    const c = vw.current
    if (!smooth) { c.k = t.k; c.x = t.x; c.y = t.y; apply(); return }
    // Glide the map point under the screen centre while the scale changes geometrically: no swing, no overshoot.
    const k0 = c.k, mx = c.w / 2, my = c.h / 2, a0 = [(mx - c.x) / c.k, (my - c.y) / c.k], a1 = [(mx - t.x) / t.k, (my - t.y) / t.k], t0 = performance.now()
    const step = (now: number) => {
      const p = Math.min(1, (now - t0) / 480), e = 1 - (1 - p) ** 3, k = k0 * (t.k / k0) ** e
      c.k = k; c.x = mx - (a0[0] + (a1[0] - a0[0]) * e) * k; c.y = my - (a0[1] + (a1[1] - a0[1]) * e) * k
      apply()
      if (p < 1) anim.current = requestAnimationFrame(step)
      else clearTimeout(animEnd.current)
    }
    anim.current = requestAnimationFrame(step)
    // Safety net: if frames stall (Low Power Mode, a busy phone), land on the destination anyway.
    clearTimeout(animEnd.current)
    animEnd.current = window.setTimeout(() => { cancelAnimationFrame(anim.current); c.k = t.k; c.x = t.x; c.y = t.y; apply() }, 700)
  }
  useEffect(() => () => { cancelAnimationFrame(anim.current); clearTimeout(animEnd.current) }, [])

  // Size: the map fills the view's content box; the sheet carries on under the tab bar (the view's bottom padding).
  useLayoutEffect(() => {
    const el = mapRef.current!
    const view = el.closest('.view')
    const measure = () => {
      const c = vw.current
      c.w = el.clientWidth; c.h = el.clientHeight
      const pad = view ? parseFloat(getComputedStyle(view).paddingBottom) || 0 : 0
      setUnder(pad)
      // Hide only what the docked tab bar really covers: on iPhone home-screen apps it can sit lower than the padding says.
      const t = document.querySelector('.tabs')?.getBoundingClientRect(), m = el.getBoundingClientRect() // the sheet ends `pad` below the map
      setHidden(t && t.left <= m.left + 1 && t.top > m.top ? Math.max(0, m.bottom + pad - t.top) : pad)
      setH(c.h)
      apply()
    }
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    const tabs = document.querySelector('.tabs'); if (tabs) ro.observe(tabs) // its height settles once the fonts load
    view?.addEventListener('animationend', measure) // the screen slides in, which shifts the map while it is first measured
    return () => { ro.disconnect(); view?.removeEventListener('animationend', measure) }
  }, [])
  const homed = useRef<MapData | null>(null)
  useLayoutEffect(() => { // a new city opens on its main mosque
    if (!map || !proj || !H || homed.current === map) return
    homed.current = map
    const c = vw.current, [x0, y0] = proj.fwd([map.bbox[0], map.bbox[3]]), [x1, y1] = proj.fwd([map.bbox[2], map.bbox[1]])
    c.kMin = Math.min(c.w / (x1 - x0), c.h / (y1 - y0)) * 0.8
    go(home('peek'), false)
  }, [map, proj, H])
  useEffect(() => { // following: keep me in the middle as the GPS moves
    if (!pos || !proj || !map || !followRef.current) return
    if (distance(ll(pos), map.center) > FAR) { setFollow(false); setFar(true); return }
    go(viewAt(proj.fwd(ll(pos)), Math.max(vw.current.k, 1.2)))
  }, [pos, proj, follow])

  // Desktop wheel zoom (React's wheel listener is passive, so it cannot stop the page scrolling).
  useEffect(() => {
    const el = svgRef.current
    if (!el) return
    const wheel = (e: WheelEvent) => { e.preventDefault(); cancelAnimationFrame(anim.current); const r = el.getBoundingClientRect(); zoomAt(Math.exp(-e.deltaY * 0.002), e.clientX - r.left, e.clientY - r.top); apply() }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [map])

  // Static layers, projected once per city: one path per kind keeps the DOM small, so panning stays smooth.
  const layers = useMemo(() => {
    if (!map || !proj) return null
    const d: Record<string, string> = {}
    const path = (pts: LonLat[]) => 'M' + pts.map(p => proj.fwd(p).map(n => n.toFixed(1)).join(' ')).join('L')
    for (const f of map.features) {
      if ('a' in f) d['a-' + f.k] = (d['a-' + f.k] ?? '') + f.a.map(r => path(r) + 'Z').join('')
      else if ('l' in f) d['l-' + f.k] = (d['l-' + f.k] ?? '') + path(f.l)
    }
    return <>
      {['a-park', 'a-water', 'a-building', 'a-mosque', 'a-courtyard'].map(k => d[k] && <path key={k} className={k} d={d[k]} />)}
      {mosque && <path className="haram" d={'M' + mosque.map(p => p.map(n => n.toFixed(1)).join(' ')).join('L') + 'Z'} />}
      {['l-path', 'l-road', 'l-rail'].map(k => d[k] && <path key={k} className={k} d={d[k]} />)}
    </>
  }, [map, proj, mosque])

  // Markers and labels near the screen, recomputed when the view settles. Labels go most important first and never overlap.
  const scene = useMemo(() => {
    const c = vw.current, out = { items: [] as Item[], meet: -1, partner: -1 }
    if (!proj || !c.w) return out
    const z = zoomOf(c.k), scr = ([x, y]: XY): XY => [x * c.k + c.x, y * c.k + c.y]
    const mx = c.w / c.k / 2, my = c.h / c.k / 2, x0 = -c.x / c.k - mx, y0 = -c.y / c.k - my, x1 = x0 + 4 * mx, y1 = y0 + 4 * my
    const extra = rows ? anchors.filter(a => !rows.some(r => r.hit === a)) : [] // the Ka'bah stays as a landmark among results
    const crowd = (h: Hit) => h.rank > 1 && anchors.some(a => distance(a.f.p, h.f.p) < 40) // Maqam Ibrahim, Black Stone: only close up
    const src = rows ? [...extra, ...rows.map(r => r.hit)] : [...landmarks.filter(h => z === 2 || (h.rank < 5 && !crowd(h))), ...(z ? gates : [])]
    for (const hit of src) {
      const xy = xyOf(hit)
      if (xy[0] > x0 && xy[0] < x1 && xy[1] > y0 && xy[1] < y1 && out.items.push({ hit, xy, lab: -1, off: 0, anchor: extra.includes(hit) }) >= MARKERS_MAX) break
    }
    if (sel && !out.items.some(i => i.hit === sel)) out.items.push({ hit: sel, xy: xyOf(sel), lab: -1, off: 0 })

    const LH = 9, cands: { pri: number; boxes: Box[] }[] = [], done: ((i: number) => void)[] = []
    const add = (pri: number, boxes: Box[], then: (i: number) => void = () => {}) => { cands.push({ pri, boxes }); done.push(then) }
    const sides = ([x, y]: XY, w: number, off: number): Box[] => [[x + off, y - LH, x + off + w, y + LH], [x - off - w, y - LH, x - off, y + LH]]
    const block = ([x, y]: XY, r: number, up = 0) => add(-1, [[x - r, y - r - up, x + r, y + r - up]]) // keep labels off the dots and pins
    add(-1, [[0, 0, c.w, TOP]]); add(-1, [[c.w - 62, TOP, c.w, TOP + 106]]) // no labels under the search pill or the round buttons
    if (pos) block(scr(proj.fwd(ll(pos))), 10)
    if (meet?.city === city) {
      const s = scr(proj.fwd(ll(meet)))
      block(s, 12, 18)
      add(1, sides([s[0], s[1] - 21], textW(meet.label || 'Meeting point', F_LM), 15), i => { out.meet = i })
    }
    if (partner) { const s = scr(proj.fwd(ll(partner))); block(s, 12); add(1, sides(s, textW(TRAVELLERS[other], F_LM), 16), i => { out.partner = i }) }
    for (const it of out.items) {
      const h = it.hit, s = scr(it.xy), on = h === sel
      if (h.kind === 'gate') {
        if (rows || z === 2 || on) { const w = Math.max(24, textW(h.badge ?? '', F_GT) + 12); add(on ? 0 : 4, [[s[0] - w / 2, s[1] - 11, s[0] + w / 2, s[1] + 11]], i => { if (i >= 0) it.badge = w }) }
        if (on) { it.text = h.title; it.off = 23; add(0, sides(s, textW(h.title, F_LM), 23), i => { it.lab = i }) }
      } else if (h.kind === 'landmark') {
        block(s, h.rank === 0 ? 9 : 5)
        it.text = h.title; it.off = on ? 19 : h.rank === 0 ? 12 : 8
        add(on ? 0 : 2 + h.rank / 10, sides(s, textW(h.title, F_LM), it.off), i => { it.lab = i })
      } else if (on || (h.f.name && (z >= 1 || rows!.length <= 20))) {
        it.text = h.title; it.off = on ? 20 : 10
        add(on ? 0 : 5, sides(s, textW(h.title, on ? F_LM : F_PL), it.off), i => { it.lab = i })
      }
    }
    placeLabels(cands, c.w, c.h).forEach((i, n) => done[n](i))
    return out
  }, [tick, proj, rows, landmarks, gates, anchors, sel, meet, partner, pos, city, H, xyOf])

  const unnamed = (it: Item) => it.hit.kind === 'landmark' && it.hit.rank > 0 && it.hit !== sel && it.lab < 0 && !rows // a minor landmark shows with its name or not at all

  // Drag to pan, two fingers to pinch; a tap picks the nearest marker.
  const ptrs = useRef(new Map<number, XY>()), tap = useRef<XY | null>(null), box = useRef<DOMRect>()
  const local = (e: RPointerEvent): XY => [e.clientX - box.current!.left, e.clientY - box.current!.top]
  const down = (e: RPointerEvent<SVGSVGElement>) => {
    cancelAnimationFrame(anim.current)
    box.current = e.currentTarget.getBoundingClientRect()
    e.currentTarget.setPointerCapture(e.pointerId)
    const p = local(e)
    ptrs.current.set(e.pointerId, p)
    tap.current = ptrs.current.size === 1 ? p : null
  }
  const move = (e: RPointerEvent) => {
    const old = ptrs.current.get(e.pointerId)
    if (!old) return
    const p = local(e), c = vw.current
    c.x += (p[0] - old[0]) / ptrs.current.size; c.y += (p[1] - old[1]) / ptrs.current.size
    const o = [...ptrs.current].find(([id]) => id !== e.pointerId)?.[1]
    if (o) { const d0 = Math.hypot(old[0] - o[0], old[1] - o[1]); if (d0 > 10) zoomAt(Math.hypot(p[0] - o[0], p[1] - o[1]) / d0, (p[0] + o[0]) / 2, (p[1] + o[1]) / 2) }
    ptrs.current.set(e.pointerId, p)
    if (tap.current && Math.hypot(p[0] - tap.current[0], p[1] - tap.current[1]) > 8) tap.current = null
    if (!tap.current && followRef.current) setFollow(false) // moved the map: stop following
    apply()
  }
  const up = (e: RPointerEvent) => {
    if (!ptrs.current.delete(e.pointerId)) return
    const t = tap.current; tap.current = null
    if (!t || e.type !== 'pointerup' || picking) return
    const c = vw.current, xy: XY = [(t[0] - c.x) / c.k, (t[1] - c.y) / c.k]
    let best: Hit | null = null, bd = 22 / c.k // nearest marker within a fingertip
    for (const it of scene.items) { if (unnamed(it)) continue; const d = Math.hypot(it.xy[0] - xy[0], it.xy[1] - xy[1]); if (d < bd) { bd = d; best = it.hit } }
    if (best) choose(best)
    else if (sel) { setSel(null); setSnap(rows ? 'half' : 'peek') }
  }

  // Actions
  const fitRows = (list: Row[], s: Snap) => { // me and the nearest few, or the few nearest the mosque
    if (!proj || !map || !list.length) return
    const ref = here ?? map.center, near = [...list].sort((a, b) => distance(ref, a.hit.f.p) - distance(ref, b.hit.f.p)).slice(0, here ? 3 : 4)
    const pts = near.map(r => xyOf(r.hit)); if (here) pts.push(proj.fwd(here))
    const b = boxOf(pts), cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2, r = 90 // at least ~180 m across
    go(viewBox([Math.min(b[0], cx - r), Math.min(b[1], cy - r), Math.max(b[2], cx + r), Math.max(b[3], cy + r)], s, 3))
  }
  const openCut = (id: ShortcutId) => {
    setCut(id); setQ(''); setSel(null); setMore(false); setPicking(false); setFollow(false); setSnap('half')
    fitRows(rankHits(shortcutHits(spots, id), '', here), 'half')
  }
  const closeResults = () => { setQ(''); setCut(null); setSel(null); setMore(false); setSnap('peek') }
  const search = (v: string) => { setQ(v); setCut(null); setSel(null); setMore(false); setPicking(false); setSnap(v.trim() ? 'full' : 'peek') }
  const submit = () => { inputRef.current?.blur(); if (!q.trim()) return; setSnap('half'); fitRows(rankHits(spots, q, here), 'half') }
  const choose = (h: Hit) => {
    inputRef.current?.blur()
    setSel(h); setPicking(false); setFollow(false); setSnap('half')
    go(viewAt(xyOf(h), Math.max(vw.current.k, K_PLACE), 'half'))
  }
  const [showTwo, setShowTwo] = useState(0)
  const done = () => { setSel(null); setCut(null); setQ(''); setPicking(false); setMeetMenu(false); setSnap('half'); setShowTwo(n => n + 1) }
  const meetAt = (h: Hit) => { setMeet({ lat: h.f.p[1], lon: h.f.p[0], label: h.title, city, at: Date.now() }); done() }
  const startPick = () => {
    setPicking(true); setSel(null); setMeetMenu(false); setFollow(false); setSnap('peek')
    if (meet?.city === city && proj) go(viewAt(proj.fwd(ll(meet)), Math.max(vw.current.k, 1.5), 'peek'))
  }
  const pinY = (TOP + H - sizes.peek) / 2 // the crosshair: middle of the free map while picking
  const setHere = () => {
    if (!proj) return
    const c = vw.current, [lon, lat] = proj.inv([(c.w / 2 - c.x) / c.k, (pinY - c.y) / c.k])
    setMeet({ lat, lon, label: meet?.label || 'Meeting point', city, at: Date.now() }); done()
  }
  const flyTo = (p: LonLat) => { if (proj) { setFollow(false); go(viewAt(proj.fwd(p), Math.max(vw.current.k, 1.5))) } }
  const locate = () => {
    if (follow && pos) startCompass() // second tap, like Apple Maps: show which way you're facing
    if (pos && proj && map && distance(ll(pos), map.center) <= FAR) { setFollow(true); go(viewAt(proj.fwd(ll(pos)), Math.max(vw.current.k, 1.2))) }
    else startGeo()
  }
  const switchCity = (c: City) => { if (c === city) return; setCity(c); closeResults(); setPicking(false); setFollow(false) }

  const sheetView = picking ? 'pick' : sel ? 'card' : rows ? 'results' : more ? 'more' : 'home'
  useEffect(() => { bodyRef.current?.scrollTo(0, 0) }, [sheetView, cut, searching])
  useEffect(() => { // bring "You two" to just below the sheet header (measured on screen, so the header never covers it)
    const b = bodyRef.current, t = twoRef.current
    if (showTwo && b && t) b.scrollTo({ top: b.scrollTop + t.getBoundingClientRect().top - b.getBoundingClientRect().top - 8, behavior: reduced() ? 'auto' : 'smooth' })
  }, [showTwo])
  useEffect(() => { if (snap === 'peek') bodyRef.current?.scrollTo(0, 0) }, [snap]) // the small sheet always starts at Find nearby

  // Toast: location problems, short, dismissible.
  const toast = toastOff ? null : geo === 'denied' ? 'Location is off for this app' : geo === 'unavailable' && !pos ? "Can't find your location right now. Try again in the open."
    : far && map ? `You're ${fmtDist(distance(ll(pos!), map.center))} from this map` : null

  // ---- Sheet content ----
  const cityLabel = CITIES.find(c => c.id === city)!.label
  const xBtn = (label: string, onClick: () => void) => <button className="sh-x" onClick={onClick} aria-label={label}><Icon name="close" /></button>
  const rowMeta = (r: Row) => [r.d != null && here && `${fmtDist(r.d)} ${compass(bearing(here, r.hit.f.p))}`, r.d != null && fmtWalk(r.d), nearGate(r.hit)].filter(Boolean).join(' · ')
  let head: ReactNode, body: ReactNode
  if (sheetView === 'pick') {
    head = <div className="sh-h"><h2>Set meeting point</h2>{xBtn('Cancel', () => { setPicking(false); setSnap('half') })}</div>
    body = <div className="pick"><p>Move the map until the pin is on the place you'll meet.</p><button className="btn sand big" onClick={setHere}>Set here</button></div>
  } else if (sheetView === 'card' && sel) {
    const d = here && distance(here, sel.f.p), ar = sel.f.k === 'place' ? sel.f.nameAr : undefined
    head = <div className="sh-h card-h"><span className="ri" style={{ '--c': colorOf(sel) } as CSSProperties}><Icon name={iconOf(sel)} /></span><h2>{sel.title}</h2>{xBtn('Close', () => { setSel(null); setSnap(rows ? 'half' : 'peek') })}</div>
    body = <div className="card">
      {ar && <p className="ar" lang="ar" dir="rtl">{ar}</p>}
      <p className="sub">{[infoOf(sel), nearGate(sel)].filter(x => x && x !== sel.title).join(' · ')}</p>
      {here && d != null && <p className="dist"><Arrow deg={bearing(here, sel.f.p)} /><b>{dirTo(here, sel.f.p)}</b><span>{fmtWalk(d)}</span></p>}
      <div className="card-btns">
        <button className="btn sand big" onClick={() => meetAt(sel)}>Set as meeting point</button>
        {rows && <button className="btn ghost big" onClick={() => setSel(null)}><Icon name="back" />Back to list</button>}
      </div>
    </div>
  } else if (sheetView === 'results' && rows) {
    const title = searching ? `“${dq.trim()}”` : shortcutInfo(cut!).label
    head = <div className="sh-h"><h2>{title} <span className="n">· {rows.length}</span></h2>{xBtn('Close results', closeResults)}</div>
    body = <>
      {!pos && rows.length > 1 && <button className="hint" onClick={startGeo}><Icon name="locate" />Turn on location to sort by distance</button>}
      {cut === 'zamzam' && <p className="note">Zamzam water coolers are also all around inside the mosque.</p>}
      {!rows.length ? <p className="note">{searching ? 'Nothing found. Try a gate number, a place or a landmark.' : 'None marked on this map.'}</p>
        : <div className="rlist">{rows.slice(0, LIST_MAX).map(r => {
          const ar = r.hit.f.k === 'place' ? r.hit.f.nameAr : undefined
          return <button key={xyOf(r.hit).join()} className="rrow" onClick={() => choose(r.hit)}>
            <span className="ri" style={{ '--c': colorOf(r.hit) } as CSSProperties}><Icon name={iconOf(r.hit)} /></span>
            <span className="rt"><b>{r.hit.title}</b>{ar && ar !== r.hit.title && <span className="ar" lang="ar" dir="rtl">{ar}</span>}<small>{rowMeta(r) || infoOf(r.hit)}</small></span>
            {here && <Arrow deg={bearing(here, r.hit.f.p)} />}
          </button>
        })}</div>}
      {rows.length > LIST_MAX && <p className="note">Showing the {here ? 'nearest' : 'first'} {LIST_MAX} of {rows.length}.</p>}
    </>
  } else if (sheetView === 'more') {
    head = <div className="sh-h"><h2>More places</h2>{xBtn('Close', () => setMore(false))}</div>
    body = <div className="rlist">{MORE_CATS.map(c => {
      const n = shortcutHits(spots, c).length, info = catInfo(c)
      return <button key={c} className="rrow" onClick={() => openCut(c)} disabled={!n}>
        <span className="ri" style={{ '--c': info.color } as CSSProperties}><Icon name={iconFor(c)} /></span>
        <span className="rt"><b>{info.label}</b><small>{n ? `${n} on this map` : 'None on this map'}</small></span><Icon name="chevron" />
      </button>
    })}</div>
  } else {
    const pd = partner && here ? `${dirTo(here, ll(partner))} · ` : ''
    const partnerNote = !syncOn || !me || !partner ? (syncOn && !me ? 'Choose who you are below' : 'Not sharing yet') : `${pd}updated ${ago(partner.at)}`
    const meetNote = !meet ? 'Not set' : meet.city !== city ? `In ${CITIES.find(c => c.id === meet.city)?.label}` : here ? `${dirTo(here, ll(meet))} · ${fmtWalk(distance(here, ll(meet)))}` : 'On the map'
    const to = CITIES.find(c => c.id !== city)!
    head = <div className="sh-h"><h2>{cityLabel}</h2>
      <button className="pill swap" onClick={() => switchCity(to.id)} aria-label={`Switch to the ${to.label} map`}><Icon name="swap" />{to.label}</button>
    </div>
    body = <>
      <p className="sh-lbl">Find nearby</p>
      <div className="near">
        {SHORTCUTS.map(s => <button key={s.id} onClick={() => openCut(s.id)}><span className="ri" style={{ '--c': s.color } as CSSProperties}><Icon name={iconFor(s.id)} /></span>{s.label}</button>)}
        <button onClick={() => { setMore(true); setSnap('half') }}><span className="ri" style={{ '--c': '#93a39f' } as CSSProperties}><Icon name="more" /></span>More</button>
      </div>
      <section className="two" ref={twoRef}>
        <p className="sh-lbl">You two</p>
        <div className="group">
          <button className="trow" onClick={() => partner && flyTo(ll(partner))} disabled={!partner}>
            <span className={'avt' + (!partner ? ' ghost' : Date.now() - partner.at > STALE ? ' old' : '')}>{me ? TRAVELLERS[other][0] : <Icon name="person" />}</span>
            <span className="rt"><b>{me ? TRAVELLERS[other] : 'Your partner'}</b><small>{partnerNote}</small></span>
            {partner && here && <Arrow deg={bearing(here, ll(partner))} />}
          </button>
          <div className="trow">
            <button className="avt pin" onClick={() => meet && (meet.city === city ? flyTo(ll(meet)) : switchCity(meet.city))} disabled={!meet} aria-label="Show the meeting point"><Icon name="pin" /></button>
            <span className="rt">{meet ? <input className="mname" value={meet.label} maxLength={40} placeholder="Meeting point" aria-label="Meeting point name" onChange={e => setMeet({ ...meet, label: e.target.value })} /> : <b>Meeting point</b>}<small>{meetNote}</small></span>
            {meet ? <><button className="pill" onClick={startPick}>Move</button><button className="pill" onClick={() => { setMeet(null); setMeetMenu(false) }}>Clear</button></>
              : <button className={'pill' + (meetMenu ? ' on' : '')} onClick={() => setMeetMenu(m => !m)} aria-expanded={meetMenu}>Set</button>}
          </div>
          {meetMenu && !meet && <div className="meetmenu"><button className="btn sand" onClick={startPick}><Icon name="pin" />Pick on map</button><p>Or open any place or gate and tap Set as meeting point.</p></div>}
          {!syncOn ? <p className="trow quiet"><span className="avt ghost"><Icon name="share" /></span><span className="rt"><small>Sharing needs sync (not set up yet)</small></span></p>
            : <button className="trow" onClick={() => setSettings(s => !s)} aria-expanded={settings}>
              <span className="avt ghost"><Icon name="share" /></span>
              <span className="rt"><small className="ink">Location sharing: {share && me ? 'On' : 'Off'} · {me ? `I'm ${TRAVELLERS[me]}` : 'Who are you?'}</small></span>
              <span className={'chev' + (settings ? ' open' : '')}><Icon name="chevron" /></span>
            </button>}
          {settings && syncOn && <div className="settings">
            <div className="seg">{(['m', 'g'] as const).map(w => <button key={w} className={me === w ? 'on' : ''} aria-pressed={me === w} onClick={() => setMe(w)}>I'm {TRAVELLERS[w]}</button>)}</div>
            <label className="mswitch"><span>Share my location<small>{!me ? 'Choose who you are first.' : !share ? `Lets ${TRAVELLERS[other]} see you on the map.` : pos ? 'Every 15 seconds while the map is open.' : 'Tap Locate me to start.'}</small></span>
              <input type="checkbox" role="switch" checked={share} disabled={!me} onChange={e => { setShare(e.target.checked); if (e.target.checked && !pos) startGeo() }} /></label>
            <p className="note">GPS is approximate under roofs and between tall buildings.</p>
          </div>}
        </div>
      </section>
      {map && <p className="attr">{map.attribution}</p>}
    </>
  }

  // ---- Map content ----
  const label = (it: Item, i: number) => it.lab >= 0 && <text key={i} className={'lab' + (it.hit.kind === 'landmark' ? ' big lmk' : it.hit === sel ? ' big' : '')} style={at(it.xy)} x={it.lab ? -it.off : it.off} y="4.3" textAnchor={it.lab ? 'end' : 'start'}>{it.text}</text>
  const marker = (it: Item, i: number) => {
    const h = it.hit, on = h === sel, f = h.f
    if (unnamed(it)) return null
    if (it.anchor || h.kind === 'landmark') return <g key={i} className={'lm' + (on ? ' sel' : '')} data-cat={it.anchor ? undefined : 'landmark'} style={at(it.xy)}>
      {on && <circle className="ring" r="15" />}
      {/^kaaba$/i.test(f.name ?? '') ? <path className="kaaba" d="M0-9-8-5V4l8 4 8-4V-5zM-8-5 0-1 8-5M0-1V8M-8-2 0 2 8-2" />
        : h.rank === 0 ? <circle className="dome" r="6.5" /> : <circle className="lmdot" r="4.5" />}
      </g>
    if (h.kind === 'gate') return <g key={i} className={'gt' + (on ? ' sel' : '')} data-cat="gate" style={at(it.xy)}>
      {on && <circle className="ring" r="18" />}
      {it.badge ? <g className="gbadge"><rect x={-it.badge / 2} y="-11" width={it.badge} height="22" rx="11" /><text y="4.3">{h.badge}</text></g> : <circle className="gdot" r="3.5" />}
      </g>
    return <g key={i} className={'mk' + (on ? ' sel' : '')} data-cat={f.k === 'place' ? f.cat : f.k} style={at(it.xy)}>
      {on && <circle className="ring" r="16" />}
      <circle className="pdot" r={on ? 9 : 6.5} fill={colorOf(h)} />
      </g>
  }
  const side = (i: number, off: number) => ({ x: i ? -off : off, textAnchor: i ? 'end' : 'start' } as const)

  return <div className="map" ref={mapRef}>
    {map && proj ? <svg ref={svgRef} className="mapsvg" role="img" aria-label={`Map of ${map.title}`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <g ref={gRef} className="map-g">
        <g className="base">{layers}</g>
        <g ref={dynRef} className="dyn">
          {pos && <circle className="acc" cx={proj.fwd(ll(pos))[0]} cy={proj.fwd(ll(pos))[1]} r={pos.acc} />}
          {scene.items.map(marker)}
          <g className="labels">{scene.items.map(label)}</g>
          {meet?.city === city && <g className="meet" style={at(proj.fwd(ll(meet)))}><path d="M0 0C-3-7-11-12-11-21a11 11 0 1 1 22 0C11-12 3-7 0 0Z" /><circle cy="-21" r="4" />{scene.meet >= 0 && <text className="lab big" y="-16.7" {...side(scene.meet, 15)}>{meet.label || 'Meeting point'}</text>}</g>}
          {partner && <g className={'partner' + (Date.now() - partner.at > STALE ? ' old' : '')} style={at(proj.fwd(ll(partner)))}><circle r="11" /><text className="ini" y="4.3">{TRAVELLERS[other][0]}</text>{scene.partner >= 0 && <text className="lab big" y="4.3" {...side(scene.partner, 16)}>{TRAVELLERS[other]}</text>}</g>}
          {pos && <g className="mydot" style={at(proj.fwd(ll(pos)))}><path ref={el => { cone.current = el; showHeading() }} className="cone" d="M0 0L-15-34A37 37 0 0 1 15-34Z" /><circle r="8" /></g>}
        </g>
      </g>
    </svg> : <p className="map-wait">{failed ? "Couldn't load the map. Open it once while online so it's saved on this phone." : 'Loading map…'}</p>}

    {picking && <div className="crosshair" style={{ top: pinY }} aria-hidden="true"><svg viewBox="-12 -34 24 36"><path d="M0 0C-3-7-11-12-11-21a11 11 0 1 1 22 0C11-12 3-7 0 0Z" /><circle cy="-21" r="4" /></svg><i /></div>}

    <form className="mpill" role="search" onSubmit={e => { e.preventDefault(); submit() }}>
      <Icon name="search" />
      <input ref={inputRef} type="search" value={q} onChange={e => search(e.target.value)} onFocus={() => q.trim() && setSnap('full')} placeholder="Search gates, places, landmarks" aria-label="Search gates, places, landmarks" enterKeyHint="search" autoComplete="off" autoCorrect="off" spellCheck={false} />
      {q && <button type="button" onClick={closeResults} aria-label="Clear search"><Icon name="close" /></button>}
    </form>

    <div className="fabs">
      <button className={'fab' + (follow && pos ? ' on' : '') + (geo === 'wait' ? ' wait' : '')} onClick={locate} aria-label="Locate me" aria-pressed={follow && !!pos}><Icon name="locate" filled={follow && !!pos} /></button>
      <button className="fab" onClick={() => { setFollow(false); go(home()) }} aria-label="Show the Haram"><Icon name="haram" /></button>
      <button className="fab fine" onClick={() => zoom(1.6)} aria-label="Zoom in"><Icon name="plus" /></button>
      <button className="fab fine" onClick={() => zoom(1 / 1.6)} aria-label="Zoom out"><Icon name="minus" /></button>
    </div>

    {toast && <div className="toast" role="status">
      <p>{toast}{geo === 'denied' && <> · <button className="link" onClick={() => setHowTo(h => !h)} aria-expanded={howTo}>How to fix</button></>}</p>
      <button className="sh-x" onClick={() => { setToastOff(true); setHowTo(false) }} aria-label="Dismiss"><Icon name="close" /></button>
      {howTo && geo === 'denied' && <ol>
        <li>Settings › Privacy &amp; Security › Location Services → On</li>
        <li>Settings › Privacy &amp; Security › Location Services › Safari Websites → While Using the App, with Precise Location on</li>
        <li>Settings › Apps › Safari › Location → Ask or Allow</li>
        <li>Close this app and open it again</li>
      </ol>}
    </div>}

    {H > 0 && <Sheet sizes={sizes} snap={snap} onSnap={setSnap} under={under} hidden={hidden} head={head} bodyRef={bodyRef}>{body}</Sheet>}
  </div>
}

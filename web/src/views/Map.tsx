import { useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent, type ReactNode } from 'react'
import { CITIES, PLACE_CATS, catInfo, loadMap, type City, type LonLat, type MapData, type Place, type PlaceCat } from '../data/mapData'
import { TRAVELLERS, type Who } from '../data/trip'
import { ago, bearing, compass, distance, filterPlaces, fmtDist, projector } from '../lib/geo'
import { currentTime, useNow, useStored } from '../lib/hooks'
import { useSynced, useSyncStatus } from '../lib/sync'
import { place as wherePlace } from '../lib/time'

type Pos = { lat: number; lon: number; acc: number }
type Loc = Pos & { at: number }
type Meet = { lat: number; lon: number; label: string; city: City; at: number }
type Geo = 'off' | 'wait' | 'on' | 'denied' | 'unavailable'

const ll = (p: { lat: number; lon: number }): LonLat => [p.lon, p.lat]
const NO_CATS = new Set<PlaceCat>()
const AREA_ORDER = { park: 0, water: 1, mosque: 2, courtyard: 3, building: 4 } as const
const SHARE_EVERY = 15_000, STALE = 10 * 60_000, LIST_MAX = 100, MARKERS_MAX = 600
const Z_LABELS = 0.4, Z_GATES = 1.6 // px per metre: labels from ~850 m across a phone, numbered gates from ~200 m
// Keeps a marker the same size on screen whatever the zoom: --inv is 1/scale, set on the <svg> while zooming.
const at = ([x, y]: [number, number]) => ({ transform: `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) scale(var(--inv,1))` })
const dir = (from: LonLat, to: LonLat) => `${fmtDist(distance(from, to))} ${compass(bearing(from, to))}`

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

  // People and the shared pins
  const [me, setMe] = useStored<Who | null>('me', null)
  const other: Who = me === 'm' ? 'g' : 'm'
  const sync = useSyncStatus(), syncOn = sync.state !== 'off'
  const [, setMyLoc] = useSynced<Loc | null>('loc.' + (me ?? 'm'), null)
  const [partnerLoc] = useSynced<Loc | null>('loc.' + other, null)
  const partner = me && syncOn ? partnerLoc : null
  const [meet, setMeet] = useSynced<Meet | null>('meet', null)
  const [share, setShare] = useStored('map.share', false)

  // GPS: only after a tap, stopped when leaving the screen.
  const [pos, setPos] = useState<Pos | null>(null), [geo, setGeo] = useState<Geo>('off')
  const watch = useRef<number>(), centerNext = useRef(false)
  const startGeo = () => {
    if (!navigator.geolocation) return setGeo('unavailable')
    if (watch.current != null) return
    setGeo('wait'); centerNext.current = true
    watch.current = navigator.geolocation.watchPosition(
      p => { setPos({ lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy }); setGeo('on') },
      e => {
        if (e.code !== e.PERMISSION_DENIED) return setGeo(g => (g === 'on' ? g : 'unavailable')) // keep watching: GPS often comes back
        navigator.geolocation.clearWatch(watch.current!); watch.current = undefined; setGeo('denied')
      },
      { enableHighAccuracy: true, maximumAge: 10_000, timeout: 30_000 })
  }
  useEffect(() => () => { if (watch.current != null) navigator.geolocation.clearWatch(watch.current) }, [])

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

  // Places: search and categories
  const [q, setQ] = useState(''), [cats, setCats] = useState<Set<PlaceCat>>(NO_CATS)
  const [sel, setSel] = useState<Place | null>(null)
  const dq = useDeferredValue(q)
  const places = useMemo(() => (map ? map.features.filter((f): f is Place => f.k === 'place') : []), [map])
  const byQuery = useMemo(() => filterPlaces(places, dq, NO_CATS), [places, dq])
  const counts = useMemo(() => { const n: Partial<Record<PlaceCat, number>> = {}; for (const p of byQuery) n[p.cat] = (n[p.cat] ?? 0) + 1; return n }, [byQuery])
  const found = useMemo(() => (cats.size ? byQuery.filter(p => cats.has(p.cat)) : byQuery), [byQuery, cats])
  const filtering = !!dq.trim() || cats.size > 0
  const here = pos && ll(pos)
  const listed = useMemo(() => {
    const rows = found.map(p => ({ p, d: here ? distance(here, p.p) : 0 }))
    return rows.sort((a, b) => a.d - b.d || (a.p.name ?? '').localeCompare(b.p.name ?? ''))
  }, [found, here?.[0], here?.[1]])
  const toggleCat = (c: PlaceCat) => setCats(s => { const n = new Set(s); if (!n.delete(c)) n.add(c); return n })

  // View: scale k (px per metre) and offset, applied straight to the DOM so panning never re-renders React.
  const svgRef = useRef<SVGSVGElement>(null), gRef = useRef<SVGGElement>(null), listRef = useRef<HTMLDivElement>(null)
  const vw = useRef({ k: 1, x: 0, y: 0, fit: 1, w: 0, h: 0 })
  const [tick, setTick] = useState(0), settleT = useRef<number>()
  const settle = () => { clearTimeout(settleT.current); settleT.current = window.setTimeout(() => setTick(t => t + 1), 120) }
  useEffect(() => () => clearTimeout(settleT.current), [])
  const apply = () => {
    const c = vw.current, g = gRef.current, s = svgRef.current
    if (!g || !s) return
    g.setAttribute('transform', `translate(${c.x.toFixed(1)} ${c.y.toFixed(1)}) scale(${c.k})`)
    s.style.setProperty('--inv', String(1 / c.k))
    s.dataset.z = c.k >= Z_GATES ? '2' : c.k >= Z_LABELS ? '1' : '0'
    settle()
  }
  const clampK = (k: number) => { const c = vw.current; return Math.min(Math.max(k, c.fit * 0.5), Math.max(c.fit * 20, 4)) }
  const zoomAt = (f: number, px: number, py: number) => {
    const c = vw.current, k = clampK(c.k * f)
    c.x = px - ((px - c.x) * k) / c.k; c.y = py - ((py - c.y) * k) / c.k; c.k = k
  }
  const zoom = (f: number) => { zoomAt(f, vw.current.w / 2, vw.current.h / 2); apply() }
  const centerOn = (p: LonLat, k?: number, fy = vw.current.h / 2) => {
    if (!proj) return
    const c = vw.current, [x, y] = proj.fwd(p)
    c.k = clampK(k ?? c.k); c.x = c.w / 2 - x * c.k; c.y = fy - y * c.k
    apply()
  }
  const fit = () => {
    if (!map || !proj) return
    const c = vw.current, [x0, y0] = proj.fwd([map.bbox[0], map.bbox[3]]), [x1, y1] = proj.fwd([map.bbox[2], map.bbox[1]])
    c.k = clampK(c.fit); c.x = c.w / 2 - ((x0 + x1) / 2) * c.k; c.y = c.h / 2 - ((y0 + y1) / 2) * c.k
    apply()
  }
  useLayoutEffect(() => {
    const el = svgRef.current
    if (!el || !map || !proj) return
    let first = true
    const ro = new ResizeObserver(() => {
      const c = vw.current
      c.w = el.clientWidth; c.h = el.clientHeight
      if (!c.w || !c.h) return
      const [x0, y0] = proj.fwd([map.bbox[0], map.bbox[3]]), [x1, y1] = proj.fwd([map.bbox[2], map.bbox[1]])
      c.fit = Math.min(c.w / (x1 - x0), c.h / (y1 - y0))
      if (first) { first = false; centerOn(map.center, Math.max(c.fit, Math.min(c.w, c.h) / 700)) } else apply()
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [map, proj])
  useEffect(() => { if (pos && centerNext.current && map) { centerNext.current = false; centerOn(ll(pos), Math.max(vw.current.k, 0.6)) } }, [pos, map])

  // Desktop wheel zoom (React's wheel listener is passive, so it cannot stop the page scrolling).
  useEffect(() => {
    const el = svgRef.current
    if (!el) return
    const wheel = (e: WheelEvent) => { e.preventDefault(); const r = el.getBoundingClientRect(); zoomAt(Math.exp(-e.deltaY * 0.002), e.clientX - r.left, e.clientY - r.top); apply() }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [map])

  // Drag to pan, two fingers to pinch; a tap places the meeting point or picks a place.
  const ptrs = useRef(new Map<number, [number, number]>()), tap = useRef<[number, number] | null>(null), box = useRef<DOMRect>()
  const [placing, setPlacing] = useState(false)
  const local = (e: RPointerEvent): [number, number] => [e.clientX - box.current!.left, e.clientY - box.current!.top]
  const down = (e: RPointerEvent<SVGSVGElement>) => {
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
    apply()
  }
  const up = (e: RPointerEvent) => {
    if (!ptrs.current.delete(e.pointerId)) return
    const t = tap.current; tap.current = null
    if (t && e.type === 'pointerup' && proj && map) {
      const c = vw.current, xy: [number, number] = [(t[0] - c.x) / c.k, (t[1] - c.y) / c.k]
      if (placing) {
        const [lon, lat] = proj.inv(xy)
        setMeet({ lat, lon, label: meet?.label || 'Meeting point', city, at: Date.now() }); setPlacing(false)
      } else {
        let best: Place | null = null, bd = 24 / c.k // pick the nearest marker within a fingertip
        for (const m of markers) { const d = Math.hypot(m.xy[0] - xy[0], m.xy[1] - xy[1]); if (d < bd) { bd = d; best = m.p } }
        setSel(best)
      }
    }
  }

  // Static layers, projected once per city.
  const layers = useMemo(() => {
    if (!map || !proj) return null
    const path = (pts: LonLat[]) => 'M' + pts.map(p => proj.fwd(p).map(n => n.toFixed(1)).join(' ')).join('L')
    const areas: ReactNode[][] = [[], [], [], [], []], lines: ReactNode[] = [], points: ReactNode[] = []
    map.features.forEach((f, i) => {
      if ('a' in f) areas[AREA_ORDER[f.k]].push(<path key={i} className={'a-' + f.k} d={f.a.map(r => path(r) + 'Z').join('')}>{f.name && <title>{f.name}</title>}</path>)
      else if ('l' in f) lines.push(<path key={i} className={'l-' + f.k} d={path(f.l)}>{f.name && <title>{f.name}</title>}</path>)
      else if (f.k === 'gate') points.push(<g key={i} className="gate" style={at(proj.fwd(f.p))}><title>{[f.ref && `Gate ${f.ref}`, f.name].filter(Boolean).join(', ')}</title><circle className="gdot" r="4" /><g className="gbig"><circle r={f.ref && f.ref.length > 2 ? 15 : 13} /><text dy="4.3">{f.ref ?? ''}</text></g></g>)
      else if (f.k === 'poi' || f.k === 'station') points.push(<g key={i} className={f.k} style={at(proj.fwd(f.p))}>{f.k === 'station' ? <rect x="-6" y="-6" width="12" height="12" rx="3" /> : <circle r="5" />}{f.name && <text className="lab" x="9" y="4.5">{f.name}</text>}</g>)
    })
    return <><g className="areas">{areas}</g><g className="lines">{lines}</g><g className="points">{points}</g></>
  }, [map, proj])

  // Place markers: only the ones near the screen, and when nothing is filtered only close up.
  const markers = useMemo(() => {
    const c = vw.current
    if (!proj || !c.w || (!filtering && c.k < Z_GATES)) return []
    const mx = c.w / c.k / 2, my = c.h / c.k / 2, x0 = -c.x / c.k - mx, y0 = -c.y / c.k - my, x1 = x0 + 4 * mx, y1 = y0 + 4 * my
    const out: { p: Place; xy: [number, number] }[] = []
    for (const p of found) {
      const xy = proj.fwd(p.p)
      if (xy[0] > x0 && xy[0] < x1 && xy[1] > y0 && xy[1] < y1 && out.push({ p, xy }) >= MARKERS_MAX) break
    }
    return out
  }, [found, proj, filtering, tick])

  const pick = (p: Place) => {
    setSel(p); setPlacing(false); focusSel.current = true
    svgRef.current?.closest('.view')?.scrollTo({ top: 0, behavior: 'smooth' })
  }
  // A picked place goes in the middle of the map area left free by the search bar and its card.
  const topRef = useRef<HTMLDivElement>(null), botRef = useRef<HTMLDivElement>(null), focusSel = useRef(false)
  useLayoutEffect(() => {
    const s = svgRef.current?.getBoundingClientRect(), t = topRef.current?.getBoundingClientRect(), b = botRef.current?.getBoundingClientRect()
    if (!sel || !focusSel.current || !s || !t || !b) return
    focusSel.current = false
    centerOn(sel.p, Math.max(vw.current.k, Z_GATES), (t.bottom + b.top) / 2 - s.top)
  }, [sel])
  const switchCity = (c: City) => { setCity(c); setSel(null); setPlacing(false) }
  const meetHere = (p: Place) => { setMeet({ lat: p.p[1], lon: p.p[0], label: p.name || 'Meeting point', city, at: Date.now() }); setSel(null) }

  const geoMsg = geo === 'wait' ? 'Finding your location…'
    : geo === 'denied' ? 'Location is turned off for this app. Allow it in iPhone Settings › Privacy › Location Services › Safari Websites, then try again.'
      : geo === 'unavailable' && !pos ? "Can't find your location right now. Try again in the open." : ''
  const rows: { key: string; name: string; to: LonLat; note?: string; old?: boolean }[] = []
  if (meet) rows.push({ key: 'meet', name: meet.label || 'Meeting point', to: ll(meet), note: meet.city !== city ? `in ${CITIES.find(c => c.id === meet.city)?.label}` : undefined })
  if (partner) rows.push({ key: 'partner', name: TRAVELLERS[other], to: ll(partner), note: ago(partner.at), old: Date.now() - partner.at > STALE })
  const selInfo = sel && catInfo(sel.cat)

  return <>
    <div className="map">
      {map && proj ? <svg ref={svgRef} className="mapsvg" role="img" aria-label={`Map of ${map.title}`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <g ref={gRef} className="map-g">
          {layers}
          <g className="places">{markers.map(({ p, xy }, i) => <g key={i} className="place" style={at(xy)}><circle r="7" fill={catInfo(p.cat).color} /></g>)}</g>
          {pos && <circle className="acc" cx={proj.fwd(ll(pos))[0]} cy={proj.fwd(ll(pos))[1]} r={pos.acc} />}
          {sel && <g className="place sel" style={at(proj.fwd(sel.p))}><circle className="ring" r="15" /><circle r="8" fill={selInfo!.color} /><text className="lab" x="19" y="4.5">{sel.name || selInfo!.label}</text></g>}
          {meet?.city === city && <g className="meet" style={at(proj.fwd(ll(meet)))}><path d="M0 0C-3-7-11-12-11-21a11 11 0 1 1 22 0C11-12 3-7 0 0Z" /><circle cy="-21" r="4" /><text className="lab" x="14" y="-17">{meet.label || 'Meeting point'}</text></g>}
          {partner && <g className={'who-' + other + (Date.now() - partner.at > STALE ? ' old' : '')} style={at(proj.fwd(ll(partner)))}><circle r="10" /><text className="ini" dy="4.3">{TRAVELLERS[other][0]}</text><text className="lab" x="15" y="4.5">{TRAVELLERS[other]} · {ago(partner.at)}</text></g>}
          {pos && <g className="mydot" style={at(proj.fwd(ll(pos)))}><circle r="8" /></g>}
        </g>
      </svg> : <p className="map-wait">{failed ? "Couldn't load the map. Open it once while online so it's saved on this phone." : 'Loading map…'}</p>}

      <div className="map-top" ref={topRef}>
        <div className="map-search">
          <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Search places" aria-label="Search places" enterKeyHint="search" />
          {q && <button onClick={() => setQ('')} aria-label="Clear search">×</button>}
        </div>
        <div className="chips" role="group" aria-label="Place types">
          <button className={cats.size ? '' : 'on'} aria-pressed={!cats.size} onClick={() => setCats(NO_CATS)}>All</button>
          {PLACE_CATS.map(c => <button key={c.cat} className={cats.has(c.cat) ? 'on' : ''} aria-pressed={cats.has(c.cat)} onClick={() => toggleCat(c.cat)} disabled={!counts[c.cat] && !cats.has(c.cat)}>
            <i style={{ background: c.color }} />{c.label} <small>{counts[c.cat] ?? 0}</small></button>)}
        </div>
        {map?.sample && !sel && <p className="map-note">Sample map — the full map is being prepared.</p>}
        {geoMsg && <p className="map-note">{geoMsg}</p>}
        {placing && <p className="map-note sand">Tap the map where you want to meet. <button onClick={() => setPlacing(false)}>Cancel</button></p>}
        {filtering && !sel && <button className="map-pill" onClick={() => listRef.current?.scrollIntoView({ behavior: 'smooth' })}>{found.length === 1 ? '1 place' : `${found.length} places`} · List ↓</button>}
        {pos && rows.length > 0 && <div className="map-dist" aria-label="Distances from you">
          {rows.map(r => <p key={r.key} className={r.old ? 'old' : ''}><b>{r.name}</b> <span className="arw" style={{ transform: `rotate(${bearing(here!, r.to)}deg)` }} aria-hidden="true">↑</span> {dir(here!, r.to)}{r.note && <small> · {r.note}</small>}</p>)}
        </div>}
      </div>

      <div className="map-ctl">
        <button onClick={() => zoom(1.6)} aria-label="Zoom in">+</button>
        <button onClick={() => zoom(1 / 1.6)} aria-label="Zoom out">−</button>
        <button className="fit" onClick={fit} aria-label="Show the whole map">Fit</button>
      </div>

      <div className="map-bot" ref={botRef}>
        {sel && <div className="map-card">
          <button className="x" onClick={() => setSel(null)} aria-label="Close">×</button>
          <b>{sel.name || selInfo!.label}</b>
          {sel.nameAr && <p lang="ar" dir="rtl">{sel.nameAr}</p>}
          <p className="m">{[selInfo!.label, here && dir(here, sel.p), sel.info?.level, sel.info?.cuisine, sel.info?.hours, sel.info?.phone].filter(Boolean).join(' · ')}</p>
          <button className="btn sand" onClick={() => meetHere(sel)}>Set as meeting point</button>
        </div>}
        {!sel && <div className="seg city">{CITIES.map(c => <button key={c.id} className={city === c.id ? 'on' : ''} aria-pressed={city === c.id} onClick={() => switchCity(c.id)}>{c.label}</button>)}</div>}
      </div>
      {map && <p className="map-attr">{map.attribution}</p>}
    </div>

    <div className="mapbar">
      <button className="btn ghost" onClick={() => (pos ? centerOn(ll(pos), Math.max(vw.current.k, 0.6)) : startGeo())} disabled={geo === 'wait'}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3.5" /><circle cx="12" cy="12" r="8" /><path d="M12 1v3M12 20v3M1 12h3M20 12h3" /></svg>
        {pos ? 'Center on me' : 'Show my location'}</button>
      <button className={'btn ' + (placing ? 'ghost' : 'sand')} onClick={() => { setPlacing(p => !p); setSel(null) }}>{placing ? 'Cancel' : meet ? 'Move meeting point' : 'Set meeting point'}</button>
    </div>

    <div className="tile mapme">
      <p className="lbl">Who's using this phone?</p>
      <div className="seg">{(['m', 'g'] as const).map(w => <button key={w} className={me === w ? 'on' : ''} aria-pressed={me === w} onClick={() => setMe(w)}>I'm {TRAVELLERS[w]}</button>)}</div>
      {!syncOn ? <p className="mnote">Seeing each other on the map needs sync. Set it up with the sync button at the top.</p> : <>
        <label className="mswitch"><span>Share my location<small>{!me ? 'Choose who you are first.' : !share ? `Lets ${TRAVELLERS[other]} see you on the map.` : pos ? 'Sharing every 15 seconds while the map is open.' : 'Tap Show my location to start.'}</small></span>
          <input type="checkbox" role="switch" checked={share} disabled={!me} onChange={e => { setShare(e.target.checked); if (e.target.checked && !pos) startGeo() }} /></label>
        {me && <p className="mnote">{partnerLoc ? `${TRAVELLERS[other]} shared their location ${ago(partnerLoc.at)}.` : `${TRAVELLERS[other]} hasn't shared a location yet.`}</p>}
      </>}
      {meet && <div className="meetrow">
        <label className="lbl" htmlFor="meetlabel">Meeting point{meet.city !== city ? ` (in ${CITIES.find(c => c.id === meet.city)?.label})` : ''}</label>
        <div className="add"><input id="meetlabel" value={meet.label} maxLength={40} placeholder="Meeting point" onChange={e => setMeet({ ...meet, label: e.target.value })} />
          <button className="btn ghost" onClick={() => { setMeet(null); setPlacing(false) }}>Clear</button></div>
      </div>}
      <p className="mnote">GPS is approximate under roofs and between tall buildings.</p>
    </div>

    <div className="tile places" ref={listRef}>
      <p className="lbl">{filtering ? 'Matching places' : pos ? 'Places near you' : 'Places'}{found.length > LIST_MAX && <small> · Showing {LIST_MAX} of {found.length}</small>}</p>
      {!found.length ? <p className="mnote">{places.length ? 'No places match. Try another word or category.' : 'No places on this map yet.'}</p>
        : <div className="plist">{listed.slice(0, LIST_MAX).map(({ p, d }, i) => {
          const c = catInfo(p.cat)
          return <button key={i} className={'prow' + (p === sel ? ' on' : '')} onClick={() => pick(p)}>
            <i style={{ background: c.color }} />
            <span><b>{p.name || c.label}</b>{p.nameAr && <span lang="ar" dir="rtl" className="ar">{p.nameAr}</span>}
              <small>{[c.label, here && `${fmtDist(d)} ${compass(bearing(here, p.p))}`, p.info?.level, p.info?.cuisine, p.info?.hours, p.info?.phone].filter(Boolean).join(' · ')}</small></span>
          </button>
        })}</div>}
    </div>
  </>
}

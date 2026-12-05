// Map screen: node web/e2e/map.cjs <base-url> [shots-dir]
// Opens the map from the header; checks the full-bleed map, the bottom sheet (peek/half/full), Locate me, Find nearby
// (Toilets sorted by distance with walk times, only toilets drawn), the place card and meeting point (from a place and
// picked on the map), gate search by number, Madinah, label collisions and the location-off toast. Works offline (no tiles).
const pw = require('playwright')
const engine = pw[process.env.BROWSER || 'chromium'] // BROWSER=webkit runs Safari's engine
const { devices } = pw
const base = (process.argv[2] || 'http://127.0.0.1:4173/').replace(/\/$/, '')
const shots = process.argv[3]
const fail = m => { console.error('FAIL: ' + m); process.exit(1) }
const TOP = 66 // bottom of the search pill inside the map (Map.tsx)

;(async () => {
  const px = process.env.HTTPS_PROXY || process.env.https_proxy
  const browser = await engine.launch(/^https:/.test(base) && px ? { proxy: { server: px }, ...(engine === pw.chromium ? { args: ['--ignore-certificate-errors'] } : {}) } : {})
  const { defaultBrowserType, ...iphone } = devices['iPhone 14']
  // Headless WebKit runs the sheet's slide animation late, so taps can land on a sheet that is still moving.
  // There the test uses Reduce Motion (the app's own no-animation path); Chromium exercises the animations.
  const context = await browser.newContext({ ...iphone, ignoreHTTPSErrors: true, ...(engine === pw.webkit ? { reducedMotion: 'reduce' } : {}) })
  await context.grantPermissions(['geolocation'])
  await context.setGeolocation({ latitude: 21.4229, longitude: 39.8257 }) // just west of the Ka'bah
  await context.addInitScript(() => { // count stopped GPS watches
    window.__cleared = 0
    const g = navigator.geolocation, clear = g.clearWatch.bind(g)
    g.clearWatch = id => { window.__cleared++; clear(id) }
    window.__motionAsks = 0 // iPhone's motion prompt: only on the second tap, never alongside the location prompt
    window.DeviceOrientationEvent = window.DeviceOrientationEvent || function () {}
    window.DeviceOrientationEvent.requestPermission = () => { window.__motionAsks++; return Promise.resolve('granted') }
  })
  const page = await context.newPage()
  const errors = []; page.on('pageerror', e => errors.push(e.message))
  const shot = async name => { if (shots) await page.screenshot({ path: `${shots}/map-${name}.png` }) }
  const settle = (ms = 900) => page.waitForTimeout(ms) // fly (480 ms) + sheet (380 ms) + labels (120 ms after the map stops)
  const snap = () => page.getAttribute('.msheet', 'data-snap')
  const sheetTop = () => page.evaluate(() => +document.querySelector('.msheet').style.transform.match(/,\s*(-?[\d.]+)px/)[1]) // the snap's resting offset (transitions run late in headless WebKit)
  const handle = async () => { const b = await page.locator('.sh-handle').boundingBox(); await page.mouse.click(b.x + 30, b.y + 6); await settle(650) } // the strip above the title
  const noOverlaps = async where => {
    const bad = await page.evaluate(() => {
      const boxes = [...document.querySelectorAll('.mapsvg .lab, .mapsvg .gbadge')].map(e => [e.textContent, e.getBoundingClientRect()]).filter(([, b]) => b.width)
      const out = []
      for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
        const [ta, a] = boxes[i], [tb, b] = boxes[j]
        if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) out.push(`${ta} / ${tb}`)
      }
      return { n: boxes.length, out }
    })
    if (bad.out.length) fail(`${where}: labels overlap: ${bad.out.join(', ')}`)
    return bad.n
  }
  const centred = sel => page.evaluate(([sel, TOP]) => { // in the middle of the free map: below the search pill, above the sheet
    const m = document.querySelector('.map').getBoundingClientRect(), p = document.querySelector(sel).getBoundingClientRect(), s = document.querySelector('.msheet').getBoundingClientRect()
    return { dx: Math.round(Math.abs((p.left + p.right) / 2 - (m.left + m.right) / 2)), dy: Math.round(Math.abs((p.top + p.bottom) / 2 - (m.top + TOP + s.top) / 2)) }
  }, [sel, TOP])
  const metres = t => { const m = t.match(/^(\d+(?:\.\d+)?) (m|km)/); return m ? +m[1] * (m[2] === 'km' ? 1000 : 1) : NaN }

  // 3 Dec: they are in Makkah, so the map opens on Makkah.
  await page.goto(base + '/?now=' + encodeURIComponent('2026-12-03T10:00:00+03:00') + '#/today', { waitUntil: 'networkidle' })
  await page.click('header a[aria-label="Map"]')
  await page.waitForSelector('#v-map .mapsvg .base path')
  if (!/#\/map$/.test(page.url())) fail('header button did not open #/map')
  if (!(await page.getAttribute('header a[aria-label="Map"]', 'class')).includes('on')) fail('map button not marked active')
  if (await page.locator('.tabs a', { hasText: 'Map' }).count()) fail('Map must not be a tab')
  if (!/Makkah/.test(await page.getAttribute('.mapsvg', 'aria-label'))) fail('did not open on Makkah')
  await settle()

  // Full bleed: edge to edge, from the header to the view's bottom padding (the tab bar), no card, nothing else in the view.
  const fill = await page.evaluate(() => {
    const v = document.querySelector('#v-map'), m = document.querySelector('.map'), r = m.getBoundingClientRect(), vr = v.getBoundingClientRect(), cs = getComputedStyle(m)
    return { left: r.left, right: r.right, w: innerWidth, top: r.top - vr.top, h: Math.round(r.height), content: Math.round(v.clientHeight - parseFloat(getComputedStyle(v).paddingBottom)), radius: cs.borderTopLeftRadius, border: cs.borderTopWidth, kids: v.children.length }
  })
  if (fill.left !== 0 || fill.right !== fill.w || fill.top !== 0 || Math.abs(fill.h - fill.content) > 1 || fill.radius !== '0px' || fill.border !== '0px' || fill.kids !== 1) fail('map does not fill the view: ' + JSON.stringify(fill))
  if (!/OpenStreetMap contributors/.test(await page.textContent('.attr'))) fail('attribution missing')
  // Default view: the Haram, with the Ka'bah in the free map; one search pill on top; no zoom buttons on touch.
  if (!(await page.isVisible('.mpill input[placeholder="Search gates, places, landmarks"]'))) fail('search pill missing')
  if (await page.isVisible('button[aria-label="Zoom in"]')) fail('zoom buttons shown on a touch screen')
  const k = await page.evaluate(TOP => { const b = document.querySelector('.mapsvg .kaaba').getBoundingClientRect(), m = document.querySelector('.map').getBoundingClientRect(), s = document.querySelector('.msheet').getBoundingClientRect(); return b.top > m.top + TOP && b.bottom < s.top && b.left > 0 && b.right < innerWidth }, TOP)
  if (!k) fail("Ka'bah not in view by default")
  if (await page.locator('.mapsvg .mk').count()) fail('places drawn with nothing chosen')
  if (!(await page.locator('.mapsvg .lab', { hasText: "Ka'bah" }).count())) fail("Ka'bah not labelled")
  await noOverlaps('default view')
  if ((await snap()) !== 'peek') fail('sheet does not start at peek')
  const peekText = await page.evaluate(() => { const s = document.querySelector('.msheet').getBoundingClientRect(), t = document.querySelector('.tabs').getBoundingClientRect(), n = [...document.querySelectorAll('.near button')][1].getBoundingClientRect(); return { nearBottom: n.bottom, tabsTop: t.top, sheetTop: s.top } })
  if (peekText.nearBottom > peekText.tabsTop) fail('Find nearby hidden under the tab bar at peek: ' + JSON.stringify(peekText))
  await shot('default')

  // Sheet: the handle steps peek → half → full → peek; a drag snaps.
  const tops = [await sheetTop()]
  for (const want of ['half', 'full', 'peek']) { await handle(); if ((await snap()) !== want) fail(`handle tap: expected ${want}, got ${await snap()}`); tops.push(await sheetTop()) }
  if (!(tops[1] < tops[0] && tops[2] < tops[1] && tops[3] === tops[0])) fail('sheet heights: ' + tops)
  const g = await page.locator('.sh-grab').boundingBox()
  await page.mouse.move(g.x + 40, g.y + 8); await page.mouse.down(); await page.mouse.move(g.x + 40, g.y - 60, { steps: 6 }); await page.mouse.move(g.x + 40, g.y - 160, { steps: 6 }); await page.mouse.up()
  await settle(500)
  if ((await snap()) === 'peek') fail('dragging the sheet up did not snap it open')
  await handle(); while ((await snap()) !== 'peek') await handle()

  // Locate me: blue dot, button filled while following.
  await page.click('button[aria-label="Locate me"]')
  await page.waitForSelector('.mapsvg .mydot'); await settle()
  if ((await page.getAttribute('button[aria-label="Locate me"]', 'aria-pressed')) !== 'true') fail('Locate me not shown as following')
  if (await page.evaluate(() => window.__motionAsks) !== 0) fail('first Locate tap asked for motion access')
  await page.click('button[aria-label="Locate me"]'); await settle(200)
  if (await page.evaluate(() => window.__motionAsks) !== 1) fail('second Locate tap did not ask for the compass')
  if (!(await page.locator('.mapsvg .acc').count())) fail('no accuracy halo')

  // Find nearby › Toilets: count in the title, nearest first with walk times, only toilets on the map.
  await page.click('.near button:has-text("Toilets")'); await settle()
  if (!/^Toilets · 47$/.test((await page.textContent('.sh-h h2')).trim())) fail('results title: ' + (await page.textContent('.sh-h h2')))
  if ((await snap()) !== 'half') fail('results did not open the sheet to half')
  const meta = await page.$$eval('.rrow small', els => els.map(e => e.textContent))
  if (meta.length < 20) fail('too few toilets listed: ' + meta.length)
  if (!meta.every(t => /^\d+(\.\d)? k?m (N|NE|E|SE|S|SW|W|NW) · \d+ min walk/.test(t))) fail('row without distance, direction and walk time: ' + meta.find(t => !/min walk/.test(t)))
  const ds = meta.map(metres)
  if (ds.some((d, i) => i && d < ds[i - 1])) fail('toilets not sorted by distance: ' + ds.slice(0, 10))
  const cats = await page.$$eval('.mapsvg .dyn [data-cat]', els => [...new Set(els.map(e => e.dataset.cat))])
  if (cats.join() !== 'toilet') fail('markers other than toilets drawn: ' + cats)
  await noOverlaps('toilets')
  await shot('toilets')

  // Tap a result: the map flies there, the card offers it as the meeting point.
  const first = (await page.textContent('.rrow >> nth=0 >> b')).trim()
  await page.click('.rrow >> nth=0'); await settle()
  if (!(await page.isVisible('.card'))) fail('place card missing')
  if ((await page.textContent('.sh-h h2')).trim() !== first) fail('card title is not the picked place')
  const c1 = await centred('.mapsvg .mk.sel .pdot')
  if (c1.dx > 4 || c1.dy > 4) fail('picked place not centred in the free map: ' + JSON.stringify(c1))
  await noOverlaps('picked place')
  await shot('place')
  await page.click('.card button:has-text("Set as meeting point")'); await settle()
  if (!(await page.isVisible('.two'))) fail('You two not shown after setting the meeting point')
  if ((await page.inputValue('.mname')) !== first) fail('meeting point not set from the place')
  if (!(await page.locator('.mapsvg .meet').count())) fail('meeting pin not drawn')
  if (!/\d+ k?m [NESW]{1,2} · \d+ min walk/.test(await page.textContent('.two'))) fail('meeting point distance missing')
  if (!/Not sharing yet/.test(await page.textContent('.two')) || !/Sharing needs sync \(not set up yet\)/.test(await page.textContent('.two'))) fail('You two: partner and sharing rows')
  await shot('you-two')

  // Move: crosshair, pan the map, Set here.
  const meet0 = await page.evaluate(() => JSON.parse(localStorage.getItem('up.meet')))
  await page.click('.two .pill:has-text("Move")'); await settle(500)
  if (!(await page.isVisible('.crosshair svg')) || (await snap()) !== 'peek') fail('Move did not start picking on the map')
  const m = await page.locator('.mapsvg').boundingBox()
  await page.mouse.move(m.x + m.width / 2, m.y + 150); await page.mouse.down(); await page.mouse.move(m.x + m.width / 2 - 70, m.y + 200, { steps: 8 }); await page.mouse.up()
  await shot('pick')
  await page.click('.pick button:has-text("Set here")'); await settle()
  const meet1 = await page.evaluate(() => JSON.parse(localStorage.getItem('up.meet')))
  if (!meet1 || (meet1.lat === meet0.lat && meet1.lon === meet0.lon)) fail('Set here did not move the meeting point')
  // Clear, then Set › Pick on map › Set here.
  await page.click('.two .pill:has-text("Clear")')
  if (await page.evaluate(() => JSON.parse(localStorage.getItem('up.meet')))) fail('meeting point not cleared')
  await page.click('.two .pill:has-text("Set")')
  await page.click('.meetmenu button:has-text("Pick on map")'); await settle(500)
  await page.click('.pick button:has-text("Set here")'); await settle()
  if ((await page.inputValue('.mname')) !== 'Meeting point') fail('picked meeting point not set')

  // The sheet header must never cover the first visible row (reported on iPhone after setting a meeting point).
  await page.waitForTimeout(700) // let the scroll to "You two" finish
  const covered = await page.evaluate(() => { const b = document.querySelector('.sh-body'); if (!b) return 'no sheet'
    const top = b.getBoundingClientRect().top
    const rows = [...b.querySelectorAll('.trow, .near')].map(e => e.getBoundingClientRect()).filter(r => r.height && r.bottom > top + 2 && r.top < top - 2)
    return rows.length ? `a row is cut off under the sheet header (top ${Math.round(top)})` : '' })
  if (covered) fail('sheet: ' + covered)
  // Search by gate number: "79" → King Fahd gate, and tapping flies there.
  await page.fill('.mpill input', '79'); await settle(500)
  if (!/^Gate 79 · King Fahd/.test((await page.textContent('.rrow >> nth=0 >> b')).trim())) fail('search 79: ' + (await page.textContent('.rrow >> nth=0')))
  if ((await page.locator('.rrow', { hasText: /Gate \d*79\d* ·|Gate \d*79\d*$/ }).count()) !== 1) fail('"79" matched other gate numbers')
  await page.click('.rrow >> nth=0'); await settle()
  await page.waitForSelector('.mapsvg .gt.sel .gbadge text', { state: 'attached', timeout: 30000 }) // badges are placed once the fly-to animation settles (slow in headless WebKit)
  if ((await page.textContent('.mapsvg .gt.sel .gbadge text')) !== '79') fail('gate 79 not highlighted')
  const c2 = await centred('.mapsvg .gt.sel .gbadge rect')
  if (c2.dx > 4 || c2.dy > 4) fail('gate 79 not centred: ' + JSON.stringify(c2))
  await noOverlaps('gate 79')
  await page.click('.card button:has-text("Back to list")')
  if (!(await page.isVisible('.rrow'))) fail('Back to list')
  for (const [q, want] of [['safa', 'As Safa'], ['zamzam', 'Zamzam filling point'], ['king abdul aziz', 'Gate 1 · King Abdul Aziz']]) {
    await page.fill('.mpill input', q); await settle(400)
    if ((await page.textContent('.rrow >> nth=0 >> b')).trim() !== want) fail(`search ${q}: ${await page.textContent('.rrow >> nth=0 >> b')}`)
  }
  await page.fill('.mpill input', 'zzqx'); await settle(400)
  if (!(await page.isVisible('text=Nothing found. Try a gate number, a place or a landmark.'))) fail('no-results message')
  await page.click('button[aria-label="Clear search"]'); await settle(500)
  if ((await snap()) !== 'peek' || !(await page.isVisible('.near'))) fail('clearing the search did not go back')

  // Madinah: the Prophet's Mosque with the Rawdah.
  await page.click('.sh-h .swap'); await settle(1200)
  await page.waitForFunction(() => /Madinah/.test(document.querySelector('.mapsvg')?.getAttribute('aria-label')))
  await settle()
  if (!(await page.locator('.mapsvg .lab', { hasText: 'Rawdah' }).count())) fail('Madinah map shows no Rawdah')
  if ((await page.textContent('.sh-h h2')).trim() !== 'Madinah') fail('sheet title not Madinah')
  await noOverlaps('Madinah')
  await shot('madinah')
  await page.fill('.mpill input', 'rawdah'); await settle(400)
  if ((await page.textContent('.rrow >> nth=0 >> b')).trim() !== 'Rawdah') fail('search rawdah')
  await page.click('button[aria-label="Clear search"]')

  if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) fail('sideways scroll')
  const tiny = await page.evaluate(() => [...document.querySelectorAll('#v-map button, #v-map a')].filter(e => { const b = e.getBoundingClientRect(); return b.width && (b.height < 44 || b.width < 44) }).map(e => (e.getAttribute('aria-label') || e.textContent).trim().slice(0, 20)))
  if (tiny.length) fail('tap targets under 44px: ' + tiny)
  const small = await page.evaluate(() => [...document.querySelectorAll('#v-map *')].filter(e => e.childNodes.length && [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()) && e.getBoundingClientRect().width && parseFloat(getComputedStyle(e).fontSize) < 12).map(e => e.textContent.slice(0, 20)))
  if (small.length) fail('text under 12px: ' + small)

  // Leaving the screen stops GPS.
  await page.click('.tabs a:has-text("Today")'); await page.waitForSelector('#v-today')
  if (!(await page.evaluate(() => window.__cleared))) fail('GPS still watched after leaving the map')

  // Location off: a short toast with the steps behind "How to fix".
  const ctx2 = await browser.newContext({ ...iphone, ignoreHTTPSErrors: true })
  await ctx2.addInitScript(() => { navigator.geolocation.watchPosition = (ok, err) => { setTimeout(() => err({ code: 1, PERMISSION_DENIED: 1, message: 'denied' }), 50); return 1 } })
  const p2 = await ctx2.newPage(); p2.on('pageerror', e => errors.push(e.message))
  await p2.goto(base + '/#/map', { waitUntil: 'networkidle' }); await p2.waitForSelector('.mapsvg')
  await p2.click('button[aria-label="Locate me"]')
  await p2.waitForSelector('.toast >> text=Location is off for this app')
  await p2.click('.toast button:has-text("How to fix")')
  if (!/Location Services › Safari Websites → While Using the App/.test(await p2.textContent('.toast ol'))) fail('How to fix steps')
  if (shots) await p2.screenshot({ path: `${shots}/map-location-off.png` })
  await p2.click('.toast button[aria-label="Dismiss"]')
  await p2.waitForSelector('.toast', { state: 'detached', timeout: 2000 }).catch(() => fail('toast not dismissed'))

  // The panel's text runs down to the tab bar, also when the view's padding is taller than the bar (iPhone home screen).
  const clipGap = () => p2.evaluate(() => {
    const b = document.querySelector('.sh-body'), r = b.getBoundingClientRect()
    return Math.round(r.bottom - parseFloat(/inset\(0px 0px ([\d.]+)px/.exec(b.style.clipPath)[1]) - document.querySelector('.tabs').getBoundingClientRect().top)
  })
  await p2.waitForTimeout(500)
  if (await clipGap() < 0) fail('panel cut above the tab bar: ' + await clipGap())
  await p2.addStyleTag({ content: '.view{padding-bottom:200px!important}' }); await p2.waitForTimeout(600)
  if (await clipGap() < 0) fail('panel cut above the tab bar (iPhone padding): ' + await clipGap())
  if (!(await p2.evaluate(() => { const t = document.querySelector('.tabs').getBoundingClientRect(); return document.elementFromPoint(t.left + t.width / 2, t.top + 4).closest('.tabs') }))) fail('panel shows on top of the tab bar')

  if (errors.length) fail('page errors: ' + errors.join(' / '))
  await browser.close(); console.log('PASS: Map (full bleed, sheet, Locate me, Find nearby, place card, meeting point, gate search, Madinah, labels, location off)')
})()

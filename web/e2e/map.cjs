// Map screen: node web/e2e/map.cjs <base-url> [shots-dir]
// Opens the map from the header, draws it, switches cities, zooms, shows GPS, drops a meeting point,
// searches and filters places, and centres on a picked place. Works offline (no tiles).
const pw = require('playwright')
const engine = pw[process.env.BROWSER || 'chromium'] // BROWSER=webkit runs Safari's engine
const { devices } = pw
const base = (process.argv[2] || 'http://127.0.0.1:4173/').replace(/\/$/, '')
const shots = process.argv[3]
const fail = m => { console.error('FAIL: ' + m); process.exit(1) }

;(async () => {
  const px = process.env.HTTPS_PROXY || process.env.https_proxy
  const browser = await engine.launch(/^https:/.test(base) && px ? { proxy: { server: px }, ...(engine === pw.chromium ? { args: ['--ignore-certificate-errors'] } : {}) } : {})
  const { defaultBrowserType, ...iphone } = devices['iPhone 14']
  const context = await browser.newContext({ ...iphone, ignoreHTTPSErrors: true })
  await context.grantPermissions(['geolocation'])
  await context.setGeolocation({ latitude: 21.4229, longitude: 39.8257 }) // just west of the Ka'bah
  await context.addInitScript(() => { // count stopped GPS watches
    window.__cleared = 0
    const g = navigator.geolocation, clear = g.clearWatch.bind(g)
    g.clearWatch = id => { window.__cleared++; clear(id) }
  })
  const page = await context.newPage()
  const errors = []; page.on('pageerror', e => errors.push(e.message))
  const transform = () => page.getAttribute('.map-g', 'transform')
  const scale = async () => +(await transform()).match(/scale\(([\d.e-]+)\)/)[1]

  // 3 Dec: they are in Makkah, so the map opens on Makkah.
  await page.goto(base + '/?now=' + encodeURIComponent('2026-12-03T10:00:00+03:00') + '#/today', { waitUntil: 'networkidle' })
  await page.click('header a[aria-label="Map"]')
  await page.waitForSelector('#v-map .mapsvg .areas path')
  if (!/#\/map$/.test(page.url())) fail('header button did not open #/map')
  if (!(await page.getAttribute('header a[aria-label="Map"]', 'class')).includes('on')) fail('map button not marked active')
  if (await page.locator('.tabs a', { hasText: 'Map' }).count()) fail('Map must not be a tab')
  const counts = await page.evaluate(() => ['.areas path', '.lines path', '.gate', '.poi'].map(s => document.querySelectorAll('.mapsvg ' + s).length))
  if (counts.some(n => !n)) fail('map features missing: ' + counts)
  if (!/Makkah/.test(await page.getAttribute('.mapsvg', 'aria-label'))) fail('did not open on Makkah')
  if (!/OpenStreetMap contributors/.test(await page.textContent('.map-attr'))) fail('attribution missing')
  if (await page.isVisible('text=Sample map — the full map is being prepared.')) fail('still showing the sample map, not the real OpenStreetMap data')
  if ((await page.locator('.mapsvg path, .mapsvg polygon, .mapsvg polyline').count()) < 200) fail('real map has too few shapes')

  // Zoom buttons change the transform; Fit zooms out to the whole map.
  const s0 = await scale()
  await page.click('button[aria-label="Zoom in"]'); const s1 = await scale()
  await page.click('button[aria-label="Zoom out"]'); await page.click('button[aria-label="Zoom out"]'); const s2 = await scale()
  if (!(s1 > s0 && s2 < s1 && s2 < s0)) fail(`zoom buttons: ${s0} → ${s1} → ${s2}`)
  await page.click('button[aria-label="Show the whole map"]'); if (!((await scale()) < s0)) fail('Fit did not show the whole map')

  // Madinah and back.
  await page.click('.seg.city button:has-text("Madinah")')
  await page.waitForFunction(() => /Madinah/.test(document.querySelector('.mapsvg')?.getAttribute('aria-label')))
  if (!(await page.locator('.mapsvg .poi text', { hasText: /Rawda/i }).count())) fail('Madinah map has no Rawdah')
  await page.click('.seg.city button:has-text("Makkah")')
  await page.waitForFunction(() => /Makkah/.test(document.querySelector('.mapsvg')?.getAttribute('aria-label')))

  // My location.
  await page.click('button:has-text("Show my location")')
  await page.waitForSelector('.mapsvg .mydot')
  await page.waitForSelector('button:has-text("Center on me")')

  // Meeting point: tap the map, then the distance card shows it.
  await page.click('button:has-text("Set meeting point")')
  const box = await page.locator('.mapsvg').boundingBox()
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2 + 30)
  await page.waitForSelector('.mapsvg .meet')
  const dist = await page.textContent('.map-dist')
  if (!/Meeting point/.test(dist) || !/\d+ m [NESW]{1,2}/.test(dist)) fail('distance card: ' + dist)
  shots && await page.screenshot({ path: `${shots}/map-meet.png` })

  // Search places, by English and Arabic name.
  await page.fill('.map-search input', 'baik')
  await page.waitForFunction(() => document.querySelectorAll('.prow').length >= 2)
  if (!/Al ?baik/i.test(await page.textContent('.prow'))) fail('search for "baik"')
  if (!(await page.locator('.mapsvg .places .place').count())) fail('matching place not drawn on the map')
  await page.fill('.map-search input', 'صيدلية')
  await page.waitForFunction(() => document.querySelectorAll('.prow').length >= 1) // Arabic name search
  await page.fill('.map-search input', 'zzqx')
  await page.waitForSelector('text=No places match. Try another word or category.')
  await page.click('button[aria-label="Clear search"]')

  // Category chips: one, two, then All.
  await page.click('.chips button:has-text("Pharmacy")')
  await page.waitForFunction(() => document.querySelectorAll('.prow').length >= 10)
  const pharm = await page.locator('.prow').count()
  if ((await page.getAttribute('.chips button:has-text("Pharmacy")', 'aria-pressed')) !== 'true') fail('chip not pressed')
  await page.click('.chips button:has-text("Hotels")')
  await page.waitForFunction(n => document.querySelectorAll('.prow').length > n, pharm)
  await page.click('.chips button:has-text("All")')
  const all = await page.locator('.prow').count()
  if (all < 15) fail('All did not clear the filter: ' + all)

  // Pick a result: the map centres on it and offers it as the meeting point.
  await page.fill('.map-search input', 'starbucks')
  await page.waitForFunction(() => document.querySelectorAll('.prow').length >= 1)
  await page.click('.prow >> nth=0')
  await page.waitForSelector('.mapsvg .place.sel'); await page.waitForTimeout(700)
  const spot = await page.evaluate(() => { // horizontally centred, in the free space between the search bar and the place card
    const s = document.querySelector('.mapsvg').getBoundingClientRect(), p = document.querySelector('.mapsvg .place.sel circle:not(.ring)').getBoundingClientRect()
    const top = document.querySelector('.map-top').getBoundingClientRect().bottom, bot = document.querySelector('.map-bot').getBoundingClientRect().top
    return { dx: Math.abs(p.x + p.width / 2 - (s.x + s.width / 2)), dy: Math.abs(p.y + p.height / 2 - (top + bot) / 2), free: bot - top }
  })
  if (spot.dx > 4 || spot.dy > 4 || spot.free < 40) fail('picked place not centred in view: ' + JSON.stringify(spot))
  if (!(await page.isVisible('.map-card >> text=Starbucks'))) fail('place card missing')
  shots && await page.screenshot({ path: `${shots}/map-place.png` })
  await page.click('.map-card button:has-text("Set as meeting point")')
  if ((await page.inputValue('#meetlabel')) !== 'Starbucks') fail('place not set as meeting point')

  // Who am I, kept on this phone.
  await page.click('button:has-text("I\'m Ghuncha")')
  if ((await page.evaluate(() => localStorage.getItem('up.me'))) !== '"g"') fail('who am I not saved')

  if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) fail('sideways scroll')
  const tiny = await page.evaluate(() => [...document.querySelectorAll('#v-map button, #v-map a')].filter(e => { const b = e.getBoundingClientRect(); return b.width && (b.height < 40 || b.width < 40) }).map(e => e.textContent.trim().slice(0, 20)))
  if (tiny.length) fail('tap targets under 40px: ' + tiny)

  // Leaving the screen stops GPS.
  await page.click('.tabs a:has-text("Today")'); await page.waitForSelector('#v-today')
  if (!(await page.evaluate(() => window.__cleared))) fail('GPS still watched after leaving the map')
  if (errors.length) fail('page errors: ' + errors.join(' / '))
  await browser.close(); console.log('PASS: Map (header button, draw, cities, zoom, GPS, meeting point, search, filters, pick place)')
})()

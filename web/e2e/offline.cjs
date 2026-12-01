// Offline: node web/e2e/offline.cjs <base-url> [shots-dir]   (needs a production build: the service worker only registers there)
// Loads the app once online, opens the English book, then goes offline and checks every tab and the book still work.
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
  const page = await context.newPage()
  const errors = []; page.on('pageerror', e => errors.push(e.message)) // failed /api requests are expected offline and are not page errors
  const cur = async () => +(await page.inputValue('#pagenum'))
  const waitDrawn = async () => { const n = await cur(); await page.waitForFunction(n => { const c = document.querySelector(`.pg:nth-child(${n}) canvas`); return c && c.width > 300 }, n, { timeout: 30000 }) }
  const inked = async () => page.$eval(`.pg:nth-child(${await cur()}) canvas`, c => {
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let dark = 0
    for (let i = 0; i < d.length; i += 4 * 97) if (d[i] < 128) dark++
    return c.width > 300 && dark > 20
  })

  // Online: install the worker, reload so it controls the page, then open the book once so it gets cached.
  await page.goto(base + '/#/today', { waitUntil: 'networkidle' })
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => 1))
  await page.reload({ waitUntil: 'networkidle' })
  if (!(await page.evaluate(() => !!navigator.serviceWorker.controller))) fail('service worker is not controlling the page')
  await page.goto(base + '/#/read', { waitUntil: 'networkidle' })
  await waitDrawn()
  await page.waitForFunction(() => caches.match('/books/rafiq-ul-haramayn-en.pdf').then(Boolean), null, { timeout: 60000, polling: 500 })
  const hasMap = await page.evaluate(() => !!document.querySelector('a[href="#/map"]'))

  // Offline from here on. Playwright's WebKit offline mode also blocks service-worker responses, so there it fails
  // with "internal error"; to test WebKit, stop the server here instead of calling setOffline.
  await context.setOffline(true)
  await page.goto(base + '/#/today'); await page.reload()
  await page.waitForSelector('#v-today .status', { timeout: 15000 }).catch(() => fail('Today did not render offline'))
  if (!(await page.textContent('#clock'))?.trim()) fail('header clock missing offline')
  shots && await page.screenshot({ path: `${shots}/offline-today.png` })
  for (const tab of ['umrah', 'count', 'plan', 'pack', ...(hasMap ? ['map'] : [])]) {
    await page.goto(`${base}/#/${tab}`)
    await page.waitForSelector(`#v-${tab}`, { timeout: 10000 }).catch(() => fail(`${tab} tab did not open offline`))
    if (!(await page.$eval(`#v-${tab}`, e => e.textContent.trim().length > 20))) fail(`${tab} tab is empty offline`)
  }
  await page.goto(base + '/#/read')
  await waitDrawn().catch(() => fail('book page did not draw offline')); await page.waitForTimeout(800)
  if (!(await inked())) fail('book page is blank offline')
  shots && await page.screenshot({ path: `${shots}/offline-read.png` })
  if (errors.length) fail('page errors: ' + errors.join(' / '))
  await browser.close(); console.log(`PASS: offline (shell, tabs${hasMap ? ', map' : ''}, cached book) in ${process.env.BROWSER || 'chromium'}`)
})()

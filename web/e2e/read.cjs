// Read tab: node web/e2e/read.cjs <base-url> [shots-dir]
// Opens both books, renders a page, pages forward, searches, jumps to a result, and checks it remembers the page.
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
  const page = await (await browser.newContext({ ...iphone, ignoreHTTPSErrors: true })).newPage()
  const errors = []; page.on('pageerror', e => errors.push(e.message))
  const cur = async () => +(await page.inputValue('#pagenum'))
  const inked = async () => page.$eval(`.pg:nth-child(${await cur()}) canvas`, c => { // the current page really drew: dark ink on white
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let dark = 0
    for (let i = 0; i < d.length; i += 4 * 97) if (d[i] < 128) dark++
    return c.width > 300 && dark > 20
  })
  const waitDrawn = async () => { const n = await cur(); await page.waitForFunction(n => { const c = document.querySelector(`.pg:nth-child(${n}) canvas`); return c && c.width > 300 }, n, { timeout: 30000 }) }

  await page.goto(base + '/#/read', { waitUntil: 'networkidle' })
  await waitDrawn(); await page.waitForTimeout(800)
  if (!(await inked())) fail('English page 1 did not render')
  if (!/of 296/.test(await page.textContent('.pager'))) fail('English page count')

  await page.click('button[aria-label="Next page"]'); await page.waitForTimeout(600)
  if ((await page.inputValue('#pagenum')) !== '2') fail('next page')

  // Scrolling moves through the book and the page number follows.
  const before = await cur()
  for (let i = 0; i < 6; i++) { await page.evaluate(() => document.querySelector('.view').scrollBy(0, 500)); await page.waitForTimeout(150) } // mobile WebKit has no mouse wheel
  await page.waitForTimeout(500)
  if (!((await cur()) > before)) fail('scrolling did not advance the page number')
  await waitDrawn(); await page.waitForTimeout(800)
  if (!(await inked())) fail('scrolled-to page did not render')
  const drawn = await page.$$eval('.pg canvas', cs => cs.filter(c => c.width > 300).length)
  if (drawn > 12) fail(`too many pages held in memory: ${drawn}`)
  await page.click('button[aria-label="Previous page"]'); await page.waitForTimeout(400)
  await page.fill('#pagenum', '2'); await page.press('#pagenum', 'Enter'); await page.waitForTimeout(600)
  if ((await cur()) !== 2) fail('typing a page number did not jump back')

  await page.fill('#booksearch', 'bab us salam')
  await page.waitForSelector('.hit', { timeout: 15000 })
  const first = await page.textContent('.hit')
  if (!/Page 50/.test(first) || !/Bāb-us-Salām/.test(first)) fail('search result: ' + first.slice(0, 80))
  shots && await page.screenshot({ path: `${shots}/read-search.png` })
  await page.click('.hit >> nth=0'); await waitDrawn(); await page.waitForTimeout(800)
  if ((await page.inputValue('#pagenum')) !== '50') fail('jump to result page')
  if (!(await inked())) fail('page 50 did not render')
  shots && await page.screenshot({ path: `${shots}/read-page.png` })

  await page.selectOption('#book', 'ur'); await page.waitForFunction(() => /of 272/.test(document.querySelector('.pager')?.textContent)); await waitDrawn(); await page.waitForTimeout(800)
  if (!/of 272/.test(await page.textContent('.pager'))) fail('Urdu page count')
  await page.fill('#booksearch', 'ihram'); await page.waitForSelector('.hit', { timeout: 15000 })
  if (!(await page.locator('.hit').count())) fail('Urdu search')
  await page.fill('#booksearch', 'zzqxv'); await page.waitForSelector('text=No pages mention')

  await page.fill('#booksearch', ''); await page.selectOption('#book', 'en'); await page.waitForFunction(() => /of 296/.test(document.querySelector('.pager')?.textContent)); await waitDrawn()
  await page.reload({ waitUntil: 'networkidle' }); await waitDrawn()
  if ((await page.inputValue('#pagenum')) !== '50') fail('did not remember the English page')
  if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) fail('sideways scroll')
  const over = await page.evaluate(() => [...document.querySelectorAll('.read *')].filter(e => !e.closest('.pageframe') || e.matches('.pageframe')).filter(e => e.getBoundingClientRect().right > innerWidth - 15).map(e => e.className || e.tagName))
  if (over.length) fail('runs off the right edge: ' + over.slice(0, 5))
  if (errors.length) fail('page errors: ' + errors.join(' / '))
  await browser.close(); console.log('PASS: Read tab (both books, render, page, search, jump, remember)')
})()

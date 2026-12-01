// Two-phone sync test: node web/e2e/sync.cjs <base-url>
// Phone A creates a trip code, phone B joins with the link, and edits must reach the other phone.
const pw = require('playwright')
const engine = pw[process.env.BROWSER || 'chromium'] // BROWSER=webkit runs Safari's engine
const base = (process.argv[2] || 'http://127.0.0.1:4173/').replace(/\/$/, '')
const fail = m => { console.error('FAIL: ' + m); process.exit(1) }

;(async () => {
  const px = process.env.HTTPS_PROXY || process.env.https_proxy
  const remote = /^https:/.test(base)
  const browser = await engine.launch(remote && px ? { proxy: { server: px }, ...(engine === pw.chromium ? { args: ['--ignore-certificate-errors'] } : {}) } : {})
  const phone = async () => {
    const ctx = await browser.newContext({ viewport: { width: 375, height: 812 }, ignoreHTTPSErrors: true })
    const page = await ctx.newPage(); const errors = []
    page.on('pageerror', e => errors.push(e.message)); page.errors = errors
    return page
  }
  const a = await phone(), b = await phone()

  await a.goto(base + '/#/plan', { waitUntil: 'networkidle' })
  await a.click('button[aria-label^="Sync"]')
  await a.click('text=Create trip code')
  const code = await a.evaluate(() => localStorage.getItem('up.tripCode'))
  if (!/^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(code || '')) fail('no trip code created: ' + code)
  await a.keyboard.press('Escape')

  // Phone A edits three synced lists.
  await a.click('.days button:nth-child(4)')
  await a.fill('input[placeholder="Add to this day"]', 'Meet at gate 79'); await a.click('#v-plan form button')
  await a.click('.tabs a[href="#/pack"]'); await a.check('#pk1')
  await a.click('.tabs a[href="#/umrah"]'); await a.click('text=Mark as done')
  await a.waitForFunction(() => (JSON.parse(localStorage.getItem('up.pending') || '[]')).length === 0, null, { timeout: 15000 })
    .catch(() => fail('phone A did not upload its changes'))

  // Phone B joins with the link and must see them.
  await b.goto(`${base}/?trip=${code}#/plan`, { waitUntil: 'networkidle' })
  await b.click('.days button:nth-child(4)')
  await b.waitForFunction(() => /Meet at gate 79/.test(document.querySelector('#v-plan').textContent), null, { timeout: 15000 })
    .catch(() => fail('plan item did not reach phone B'))
  await b.click('.tabs a[href="#/pack"]')
  if (!(await b.isChecked('#pk1'))) fail('packing tick did not reach phone B')
  await b.click('.tabs a[href="#/today"]')
  if (!/1 of 6 done/.test(await b.textContent('#v-today'))) fail('Umrah progress did not reach phone B')
  if (await b.evaluate(() => location.search.includes('trip='))) fail('trip code left in the address bar')

  // Phone B deletes the item; phone A must lose it after its next sync.
  await b.click('.tabs a[href="#/plan"]'); await b.click('.days button:nth-child(4)')
  await b.click('#v-plan .del >> nth=-1')
  await b.waitForFunction(() => (JSON.parse(localStorage.getItem('up.pending') || '[]')).length === 0, null, { timeout: 15000 })
  await a.reload({ waitUntil: 'networkidle' }); await a.click('.tabs a[href="#/plan"]'); await a.click('.days button:nth-child(4)')
  await a.waitForFunction(() => !/Meet at gate 79/.test(document.querySelector('#v-plan').textContent), null, { timeout: 15000 })
    .catch(() => fail('delete on phone B did not reach phone A'))

  // A third phone with no code must not see the trip.
  const c = await phone(); await c.goto(base + '/#/pack', { waitUntil: 'networkidle' })
  if (await c.isChecked('#pk1')) fail('data leaked to a phone without the code')

  for (const p of [a, b, c]) if (p.errors.length) fail('page errors: ' + p.errors.join(' / '))
  await browser.close(); console.log('PASS: two-phone sync (code ' + code.slice(0, 4) + '-…)')
})()

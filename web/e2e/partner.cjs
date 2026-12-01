// Partner location on the Map, end to end: node web/e2e/partner.cjs <base-url>
// Two phones at different GPS positions join one trip, each says who they are and shares; each must see the other.
const pw = require('playwright')
const engine = pw[process.env.BROWSER || 'chromium'] // BROWSER=webkit runs Safari's engine
const base = (process.argv[2] || 'http://127.0.0.1:4173/').replace(/\/$/, '')
const fail = m => { console.error('FAIL: ' + m); process.exit(1) }

;(async () => {
  const px = process.env.HTTPS_PROXY || process.env.https_proxy
  const browser = await engine.launch(/^https:/.test(base) && px ? { proxy: { server: px }, ...(engine === pw.chromium ? { args: ['--ignore-certificate-errors'] } : {}) } : {})
  const { defaultBrowserType, ...iphone } = pw.devices['iPhone 14']
  const phone = async (lat, lon) => {
    const ctx = await browser.newContext({ ...iphone, ignoreHTTPSErrors: true, ...(engine === pw.webkit ? { reducedMotion: 'reduce' } : {}) })
    await ctx.grantPermissions(['geolocation']).catch(() => {}); await ctx.setGeolocation({ latitude: lat, longitude: lon })
    const page = await ctx.newPage(); page.errors = []; page.on('pageerror', e => page.errors.push(e.message)); return page
  }
  const share = async (page, who) => {
    await page.waitForSelector('button.trow:has-text("Location sharing")', { timeout: 20000 })
    await page.click('button.trow:has-text("Location sharing")')
    await page.click(`.seg button:has-text("I'm ${who}")`)
    await page.check('input[role="switch"]')
  }
  const sees = (page, name) => page.waitForFunction(n => {
    const row = [...document.querySelectorAll('.two .trow')].find(r => r.textContent.includes(n))
    return document.querySelector('.mapsvg .partner') && row && /updated/.test(row.textContent) ? row.textContent : false
  }, name, { timeout: 45000 }).then(h => h.jsonValue()).catch(() => fail(`${name} not visible to the other phone`))

  const mustaq = await phone(21.4229, 39.8257) // near the Ka'bah
  await mustaq.goto(base + '/#/map', { waitUntil: 'networkidle' })
  await mustaq.click('button[aria-label^="Sync"]'); await mustaq.click('text=Create trip code')
  const code = await mustaq.evaluate(() => localStorage.getItem('up.tripCode')); if (!code) fail('no trip code')
  await mustaq.keyboard.press('Escape')
  await share(mustaq, 'Mustaq')

  const ghuncha = await phone(21.4241, 39.8243) // near King Fahd Gate 79, about 200 m away
  await ghuncha.goto(`${base}/?trip=${code}#/map`, { waitUntil: 'networkidle' })
  await share(ghuncha, 'Ghuncha')

  const g = await sees(ghuncha, 'Mustaq'), m = await sees(mustaq, 'Ghuncha')
  const metres = t => { const x = /(\d+(?:\.\d+)?)\s*(k?m)\b/.exec(t); return x ? +x[1] * (x[2] === 'km' ? 1000 : 1) : NaN }
  for (const [who, t] of [['Ghuncha sees Mustaq', g], ['Mustaq sees Ghuncha', m]]) {
    const d = metres(t); if (!(d > 100 && d < 400)) fail(`${who}: distance looks wrong: ${t}`)
    console.log(`  ${who}: ${t.replace(/\s+/g, ' ').trim()}`)
  }
  for (const p of [mustaq, ghuncha]) if (p.errors.length) fail('page errors: ' + p.errors.join(' / '))
  await browser.close(); console.log('PASS: partner location (two phones share and see each other on the map)')
})()

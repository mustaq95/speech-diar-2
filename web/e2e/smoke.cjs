// Browser smoke test: node web/e2e/smoke.cjs <base-url> [shots-dir]
// Drives every tab at phone and desktop size and fails on any console error or broken behaviour.
const pw = require('playwright')
const engine = pw[process.env.BROWSER || 'chromium'] // BROWSER=webkit runs Safari's engine
const base = process.argv[2] || 'http://127.0.0.1:4173/'
const shots = process.argv[3]
const failures = []
const check = (ok, msg) => { if (!ok) failures.push(msg) }

;(async () => {
  const px = process.env.HTTPS_PROXY || process.env.https_proxy
  const remote = /^https:/.test(base)
  const browser = await engine.launch(remote && px ? { proxy: { server: px }, ...(engine === pw.chromium ? { args: ['--ignore-certificate-errors'] } : {}) } : {})
  for (const [name, viewport] of [['phone', { width: 375, height: 812 }], ['desktop', { width: 1280, height: 820 }]]) {
    const page = await browser.newPage({ viewport, ignoreHTTPSErrors: true })
    const errors = []
    page.on('pageerror', e => errors.push(e.message))
    // Weather may be unavailable (no network locally); the app then shows typical values. Any other failed request is a bug.
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()) })
    page.on('response', r => { if (r.status() >= 400 && !/\/api\/weather/.test(r.url())) errors.push(`${r.status()} ${r.url()}`) })
    const at = (q, hash) => `${base}?now=${encodeURIComponent(q)}#/${hash}`
    const snap = async v => shots && page.screenshot({ path: `${shots}/${name}-${v}.png` })

    // Today, 20:40 in Abu Dhabi on 1 Dec: check-in is "Now", the flight is next.
    await page.goto(at('2026-12-01T20:40:00+04:00', 'today'), { waitUntil: 'networkidle' })
    await page.waitForSelector('#v-today .status')
    check(await page.$eval('#v-today', e => e.clientHeight) > viewport.height * 0.6, `${name}: screen area is squashed`)
    check((await page.textContent('#clock')).includes('Tue 1 Dec'), `${name}: header clock`)
    check((await page.textContent('#greet')).includes('Abu Dhabi'), `${name}: greeting shows where you are`)
    check(/Ihram on/.test(await page.textContent('#v-today h1')), `${name}: today headline`)
    const st = await page.$$eval('#v-today .it .st', els => els.map(e => e.textContent))
    check(st.join('|') === 'Done|Now|In 2h 55m', `${name}: live plan states were ${st.join('|')}`)
    const s1 = await page.textContent('#v-today .cd'); await page.waitForTimeout(1200)
    check(s1 !== await page.textContent('#v-today .cd'), `${name}: countdown not ticking`)
    await snap('today')

    // Midnight rollover in Makkah.
    await page.goto(at('2026-12-02T23:59:58+03:00', 'today'), { waitUntil: 'networkidle' })
    await page.waitForTimeout(3500)
    check((await page.textContent('#clock')).includes('Thu 3 Dec'), `${name}: clock did not roll over`)
    check(/Ziyarat/.test(await page.textContent('#v-today')), `${name}: today plan did not roll over`)

    // Umrah: Next without marking done, then mark and undo.
    await page.click('.tabs a[href="#/umrah"]')
    await page.click('text=Next')
    check(/Step 2 of 6/.test(await page.textContent('.stepcard')), `${name}: Next did not move on`)
    await page.click('text=Mark as done'); check(/Done/.test(await page.textContent('.stepcard .n')), `${name}: mark done`)
    await page.click('text=Undo done'); await snap('umrah')

    // Count: caps at 7.
    await page.click('.tabs a[href="#/count"]')
    // Du'a source switch: book du'as by default, Sunnah-only on request (and remembered).
    await page.waitForSelector('.dsrc')
    check(await page.locator('.bdua').count() > 0, `${name}: book du'as not shown`)
    await page.click('.dsrc >> text=Sunnah only')
    check(await page.locator('.bdua').count() === 0 && (await page.textContent('.rdua')).includes('Rabbanā'), `${name}: Sunnah-only du'as`)
    await page.reload(); await page.waitForSelector('.dsrc button.on')
    check((await page.textContent('.dsrc button.on')).includes('Sunnah'), `${name}: du'a choice not remembered`)
    await page.click('.dsrc >> text=Book’s du‘as')
    // Madinah side: the book's Salam du'as (Arabic image + transliteration), or the Sunnah ones with their sources.
    await page.click('.ctr .seg >> text=Madinah')
    await page.waitForSelector('.rdua .bdua img')
    check((await page.textContent('.rdua')).includes('As-salāmu ‘alayka ayyuha n-Nabiyyu'), `${name}: book Salam to the Prophet`)
    check(await page.locator('.rdua .bdua').count() === 9, `${name}: Madinah book du'as (${await page.locator('.rdua .bdua').count()})`)
    check(!(await page.isVisible('.tap')), `${name}: counter still shown in Madinah`)
    await snap('madinah-book')
    await page.click('.dsrc >> text=Sunnah only')
    check(await page.locator('.rdua .bdua').count() === 0 && (await page.textContent('.rdua')).includes('As-salāmu ‘alayka yā Rasūlallāh'), `${name}: Madinah Sunnah du'as`)
    await snap('madinah-sunnah')
    await page.click('.dsrc >> text=Book’s du‘as')
    await page.click('.ctr .seg >> text=Makkah'); await page.waitForSelector('.tap')
    for (let i = 0; i < 8; i++) await page.click('.tap')
    check((await page.textContent('.tap b')) === '7', `${name}: counter did not stop at 7`)
    await snap('count')

    // Plan: add and delete an item on Friday.
    await page.click('.tabs a[href="#/plan"]')
    await page.click('.days button:nth-child(4)')
    const n0 = await page.locator('#v-plan .it').count()
    await page.fill('input[placeholder="Add to this day"]', 'Smoke test item'); await page.click('#v-plan form button')
    check(await page.locator('#v-plan .it').count() === n0 + 1, `${name}: add plan item`)
    await page.reload({ waitUntil: 'networkidle' }) // the reported bug: after a reload the item must still be on screen
    check(/Smoke test item/.test(await page.textContent('#v-plan')), `${name}: added item not on screen after reload`)
    await page.click('.days button:nth-child(5)'); await page.click('.days button:nth-child(4)')
    check(/Smoke test item/.test(await page.textContent('#v-plan')), `${name}: item lost after switching days`)
    await page.click('.days button:nth-child(5)')
    check(!/Smoke test item/.test(await page.textContent('#v-plan')), `${name}: item leaked into another day`)
    await page.click('.days button:nth-child(4)')
    await page.click('#v-plan .del >> nth=-1')
    check(await page.locator('#v-plan .it').count() === n0, `${name}: delete plan item`)
    await snap('plan')

    // Pack: tick survives reload.
    await page.click('.tabs a[href="#/pack"]')
    await page.check('#pk0'); await page.reload(); await page.waitForSelector('#pk0')
    check(await page.isChecked('#pk0'), `${name}: pack tick lost on reload`)
    await snap('pack')

    check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name}: page scrolls sideways`)
    check(errors.length === 0, `${name}: console errors: ${errors.join(' / ')}`)
    await page.close()
  }
  await browser.close()
  if (failures.length) { console.error('FAIL\n- ' + failures.join('\n- ')); process.exit(1) }
  console.log('PASS: all browser checks')
})()

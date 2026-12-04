// iPhone check: node web/e2e/mobile.cjs <base-url> [shots-dir]
// Every tab on three iPhone sizes: no sideways scroll, no squashed screen, text fields >= 16px (no iOS zoom),
// tap targets >= 36px, tab bar visible, and the home-screen icon + manifest are served.
const pw = require('playwright')
const engine = pw[process.env.BROWSER || 'chromium'] // BROWSER=webkit runs Safari's engine
const { devices } = pw
const base = (process.argv[2] || 'http://127.0.0.1:4173/').replace(/\/$/, '')
const shots = process.argv[3]
const failures = []
const check = (ok, msg) => { if (!ok) failures.push(msg) }

;(async () => {
  const px = process.env.HTTPS_PROXY || process.env.https_proxy
  const remote = /^https:/.test(base)
  const browser = await engine.launch(remote && px ? { proxy: { server: px }, ...(engine === pw.chromium ? { args: ['--ignore-certificate-errors'] } : {}) } : {})
  for (const name of ['iPhone SE', 'iPhone 14', 'iPhone 14 Pro Max', 'iPhone 15 Pro', 'iPhone 16']) {
    const { defaultBrowserType, ...dev } = devices[name]
    const ctx = await browser.newContext({ ...dev, ignoreHTTPSErrors: true })
    const page = await ctx.newPage(); const errors = []
    page.on('pageerror', e => errors.push(e.message))
    for (const tab of ['today', 'umrah', 'count', 'plan', 'pack', 'read', 'map']) {
      await page.goto(`${base}/#/${tab}`, { waitUntil: 'networkidle' })
      await page.waitForSelector(`#v-${tab}`)
      const r = await page.evaluate(tab => {
        const vw = innerWidth, view = document.querySelector('#v-' + tab)
        const small = [...document.querySelectorAll('input:not([type=checkbox])')].filter(i => parseFloat(getComputedStyle(i).fontSize) < 16).map(i => i.placeholder)
        const tiny = [...document.querySelectorAll('.app button, .app a, .tabs a')].filter(e => { const b = e.getBoundingClientRect(); return b.width && b.height && (b.height < 36 || b.width < 36) && !e.closest('.dua') && !e.matches('.steps button') }).map(e => (e.getAttribute('aria-label') || e.textContent).trim().slice(0, 24))
        const tabs = document.querySelector('.tabs').getBoundingClientRect()
        return { overflow: document.documentElement.scrollWidth > vw, viewH: view.clientHeight, innerH: innerHeight, small, tiny, tabsOn: tabs.bottom <= innerHeight && tabs.top > innerHeight / 2 }
      }, tab)
      check(!r.overflow, `${name} ${tab}: scrolls sideways`)
      check(r.viewH > r.innerH * 0.6, `${name} ${tab}: screen area squashed (${r.viewH}px)`)
      check(!r.small.length, `${name} ${tab}: text fields under 16px zoom on iOS: ${r.small}`)
      check(!r.tiny.length, `${name} ${tab}: tap targets under 36px: ${r.tiny}`)
      check(r.tabsOn, `${name} ${tab}: tab bar not at the bottom`)
      // Home-screen launch: simulate the notch (47px) and home bar (34px) that iOS reports in full-screen mode.
      const hs = await page.evaluate(() => {
        const st = document.createElement('style'); st.textContent = ':root{--sat:47px!important;--sab:34px!important}'; document.head.append(st)
        const names = document.querySelector('.me b'), tabs = document.querySelector('.tabs'), hdr = document.querySelector('header')
        const t = tabs.getBoundingClientRect(), out = {
          namesCut: names.scrollWidth > names.clientWidth + 1, namesText: names.textContent,
          tabsGap: Math.round(innerHeight - t.bottom), tabsPad: parseFloat(getComputedStyle(tabs).paddingBottom),
          headerTop: Math.round(hdr.getBoundingClientRect().top), clockCut: (() => { const c = document.querySelector('.clock'); return c.getBoundingClientRect().right > innerWidth })(),
        }
        st.remove(); return out
      })
      check(!hs.namesCut, `${name} ${tab}: names cut off ("${hs.namesText}")`)
      check(hs.tabsGap === 0, `${name} ${tab}: tab bar floats ${hs.tabsGap}px above the bottom edge`)
      check(hs.tabsPad >= 34, `${name} ${tab}: home bar area not inside the tab bar (${hs.tabsPad}px)`)
      check(hs.headerTop >= 47, `${name} ${tab}: header under the notch (${hs.headerTop}px)`)
      check(!hs.clockCut, `${name} ${tab}: clock runs off screen`)
      // The iOS quirk: home-screen apps where bottom:0 sits above the home-indicator strip. Nothing but the bar may show below it.
      const quirk = await page.evaluate(() => {
        const st = document.createElement('style'); st.textContent = ':root{--sab:34px!important}.tabs{bottom:34px!important}'; document.head.append(st)
        const hits = [2, 17, 32].map(dy => document.elementFromPoint(innerWidth / 2, innerHeight - dy)?.closest('.tabs') != null)
        st.remove(); return hits
      })
      check(quirk.every(Boolean), `${name} ${tab}: page shows below the tab bar when iOS lifts it (${quirk})`)
      // The other iOS quirk (iPhone 15 Pro, iOS 18 home screen): 100% height is the window minus the status bar. The app must still fill it.
      const short = await page.evaluate(() => {
        const st = document.createElement('style'); st.textContent = 'html,body{height:calc(100% - 59px)!important}'; document.head.append(st)
        const gap = Math.round(innerHeight - document.querySelector('.app').getBoundingClientRect().bottom)
        st.remove(); return gap
      })
      check(short === 0, `${name} ${tab}: app ends ${short}px above the window when iOS shortens the page`)
      if (shots && name === 'iPhone SE') await page.screenshot({ path: `${shots}/se-${tab}.png` })
    }
    check(!errors.length, `${name}: page errors ${errors}`)
    await ctx.close()
  }
  const page = await browser.newPage({ ignoreHTTPSErrors: true })
  await page.goto(base + '/', { waitUntil: 'networkidle' })
  const head = await page.evaluate(() => ({
    touch: document.querySelector('link[rel=apple-touch-icon]')?.href, manifest: document.querySelector('link[rel=manifest]')?.href,
    capable: document.querySelector('meta[name=apple-mobile-web-app-capable]')?.content, fit: document.querySelector('meta[name=viewport]')?.content.includes('viewport-fit=cover'),
  }))
  check(head.capable === 'yes' && head.fit, 'home-screen meta tags missing')
  for (const u of [head.touch, head.manifest, base + '/favicon.svg', base + '/icon-512.png']) {
    const r = u && await page.request.get(u); check(r && r.ok(), `not served: ${u}`)
  }
  const m = await (await page.request.get(head.manifest)).json()
  check(m.display === 'standalone' && m.icons.length >= 3, 'manifest incomplete')
  await browser.close()
  if (failures.length) { console.error('FAIL\n- ' + failures.join('\n- ')); process.exit(1) }
  console.log('PASS: iPhone SE, 14, 14 Pro Max, 15 Pro and 16, all tabs; icon and manifest served')
})()

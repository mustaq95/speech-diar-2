// Some iOS versions end a home-screen app's window short of the screen bottom (by the home-bar height on some
// phones, by the status-bar height on others: about 59 pt on an iPhone 15 Pro). Everything below is still drawn,
// so fixed bars are moved down by the measured gap to sit on the real bottom edge.
export function bottomGap(o: { standalone: boolean; screenH: number; windowBottom: number; innerW: number; innerH: number }) {
  if (!o.standalone || o.innerW > o.innerH) return 0 // only home-screen apps, held upright
  const gap = Math.round(o.screenH - o.windowBottom)
  return gap > 1 && gap < 140 ? gap : 0 // ignore rounding noise and anything implausible
}

export function watchIosBar() {
  const probe = document.createElement('div') // a zero-height bar pinned to bottom:0 shows where iOS thinks the window ends
  probe.style.cssText = 'position:fixed;left:0;bottom:0;width:1px;height:0;visibility:hidden;pointer-events:none'
  document.body.append(probe)
  const check = () => {
    const gap = bottomGap({
      standalone: (navigator as Navigator & { standalone?: boolean }).standalone === true || matchMedia('(display-mode: standalone)').matches,
      screenH: screen.height, windowBottom: probe.getBoundingClientRect().bottom, innerW: innerWidth, innerH: innerHeight,
    })
    document.documentElement.style.setProperty('--lift', gap + 'px')
    document.documentElement.classList.toggle('ios-lifted', gap > 0)
  }
  check(); addEventListener('resize', check); addEventListener('orientationchange', () => setTimeout(check, 300))
}

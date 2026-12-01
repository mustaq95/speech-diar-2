// Some iOS versions stop a home-screen app's window above the home-indicator strip instead of at the screen edge.
// Then the tab bar must not add the home-indicator padding again, or its icons float with an empty band below them.
export function isLifted(o: { standalone: boolean; screenH: number; innerH: number; innerW: number; homeBar: number }) {
  if (!o.standalone || o.innerW > o.innerH || o.homeBar <= 0) return false // only home-screen apps, upright, on phones with a home bar
  return Math.abs(o.screenH - o.innerH - o.homeBar) <= 4 // the window stops exactly one home bar short of the screen bottom
}

export function watchIosBar() {
  const probe = document.createElement('div')
  probe.style.cssText = 'position:fixed;visibility:hidden;padding-bottom:var(--sab)'
  document.body.append(probe)
  const check = () => document.documentElement.classList.toggle('ios-lifted', isLifted({
    standalone: (navigator as Navigator & { standalone?: boolean }).standalone === true || matchMedia('(display-mode: standalone)').matches,
    screenH: screen.height, innerH: innerHeight, innerW: innerWidth, homeBar: parseFloat(getComputedStyle(probe).paddingBottom) || 0,
  }))
  check(); addEventListener('resize', check); addEventListener('orientationchange', check)
}

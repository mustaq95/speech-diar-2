// Apple's spring in its two design terms (WWDC "Designing Fluid Interfaces"): damping ratio (1 = settles with no
// overshoot, below 1 bounces) and response (seconds; lower is snappier). It has no fixed duration, so this returns a CSS
// linear() easing sampled from the real motion and how long it takes to settle. `velocity` starts it already moving,
// in distances-to-go per second (finger speed ÷ distance), so a drag hands its speed to the animation without a seam.
export function spring(damping = 1, response = 0.35, velocity = 0) {
  const w0 = (2 * Math.PI) / response, z = damping
  const wd = w0 * Math.sqrt(Math.max(0, 1 - z * z))
  const left = (t: number) => z >= 1 // fraction of the distance still to go
    ? Math.exp(-w0 * t) * (1 + (w0 - velocity) * t)
    : Math.exp(-z * w0 * t) * (Math.cos(wd * t) + ((z * w0 - velocity) / wd) * Math.sin(wd * t))
  let end = 0
  for (let t = 0; t <= 3; t += 1 / 240) if (Math.abs(left(t)) > 0.001) end = t + 1 / 240
  const n = 48, pts = Array.from({ length: n + 1 }, (_, i) => i === n ? 1 : +(1 - left((end * i) / n)).toFixed(4))
  return { easing: `linear(${pts.join(', ')})`, ms: Math.round(end * 1000) }
}

/** Where a flick would come to rest, as Apple projects scroll momentum (velocity in px/ms). */
export const project = (velocity: number, deceleration = 0.99) => (velocity * deceleration) / (1 - deceleration)

/** Every transition in the app runs on springs where the browser can draw linear() easings. */
export function installSprings() {
  if (!CSS.supports('transition-timing-function', 'linear(0, 1)')) return // older Safari keeps the smooth-out curve
  const r = document.documentElement.style
  const set = (ease: string, dur: string, s: ReturnType<typeof spring>) => { r.setProperty(ease, s.easing); r.setProperty(dur, s.ms + 'ms') }
  set('--spring', '--spring-dur', spring(1, 0.35))
  set('--tabs-ease', '--tabs-dur', spring(1, 0.35)) // move / reposition: no bounce
  set('--panel-ease', '--panel-open-dur', spring(1, 0.4))
  set('--page-slide-ease', '--page-slide-dur', spring(1, 0.35))
}

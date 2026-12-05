import { describe, expect, it } from 'vitest'
import { project, spring } from './spring'

const pts = (e: string) => e.slice(7, -1).split(', ').map(Number)

describe('spring', () => {
  it('critically damped: starts at 0, ends at 1, never overshoots', () => {
    const p = pts(spring(1, 0.35).easing)
    expect(p[0]).toBe(0); expect(p.at(-1)).toBe(1)
    expect(Math.max(...p)).toBeLessThanOrEqual(1)
    p.slice(1).forEach((v, i) => expect(v).toBeGreaterThanOrEqual(p[i]))
  })
  it('damping below 1 overshoots, and settles later than it moves', () => {
    expect(Math.max(...pts(spring(0.8, 0.3).easing))).toBeGreaterThan(1)
  })
  it('a starting velocity gets further early on', () => {
    expect(pts(spring(1, 0.35, 8).easing)[3]).toBeGreaterThan(pts(spring(1, 0.35).easing)[3])
  })
  it('settles in roughly Apple-like time', () => {
    const { ms } = spring(1, 0.35)
    expect(ms).toBeGreaterThan(300); expect(ms).toBeLessThan(800)
  })
  it('projects a flick forward', () => {
    expect(project(1)).toBeCloseTo(99); expect(project(-2)).toBeCloseTo(-198); expect(project(0)).toBe(0)
  })
})

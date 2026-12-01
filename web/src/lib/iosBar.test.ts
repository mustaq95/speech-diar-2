import { describe, expect, it } from 'vitest'
import { isLifted } from './iosBar'

const base = { standalone: true, screenH: 852, innerH: 852, innerW: 393, homeBar: 34 } // iPhone 15 Pro / 16
describe('iOS home-screen bar', () => {
  it('normal home-screen app: window reaches the bottom', () => expect(isLifted(base)).toBe(false))
  it('lifted: window stops one home bar short', () => expect(isLifted({ ...base, innerH: 818 })).toBe(true))
  it('not a home-screen app (Safari tab)', () => expect(isLifted({ ...base, standalone: false, innerH: 818 })).toBe(false))
  it('landscape and phones without a home bar', () => {
    expect(isLifted({ ...base, innerW: 852, innerH: 359 })).toBe(false)
    expect(isLifted({ ...base, homeBar: 0, innerH: 818 })).toBe(false)
  })
})

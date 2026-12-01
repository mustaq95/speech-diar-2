import { describe, expect, it } from 'vitest'
import { bottomGap } from './iosBar'

const base = { standalone: true, screenH: 852, windowBottom: 852, innerW: 393, innerH: 852 } // iPhone 15 Pro / 16
describe('iOS home-screen window gap', () => {
  it('window reaches the bottom: no gap', () => expect(bottomGap(base)).toBe(0))
  it('window stops a status bar short (the iPhone 15 Pro report)', () => expect(bottomGap({ ...base, windowBottom: 793, innerH: 793 })).toBe(59))
  it('window stops a home bar short', () => expect(bottomGap({ ...base, windowBottom: 818, innerH: 818 })).toBe(34))
  it('ignored in Safari tabs, landscape and implausible values', () => {
    expect(bottomGap({ ...base, standalone: false, windowBottom: 793 })).toBe(0)
    expect(bottomGap({ ...base, innerW: 852, innerH: 393, windowBottom: 393 })).toBe(0)
    expect(bottomGap({ ...base, windowBottom: 500 })).toBe(0)
  })
})

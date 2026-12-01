import { describe, expect, it } from 'vitest'
import { DAYS } from '../data/trip'
import { dayLabel, liveStates, nextMilestone, place, todayId } from './time'

const at = (iso: string) => new Date(iso)
const states = (id: string, iso: string) => liveStates(id, DAYS.find(d => d.id === id)!.items, at(iso)).map(s => s.label || s.state || '-')

describe('time logic', () => {
  it('knows where the travellers are', () => {
    expect(place(at('2026-12-01T15:00:00+04:00'))[0]).toBe('Abu Dhabi')
    expect(place(at('2026-12-02T00:30:00+04:00'))[0]).toBe('In the air')
    expect(place(at('2026-12-03T10:00:00+03:00'))[0]).toBe('Makkah')
    expect(place(at('2026-12-06T10:00:00+03:00'))[0]).toBe('Madinah')
    expect(place(at('2026-12-07T18:00:00+04:00'))[0]).toBe('Abu Dhabi')
  })
  it('rolls the day over at midnight and clamps to the trip', () => {
    expect(todayId(at('2026-12-02T23:59:00+03:00'))).toBe('2026-12-02')
    expect(todayId(at('2026-12-03T00:01:00+03:00'))).toBe('2026-12-03')
    expect(todayId(at('2026-11-20T12:00:00+04:00'))).toBe('2026-12-01')
    expect(todayId(at('2026-12-20T12:00:00+04:00'))).toBe('2026-12-07')
  })
  it('marks plan items done / now / next', () => {
    expect(states('2026-12-01', '2026-12-01T20:40:00+04:00')).toEqual(['Done', 'Now', 'In 2h 55m'])
    expect(states('2026-12-05', '2026-12-05T11:00:00+03:00')).toEqual(['Done', 'Done', 'In 4h 13m', '-'])
    expect(states('2026-12-04', '2026-12-05T11:00:00+03:00')).toEqual(['past', 'past', 'past'])
  })
  it('formats days the same in every browser', () => {
    expect(dayLabel('2026-12-01T20:40:00+04:00', 'Asia/Dubai')).toBe('Tue 1 Dec')
  })
  it('fills the milestone headline', () => {
    expect(nextMilestone(at('2026-12-01T12:00:00+04:00'))!.text).toBe('Tonight you fly to Jeddah')
    expect(nextMilestone(at('2026-11-30T12:00:00+04:00'))!.text).toBe('Tomorrow night you fly to Jeddah')
    expect(nextMilestone(at('2026-12-08T12:00:00+04:00'))).toBeNull()
  })
})

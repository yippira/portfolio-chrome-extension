import { describe, expect, it } from 'vitest'
import { computeGrowthSeries, flowsSince, rangeReturn } from '../src/lib/returns'
import type { NavPoint } from '../src/lib/models'

describe('computeGrowthSeries', () => {
  it('equals raw NAV growth when there are no flows', () => {
    const nav: NavPoint[] = [
      { date: '2026-01-01', value: 100 },
      { date: '2026-01-02', value: 110 },
      { date: '2026-01-03', value: 121 },
    ]
    const g = computeGrowthSeries(nav, [])
    expect(g.at(-1)!.value).toBeCloseTo(1.21, 6)
    expect(rangeReturn(g)).toBeCloseTo(0.21, 6)
  })

  it('excludes a mid-series deposit from the return', () => {
    // Day 2: NAV jumps 100 -> 205 but 100 of that was a deposit; real move +5%.
    const nav: NavPoint[] = [
      { date: '2026-01-01', value: 100 },
      { date: '2026-01-02', value: 205 },
      { date: '2026-01-03', value: 205 },
    ]
    const g = computeGrowthSeries(nav, [{ date: '2026-01-02', amount: 100 }])
    // (205 - 100) / 100 - 1 = 0.05
    expect(rangeReturn(g)).toBeCloseTo(0.05, 6)
  })

  it('handles a withdrawal', () => {
    const nav: NavPoint[] = [
      { date: '2026-01-01', value: 200 },
      { date: '2026-01-02', value: 110 }, // withdrew 100, market +10
    ]
    const g = computeGrowthSeries(nav, [{ date: '2026-01-02', amount: -100 }])
    // (110 - (-100)) / 200 - 1 = 0.05
    expect(rangeReturn(g)).toBeCloseTo(0.05, 6)
  })
})

describe('flowsSince', () => {
  it('sums flows on/after a date', () => {
    const flows = [
      { date: '2026-01-01', amount: 100 },
      { date: '2026-02-01', amount: 50 },
      { date: '2026-03-01', amount: -20 },
    ]
    expect(flowsSince(flows, '2026-02-01')).toBe(30)
    expect(flowsSince(flows)).toBe(130)
  })
})

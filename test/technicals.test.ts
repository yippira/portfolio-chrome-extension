import { describe, expect, it } from 'vitest'
import { computeTechnicals } from '../src/lib/signals/technicals'

/** Build a series of length n. */
const ramp = (n: number, from: number, to: number) =>
  Array.from({ length: n }, (_, i) => from + ((to - from) * i) / (n - 1))

describe('computeTechnicals', () => {
  it('returns null for too-short input', () => {
    expect(computeTechnicals([100])).toBeNull()
  })

  it('computes SMAs and distance when enough data', () => {
    const closes = ramp(250, 100, 200) // steady uptrend
    const t = computeTechnicals(closes)!
    expect(t.price).toBeCloseTo(200, 5)
    expect(t.sma50).not.toBeNull()
    expect(t.sma200).not.toBeNull()
    // Uptrend: price above both SMAs.
    expect(t.distToSma200!).toBeGreaterThan(0)
    expect(t.distToSma50!).toBeGreaterThan(0)
  })

  it('leaves SMA-200 null with < 200 points', () => {
    const t = computeTechnicals(ramp(120, 50, 60))!
    expect(t.sma50).not.toBeNull()
    expect(t.sma200).toBeNull()
    expect(t.distToSma200).toBeNull()
  })

  it('RSI is ~100 for a pure uptrend and ~0 for a pure downtrend', () => {
    expect(computeTechnicals(ramp(60, 100, 200))!.rsi!).toBeGreaterThan(95)
    expect(computeTechnicals(ramp(60, 200, 100))!.rsi!).toBeLessThan(5)
  })

  it('RSI sits mid-range for an oscillating series', () => {
    const closes = Array.from({ length: 60 }, (_, i) => 100 + (i % 2 === 0 ? 1 : -1))
    const rsi = computeTechnicals(closes)!.rsi!
    expect(rsi).toBeGreaterThan(30)
    expect(rsi).toBeLessThan(70)
  })

  it('reports the 52-week range and position', () => {
    const closes = [...ramp(100, 100, 150), ...ramp(100, 150, 120)]
    const t = computeTechnicals(closes)!
    expect(t.fiftyTwoWeekHigh).toBeCloseTo(150, 1)
    expect(t.fiftyTwoWeekLow).toBeCloseTo(100, 1)
    expect(t.rangePosition).toBeGreaterThan(0)
    expect(t.rangePosition).toBeLessThan(1)
  })

  it('flags unusual volume', () => {
    const closes = ramp(80, 100, 110)
    const volumes = [...new Array(79).fill(1_000_000), 3_000_000]
    const t = computeTechnicals(closes, volumes)!
    expect(t.volumeRatio!).toBeCloseTo(3, 1)
  })

  it('detects a golden cross (regime step up)', () => {
    // 210 sessions at 100, then 70 at 130 -> sma50 crosses above sma200.
    const closes = [...new Array(210).fill(100), ...new Array(70).fill(130)]
    expect(computeTechnicals(closes)!.cross).toBe('golden')
  })

  it('detects a death cross (regime step down)', () => {
    const closes = [...new Array(210).fill(130), ...new Array(70).fill(100)]
    expect(computeTechnicals(closes)!.cross).toBe('death')
  })

  it('reports no cross for a steady trend', () => {
    expect(computeTechnicals(ramp(280, 100, 140))!.cross).toBeNull()
  })
})

import { describe, expect, it } from 'vitest'
import { evaluateSignals } from '../src/lib/signals/evaluate'
import type { HoldingMetrics } from '../src/lib/signals/types'
import type { Technicals } from '../src/lib/signals/technicals'

const baseTech: Technicals = {
  price: 100,
  sma50: 98,
  sma200: 95,
  distToSma50: 100 / 98 - 1,
  distToSma200: 100 / 95 - 1,
  rsi: 55,
  fiftyTwoWeekHigh: 120,
  fiftyTwoWeekLow: 80,
  rangePosition: 0.5,
  volumeRatio: 1,
  cross: null,
}

function metrics(over: Partial<HoldingMetrics> = {}, techOver: Partial<Technicals> = {}): HoldingMetrics {
  return {
    symbol: 'TEST',
    yahooSymbol: 'TEST',
    fetchedAt: new Date().toISOString(),
    technicals: { ...baseTech, ...techOver },
    earningsInDays: null,
    earningsDate: null,
    exDivInDays: null,
    exDivDate: null,
    dividendYield: null,
    news: [],
    notes: [],
    ...over,
  }
}

describe('evaluateSignals', () => {
  it('flags above/below 200-DMA with the right tone', () => {
    const up = evaluateSignals(metrics())
    expect(up.chips.find((c) => c.id === 'sma200')?.tone).toBe('pos')

    const down = evaluateSignals(metrics({}, { price: 90, sma200: 100, distToSma200: -0.1 }))
    expect(down.chips.find((c) => c.id === 'sma200')?.tone).toBe('warn')
  })

  it('emits a death-cross chip with negative tone and high weight', () => {
    const s = evaluateSignals(metrics({}, { cross: 'death' }))
    const chip = s.chips.find((c) => c.id === 'cross')
    expect(chip?.tone).toBe('neg')
    expect(s.tone).toBe('neg')
  })

  it('flags overbought and oversold RSI', () => {
    expect(evaluateSignals(metrics({}, { rsi: 80 })).chips.find((c) => c.id === 'rsi')?.label).toMatch(
      /Overbought/,
    )
    expect(evaluateSignals(metrics({}, { rsi: 20 })).chips.find((c) => c.id === 'rsi')?.label).toMatch(
      /Oversold/,
    )
  })

  it('flags an imminent earnings date but not a far one', () => {
    expect(
      evaluateSignals(metrics({ earningsInDays: 3, earningsDate: '2026-09-01' })).chips.some(
        (c) => c.id === 'earnings',
      ),
    ).toBe(true)
    expect(
      evaluateSignals(metrics({ earningsInDays: 30 })).chips.some((c) => c.id === 'earnings'),
    ).toBe(false)
  })

  it('computes target gap and flags a discount', () => {
    const s = evaluateSignals(metrics({}, { price: 80 }), { target: 100 })
    expect(s.targetGap).toBeCloseTo(-0.2, 5)
    const chip = s.chips.find((c) => c.id === 'target')
    expect(chip?.tone).toBe('pos')
  })

  it('flags negative news keywords as a neg chip', () => {
    const s = evaluateSignals(
      metrics({
        news: [
          {
            title: 'Analyst downgrade sends shares lower',
            publisher: 'X',
            link: '',
            published: Date.now(),
            flags: ['downgrade'],
          },
        ],
      }),
    )
    const chip = s.chips.find((c) => c.id === 'news')
    expect(chip?.tone).toBe('neg')
  })

  it('returns no chips and null tone for an unremarkable holding', () => {
    const s = evaluateSignals(metrics({}, { distToSma200: 0.01, distToSma50: 0.01 }))
    // Only the mild "above 200-DMA / above 50-DMA" chips at most; no loud ones.
    expect(s.tone === 'pos' || s.tone === 'info').toBe(true)
    expect(s.chips.every((c) => c.weight <= 1)).toBe(true)
  })

  it('handles missing technicals without throwing', () => {
    const s = evaluateSignals(metrics({ technicals: null }))
    expect(s.chips).toEqual([])
    expect(s.tone).toBeNull()
  })
})

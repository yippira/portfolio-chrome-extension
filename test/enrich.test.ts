import { describe, expect, it } from 'vitest'
import { enrichWithLiveQuotes, type EnrichDeps } from '../src/lib/quotes/enrich'
import type { PortfolioData, Position } from '../src/lib/models'
import type { Quote } from '../src/lib/quotes/types'

function pos(over: Partial<Position>): Position {
  return {
    symbol: 'AAPL',
    description: 'Apple',
    assetClass: 'STK',
    nativeCurrency: 'USD',
    fxRateToBase: 1.3,
    multiplier: 1,
    listingExchange: 'NASDAQ',
    quantity: 100,
    markPrice: 200,
    avgCost: 150,
    marketValue: 100 * 200 * 1.3,
    costBasis: 100 * 150 * 1.3,
    unrealizedPnl: 100 * 50 * 1.3,
    unrealizedPnlPct: 50 / 150,
    portfolioWeight: 1,
    priceSource: 'statement',
    priceAsOf: '2026-08-26T00:00:00.000Z',
    ...over,
  }
}

const baseData: PortfolioData = {
  account: {
    asOf: '2026-08-26',
    accountId: 'U1',
    currency: 'SGD',
    currencyKnown: true,
    derived: false,
    netLiquidation: 100 * 200 * 1.3 + 1000,
    cash: 1000,
    securitiesValue: 100 * 200 * 1.3,
    unrealizedPnl: 100 * 50 * 1.3,
    dayChange: 0,
    dayChangePct: 0,
  },
  positions: [pos({})],
  navHistory: [],
  flows: [],
  pricing: { mode: 'statement', asOf: '2026-08-26T00:00:00.000Z', livePriced: 0, total: 1, notes: [] },
}

const deps = (quote: Quote | null, rate = 1.31): EnrichDeps => ({
  async getQuotes() {
    const quotes = new Map<string, Quote>()
    if (quote) quotes.set('AAPL', quote)
    return { quotes, missing: quote ? [] : ['AAPL'], notes: [] }
  },
  async getFxRates(from) {
    return new Map(from.map((c) => [c.toUpperCase(), c.toUpperCase() === 'SGD' ? 1 : rate]))
  },
})

describe('enrichWithLiveQuotes', () => {
  it('re-marks positions from live quotes and recomputes the overview', async () => {
    const q: Quote = {
      symbol: 'AAPL',
      price: 220,
      currency: 'USD',
      previousClose: 210,
      asOf: '2026-08-28T15:00:00.000Z',
      source: 'yahoo',
    }
    const out = await enrichWithLiveQuotes(baseData, undefined, deps(q))
    const p = out.positions[0]

    // Uses the statement's fxRateToBase (1.3), not a freshly fetched rate.
    expect(p.priceSource).toBe('live')
    expect(p.markPrice).toBe(220)
    expect(p.marketValue).toBeCloseTo(100 * 220 * 1.3, 2)
    expect(p.unrealizedPnl).toBeCloseTo(100 * 220 * 1.3 - baseData.positions[0].costBasis, 2)
    expect(p.dayChange).toBeCloseTo(100 * (220 - 210) * 1.3, 2)

    expect(out.account.securitiesValue).toBeCloseTo(100 * 220 * 1.3, 2)
    expect(out.account.netLiquidation).toBeCloseTo(100 * 220 * 1.3 + 1000, 2)
    expect(out.account.dayChange).toBeCloseTo(100 * 10 * 1.3, 2)
    expect(out.pricing?.mode).toBe('live')
    expect(out.pricing?.livePriced).toBe(1)
  })

  it('keeps statement values when no quote is available', async () => {
    const out = await enrichWithLiveQuotes(baseData, undefined, deps(null))
    expect(out.positions[0].priceSource).toBe('statement')
    expect(out.account.netLiquidation).toBe(baseData.account.netLiquidation)
    expect(out.pricing?.mode).toBe('statement')
  })

  it('normalises GBp (pence) quotes to GBP', async () => {
    const data: PortfolioData = {
      ...baseData,
      positions: [pos({ symbol: 'VUAA', nativeCurrency: 'GBP', listingExchange: 'LSE', avgCost: 60, costBasis: 100 * 60 * 1.7, marketValue: 100 * 80 * 1.7, unrealizedPnl: 0, fxRateToBase: 1.7 })],
    }
    const q: Quote = { symbol: 'VUAA.L', price: 8000, currency: 'GBp', asOf: '2026-08-28T15:00:00.000Z', source: 'yahoo' }
    const depsGbp: EnrichDeps = {
      async getQuotes() {
        return { quotes: new Map([['VUAA.L', q]]), missing: [], notes: [] }
      },
      async getFxRates(from) {
        return new Map(from.map((c) => [c.toUpperCase(), c.toUpperCase() === 'GBP' ? 1.7 : 1]))
      },
    }
    const out = await enrichWithLiveQuotes(data, undefined, depsGbp)
    // 8000 pence -> 80 GBP -> * 100 shares * 1.7 = 13600
    expect(out.positions[0].marketValue).toBeCloseTo(13600, 2)
  })
})

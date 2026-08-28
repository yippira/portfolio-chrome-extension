import { describe, expect, it } from 'vitest'
import { fxSymbol, toYahooSymbol } from '../src/lib/quotes/symbolMap'

describe('toYahooSymbol', () => {
  it('passes US tickers through', () => {
    expect(toYahooSymbol('AAPL', 'NASDAQ')).toBe('AAPL')
    expect(toYahooSymbol('VOO', 'ARCA')).toBe('VOO')
  })

  it('converts share-class spaces to dashes', () => {
    expect(toYahooSymbol('BRK B', 'NYSE')).toBe('BRK-B')
  })

  it('adds the exchange suffix for non-US listings', () => {
    expect(toYahooSymbol('D05', 'SGX')).toBe('D05.SI')
    expect(toYahooSymbol('VUAA', 'LSE')).toBe('VUAA.L')
  })

  it('zero-pads Hong Kong numeric tickers', () => {
    expect(toYahooSymbol('700', 'SEHK')).toBe('0700.HK')
  })

  it('falls back to the bare ticker for unknown exchanges', () => {
    expect(toYahooSymbol('XYZ', 'WEIRDMKT')).toBe('XYZ')
  })
})

describe('fxSymbol', () => {
  it('builds a Yahoo FX pair', () => {
    expect(fxSymbol('usd', 'sgd')).toBe('USDSGD=X')
  })
})

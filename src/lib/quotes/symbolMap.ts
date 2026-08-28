/**
 * Map an IBKR position to a Yahoo Finance symbol.
 *
 * Yahoo uses `<ticker>.<suffix>` for non-US listings and `-` where IBKR uses a
 * space for share classes (IBKR `BRK B` -> Yahoo `BRK-B`).
 */

const EXCHANGE_SUFFIX: Record<string, string> = {
  SGX: '.SI',
  'SGX-ST': '.SI',
  SEHK: '.HK',
  HKEX: '.HK',
  LSE: '.L',
  LSEETF: '.L',
  BVME: '.MI',
  IBIS: '.DE', // Xetra
  IBIS2: '.DE',
  FWB: '.F',
  SBF: '.PA', // Euronext Paris
  AEB: '.AS', // Euronext Amsterdam
  ENEXT: '.BR',
  TSEJ: '.T', // Tokyo
  ASX: '.AX',
  TSE: '.TO', // Toronto
  VENTURE: '.V',
  BVMF: '.SA', // Brazil
  NSE: '.NS',
  BSE: '.BO',
}

/** US venues need no suffix. */
const US_EXCHANGES = new Set([
  'NYSE',
  'NASDAQ',
  'ARCA',
  'BATS',
  'AMEX',
  'PINK',
  'NYSENAT',
  'IEX',
  'ISLAND',
  'DRCTEDGE',
  'PSE',
  'CBOE',
])

export function toYahooSymbol(symbol: string, listingExchange: string): string {
  const base = symbol.trim().toUpperCase().replace(/\s+/g, '-').replace(/\./g, '-')
  const ex = listingExchange.trim().toUpperCase()

  if (!ex || US_EXCHANGES.has(ex)) return base

  const suffix = EXCHANGE_SUFFIX[ex]
  if (!suffix) return base // best effort — Yahoo may still resolve the bare ticker

  // Hong Kong tickers are numeric and zero-padded to 4 digits on Yahoo.
  if (suffix === '.HK' && /^\d+$/.test(base)) return `${base.padStart(4, '0')}${suffix}`
  return `${base}${suffix}`
}

/** Yahoo FX pair symbol, e.g. ('USD','SGD') -> 'USDSGD=X'. */
export function fxSymbol(from: string, to: string): string {
  return `${from.toUpperCase()}${to.toUpperCase()}=X`
}

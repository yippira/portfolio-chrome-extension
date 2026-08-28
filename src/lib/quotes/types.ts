export interface Quote {
  /** The symbol as queried from the provider. */
  symbol: string
  /** Last / regular-market price in `currency`. */
  price: number
  currency: string
  /** Prior session close, for intraday change. */
  previousClose?: number
  /** ISO timestamp of the price. */
  asOf: string
  source: 'yahoo' | 'stooq'
}

export interface QuoteBatch {
  quotes: Map<string, Quote>
  /** Symbols that could not be priced. */
  missing: string[]
  notes: string[]
}

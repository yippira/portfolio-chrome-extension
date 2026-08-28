/**
 * Normalized, provider-agnostic portfolio models.
 *
 * Every data provider (Flex today, Client Portal later) maps its raw payload
 * into these shapes so the UI and background code never depend on a specific
 * IBKR API.
 */

export type AssetClass = 'STK' | 'ETF' | 'OPT' | 'FUT' | 'BOND' | 'FUND' | 'CASH' | 'CRYPTO' | 'OTHER'

export interface AccountSummary {
  /** Report date of the underlying data, ISO `YYYY-MM-DD`. */
  asOf: string
  accountId: string
  /** Account base/reporting currency, e.g. `SGD`. Every amount below is in it. */
  currency: string
  /** False when `currency` is a guess (statement didn't say and no override set). */
  currencyKnown: boolean
  /** Total net liquidation value (a.k.a. equity with loan value). */
  netLiquidation: number
  /** True when totals were derived from positions because the statement lacked a NAV / Equity Summary section. */
  derived: boolean
  /** Total cash across currencies, expressed in base currency. */
  cash: number
  /** Market value of securities positions, in base currency. */
  securitiesValue: number
  /** Total unrealized P/L across open positions, in base currency. */
  unrealizedPnl: number
  /** Change in net liquidation vs. the prior report date, if derivable. */
  dayChange?: number
  /** `dayChange` as a fraction of the prior net liquidation (0.012 = +1.2%). */
  dayChangePct?: number
}

export type PriceSource = 'statement' | 'live'

export interface Position {
  symbol: string
  description: string
  assetClass: AssetClass
  /** The instrument's own currency, e.g. `USD` for a US stock. */
  nativeCurrency: string
  /** Multiply a native-currency amount by this to get the account base currency. */
  fxRateToBase: number
  /** Contract multiplier (1 for stocks, 100 for typical options). */
  multiplier: number
  /** IBKR listing exchange code, used to map to a quote-provider symbol. */
  listingExchange: string
  /** Signed quantity (negative for short). */
  quantity: number
  /** Latest mark price, in `nativeCurrency`. */
  markPrice: number
  /** Cost basis per unit, in `nativeCurrency`. */
  avgCost: number
  /** Market value converted to the account **base** currency. */
  marketValue: number
  /** Total cost basis converted to the account **base** currency. */
  costBasis: number
  /** Unrealized P/L converted to the account **base** currency. */
  unrealizedPnl: number
  /** Unrealized P/L as a fraction of cost basis (currency-independent). */
  unrealizedPnlPct: number
  /** Fraction of total portfolio market value (0..1). */
  portfolioWeight: number
  /** Where `markPrice` came from. */
  priceSource: PriceSource
  /** ISO timestamp of the mark price. */
  priceAsOf: string
  /** Intraday change of this position's value vs. prior close, base currency (live only). */
  dayChange?: number
  /** Intraday price move vs. prior close, as a fraction (live only). */
  dayChangePct?: number
}

export interface NavPoint {
  /** ISO `YYYY-MM-DD`. */
  date: string
  /** Net asset value in base currency. */
  value: number
}

/** A dated external cash/asset flow: +deposit, −withdrawal, base currency. */
export interface FlowPoint {
  date: string
  amount: number
}

/** Period NAV attribution from the Flex "Change in NAV" section. */
export interface NavChange {
  from: string
  to: string
  startingValue: number
  endingValue: number
  /** Net external cash + asset transfers over the period, base currency. */
  externalFlows: number
  /** IBKR's time-weighted return for the period, as a fraction, if provided. */
  twr?: number
}

export interface PricingInfo {
  /** `live` if at least one position was repriced from a quote feed. */
  mode: PriceSource
  /** Freshest price timestamp across positions, ISO. */
  asOf: string
  /** How many positions carry a live quote. */
  livePriced: number
  total: number
  /** Quote/FX provider notes worth surfacing (missing symbols, etc.). */
  notes: string[]
}

export interface PortfolioData {
  account: AccountSummary
  positions: Position[]
  /** Account-level NAV time series, ascending by date. */
  navHistory: NavPoint[]
  /** Dated external flows within the statement's period (from Cash Transactions). */
  flows: FlowPoint[]
  /** Period NAV attribution (from Change in NAV), if that section is present. */
  navChange?: NavChange
  /** Present once quote blending has run (or been skipped). */
  pricing?: PricingInfo
}

export interface PortfolioSnapshot extends PortfolioData {
  /** When this snapshot was fetched, ISO timestamp. */
  fetchedAt: string
  /** Which provider produced it. */
  providerId: string
}

/** A single stored daily position-level data point (built up locally over time). */
export interface PositionHistoryEntry {
  symbol: string
  quantity: number
  marketValue: number
  unrealizedPnl: number
}

export type PositionHistory = Record<string, PositionHistoryEntry[]>

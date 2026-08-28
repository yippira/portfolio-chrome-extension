/**
 * Overlay live quotes on a statement-derived portfolio.
 *
 * Positions we can price (stocks / ETFs / funds) are re-marked from the quote
 * feed; everything else (options, bonds, cash-like) keeps its statement value.
 * Cost basis, cash and NAV history always come from the Flex statement.
 */

import type { PortfolioData, Position, PricingInfo } from '../models'
import { getFxRates as realGetFxRates, getQuotes as realGetQuotes } from './index'
import type { QuoteBatch } from './types'
import { toYahooSymbol } from './symbolMap'

/** Injectable for tests. */
export interface EnrichDeps {
  getQuotes: (symbols: string[], maxAgeMs?: number) => Promise<QuoteBatch>
  getFxRates: (from: string[], base: string, maxAgeMs?: number) => Promise<Map<string, number>>
}

const QUOTABLE = new Set(['STK', 'ETF', 'FUND', 'CRYPTO'])
/** Fraction of portfolio value that must be live-priced before we trust a live day-change. */
const DAYCHANGE_COVERAGE = 0.9

/** Yahoo reports some venues in minor units (GBp = pence). Normalise to major. */
function normaliseMinorUnit(price: number, currency: string): { price: number; currency: string } {
  const c = currency
  if (c === 'GBp' || c === 'GBX') return { price: price / 100, currency: 'GBP' }
  if (c === 'ZAc') return { price: price / 100, currency: 'ZAR' }
  if (c === 'ILA') return { price: price / 100, currency: 'ILS' }
  return { price, currency: c.toUpperCase() }
}

export async function enrichWithLiveQuotes(
  data: PortfolioData,
  maxAgeMs?: number,
  deps: EnrichDeps = { getQuotes: realGetQuotes, getFxRates: realGetFxRates },
): Promise<PortfolioData> {
  const base = data.account.currency.toUpperCase()

  const targets = data.positions
    .filter((p) => QUOTABLE.has(p.assetClass) && p.quantity !== 0)
    .map((p) => ({ p, ySym: toYahooSymbol(p.symbol, p.listingExchange) }))

  if (targets.length === 0) return data

  const { quotes, notes } = await deps.getQuotes(
    targets.map((t) => t.ySym),
    maxAgeMs,
  )

  /*
   * Conversion strategy: the Flex statement's `fxRateToBase` (native -> base, at
   * statement close) is authoritative and self-consistent with every other
   * statement figure. FX drift over a few hours is negligible for this tool, so
   * we reuse it whenever the quote comes back in the position's own currency.
   * We only fetch a live rate for the odd case where the quote currency differs
   * from the position currency (ADRs, pence-quoted lines after normalisation).
   */
  const needLiveFx = new Set<string>()
  for (const t of targets) {
    const q = quotes.get(t.ySym)
    if (!q) continue
    const qc = normaliseMinorUnit(q.price, q.currency).currency
    if (qc !== t.p.nativeCurrency.toUpperCase()) needLiveFx.add(qc)
  }
  const fx = needLiveFx.size
    ? await deps.getFxRates([...needLiveFx], base, maxAgeMs)
    : new Map<string, number>()

  let freshest = 0
  let livePriced = 0
  const localNotes = [...notes]

  const positions: Position[] = data.positions.map((p) => {
    const target = targets.find((t) => t.p === p)
    const q = target ? quotes.get(target.ySym) : undefined
    if (!q) return { ...p }

    const { price, currency } = normaliseMinorUnit(q.price, q.currency)
    const nativeMatch = currency === p.nativeCurrency.toUpperCase()
    const rate = nativeMatch && p.fxRateToBase > 0 ? p.fxRateToBase : fx.get(currency)
    if (rate == null || rate <= 0) {
      localNotes.push(`No FX ${currency}->${base} for ${p.symbol}; kept statement value`)
      return { ...p }
    }

    const marketValue = p.quantity * price * p.multiplier * rate
    const unrealizedPnl = marketValue - p.costBasis
    const hasPrev = q.previousClose != null && q.previousClose > 0
    const dayChange = hasPrev
      ? p.quantity * (price - q.previousClose!) * p.multiplier * rate
      : undefined
    const dayChangePct = hasPrev ? (price - q.previousClose!) / q.previousClose! : undefined

    freshest = Math.max(freshest, new Date(q.asOf).getTime())
    livePriced++

    return {
      ...p,
      markPrice: nativeMatch ? price : p.markPrice,
      marketValue,
      unrealizedPnl,
      unrealizedPnlPct: p.costBasis !== 0 ? unrealizedPnl / Math.abs(p.costBasis) : 0,
      priceSource: 'live',
      priceAsOf: q.asOf,
      dayChange,
      dayChangePct,
    }
  })

  // Recompute weights on the new market values.
  const totalAbs = positions.reduce((s, p) => s + Math.abs(p.marketValue), 0)
  for (const p of positions) p.portfolioWeight = totalAbs !== 0 ? p.marketValue / totalAbs : 0

  const securitiesValue = positions.reduce((s, p) => s + p.marketValue, 0)
  const netLiquidation = securitiesValue + data.account.cash
  const unrealizedPnl = positions.reduce((s, p) => s + p.unrealizedPnl, 0)

  // Live day-change only if nearly everything is live-priced.
  const livedValue = positions
    .filter((p) => p.priceSource === 'live' && p.dayChange != null)
    .reduce((s, p) => s + Math.abs(p.marketValue), 0)
  let dayChange = data.account.dayChange
  let dayChangePct = data.account.dayChangePct
  if (totalAbs > 0 && livedValue / totalAbs >= DAYCHANGE_COVERAGE) {
    dayChange = positions.reduce((s, p) => s + (p.dayChange ?? 0), 0)
    const startValue = netLiquidation - dayChange
    dayChangePct = startValue !== 0 ? dayChange / startValue : undefined
  }

  if (livePriced < targets.length) {
    localNotes.unshift(`${livePriced}/${targets.length} priceable holdings updated live`)
  }

  const pricing: PricingInfo = {
    mode: livePriced > 0 ? 'live' : 'statement',
    asOf:
      freshest > 0
        ? new Date(freshest).toISOString()
        : (data.pricing?.asOf ?? new Date().toISOString()),
    livePriced,
    total: positions.length,
    notes: localNotes,
  }

  return {
    account: {
      ...data.account,
      // `asOf` always means "statement as of"; live freshness is `pricing.asOf`.
      securitiesValue: livePriced > 0 ? securitiesValue : data.account.securitiesValue,
      netLiquidation: livePriced > 0 ? netLiquidation : data.account.netLiquidation,
      unrealizedPnl: livePriced > 0 ? unrealizedPnl : data.account.unrealizedPnl,
      dayChange,
      dayChangePct,
    },
    positions,
    navHistory: data.navHistory,
    flows: data.flows,
    navChange: data.navChange,
    pricing,
  }
}

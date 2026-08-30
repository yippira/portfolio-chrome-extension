/**
 * Holding-signals orchestration + cache.
 *
 * `refreshSignals()` fetches raw metrics for every holding (one 1y chart, a
 * dividend history, a best-effort earnings date and a news search each) and
 * stores them in local storage. `getSignals()` reads that cache and evaluates it
 * against the user's manual fair-value targets — cheap, so target edits re-render
 * instantly without a refetch.
 */

import { getKvLocal } from '../kv'
import { computeTechnicals } from './technicals'
import {
  fetchDailyChart,
  fetchDividendHistory,
  fetchEarningsDate,
  fetchNews,
} from './fetchYahoo'
import { evaluateSignals } from './evaluate'
import type { HoldingMetrics, HoldingSignal, SignalHolding } from './types'

export type { SignalHolding, HoldingSignal, HoldingMetrics } from './types'
export { evaluateSignals } from './evaluate'

const CACHE_KEY = 'signalsCache'
const CONCURRENCY = 4

interface SignalsCache {
  refreshedAt: string
  metrics: Record<string, HoldingMetrics>
}

async function readCache(): Promise<SignalsCache | null> {
  try {
    const raw = (await getKvLocal().get(CACHE_KEY))[CACHE_KEY] as SignalsCache | undefined
    return raw ?? null
  } catch {
    return null
  }
}

async function writeCache(cache: SignalsCache): Promise<void> {
  try {
    await getKvLocal().set({ [CACHE_KEY]: cache })
  } catch {
    /* storage unavailable — skip caching */
  }
}

function daysUntil(iso: string | null): number | null {
  if (!iso) return null
  const then = new Date(`${iso}T00:00:00`).getTime()
  if (!Number.isFinite(then)) return null
  return Math.round((then - Date.now()) / 864e5)
}

async function pool<T, R>(items: T[], size: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length)
  let cursor = 0
  async function worker() {
    while (cursor < items.length) {
      const i = cursor++
      out[i] = await fn(items[i])
    }
  }
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, worker))
  return out
}

/** Fetch every raw metric for one holding. Never throws. */
export async function fetchHoldingMetrics(h: SignalHolding): Promise<HoldingMetrics> {
  const notes: string[] = []
  const [chart, divs, earningsDate, news] = await Promise.all([
    fetchDailyChart(h.yahooSymbol).catch(() => null),
    fetchDividendHistory(h.yahooSymbol).catch(() => null),
    fetchEarningsDate(h.yahooSymbol).catch(() => null),
    fetchNews(h.yahooSymbol).catch(() => [] as Awaited<ReturnType<typeof fetchNews>>),
  ])

  if (!chart) notes.push(`No price history for ${h.symbol}`)
  const technicals = chart ? computeTechnicals(chart.closes, chart.volumes) : null

  let dividendYield: number | null = null
  if (divs && divs.ttmPerShare > 0 && technicals) {
    dividendYield = divs.ttmPerShare / technicals.price
  }

  return {
    symbol: h.symbol,
    yahooSymbol: h.yahooSymbol,
    fetchedAt: new Date().toISOString(),
    technicals,
    earningsDate,
    earningsInDays: daysUntil(earningsDate),
    exDivDate: divs?.nextExDate ?? null,
    exDivInDays: daysUntil(divs?.nextExDate ?? null),
    dividendYield,
    news,
    notes,
  }
}

/** Refetch metrics for all holdings and replace the cache. Returns the fetch time. */
export async function refreshSignals(holdings: SignalHolding[]): Promise<string> {
  const results = await pool(holdings, CONCURRENCY, fetchHoldingMetrics)
  const metrics: Record<string, HoldingMetrics> = {}
  for (const m of results) metrics[m.symbol] = m
  const refreshedAt = new Date().toISOString()
  await writeCache({ refreshedAt, metrics })
  return refreshedAt
}

export interface GetSignalsResult {
  signals: Record<string, HoldingSignal>
  refreshedAt: string | null
  notes: string[]
}

/** Evaluate the cached metrics for the given holdings against the targets. */
export async function getSignals(
  holdings: SignalHolding[],
  targets: Record<string, number>,
): Promise<GetSignalsResult> {
  const cache = await readCache()
  if (!cache) return { signals: {}, refreshedAt: null, notes: [] }

  const signals: Record<string, HoldingSignal> = {}
  const notes: string[] = []
  for (const h of holdings) {
    const m = cache.metrics[h.symbol]
    if (!m) continue
    signals[h.symbol] = evaluateSignals(m, { target: targets[h.symbol] ?? null })
    for (const n of m.notes) if (!notes.includes(n)) notes.push(n)
  }
  return { signals, refreshedAt: cache.refreshedAt, notes }
}

/** Age of the cache in minutes (Infinity if none). */
export async function signalsCacheAgeMinutes(): Promise<number> {
  const cache = await readCache()
  if (!cache) return Infinity
  return (Date.now() - new Date(cache.refreshedAt).getTime()) / 60_000
}

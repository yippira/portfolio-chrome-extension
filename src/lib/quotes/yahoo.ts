/**
 * Yahoo Finance quote fetcher.
 *
 * Uses the public `v8/finance/chart` endpoint, which (unlike `v7/quote`) needs
 * no crumb/cookie. One request per symbol; we run a small concurrency pool and
 * the caller caches aggressively.
 *
 * This sends your ticker list (not account data) to Yahoo. See README "Live quotes".
 */

import type { Quote } from './types'

const HOSTS = [
  'https://query1.finance.yahoo.com',
  'https://query2.finance.yahoo.com',
]
const TIMEOUT_MS = 12_000
const CONCURRENCY = 6

interface ChartMeta {
  currency?: string
  symbol?: string
  regularMarketPrice?: number
  chartPreviousClose?: number
  previousClose?: number
  regularMarketTime?: number
}

async function fetchOne(symbol: string): Promise<Quote | null> {
  const path = `/v8/finance/chart/${encodeURIComponent(symbol)}?range=1d&interval=1d`

  for (const host of HOSTS) {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS)
    try {
      const res = await fetch(host + path, {
        signal: ctrl.signal,
        credentials: 'omit',
        cache: 'no-store',
        headers: { Accept: 'application/json' },
      })
      if (!res.ok) continue
      const json = (await res.json()) as {
        chart?: { result?: Array<{ meta?: ChartMeta }>; error?: unknown }
      }
      const meta = json.chart?.result?.[0]?.meta
      const price = meta?.regularMarketPrice
      if (meta && typeof price === 'number' && Number.isFinite(price) && price > 0) {
        return {
          symbol,
          price,
          currency: meta.currency ?? 'USD',
          previousClose: meta.chartPreviousClose ?? meta.previousClose,
          asOf: meta.regularMarketTime
            ? new Date(meta.regularMarketTime * 1000).toISOString()
            : new Date().toISOString(),
          source: 'yahoo',
        }
      }
      return null // resolved but no usable price — don't retry other host
    } catch {
      // try next host
    } finally {
      clearTimeout(timer)
    }
  }
  return null
}

async function pool<T, R>(items: T[], size: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length)
  let cursor = 0
  async function worker() {
    while (cursor < items.length) {
      const i = cursor++
      results[i] = await fn(items[i])
    }
  }
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, worker))
  return results
}

/** Fetch quotes for many symbols. Returns a map keyed by the requested symbol. */
export async function fetchYahooQuotes(symbols: string[]): Promise<Map<string, Quote>> {
  const unique = [...new Set(symbols.filter(Boolean))]
  const out = new Map<string, Quote>()
  const quotes = await pool(unique, CONCURRENCY, fetchOne)
  quotes.forEach((q, i) => {
    if (q) out.set(unique[i], q)
  })
  return out
}

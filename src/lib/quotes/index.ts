/**
 * Quote + FX orchestration with a short-lived session cache.
 *
 * The cache lives in the `session` kv area (memory only — never written to disk)
 * so quotes are not persisted.
 */

import { getKvSession } from '../kv'
import type { Quote, QuoteBatch } from './types'
import { fetchYahooQuotes } from './yahoo'
import { fetchStooqQuotes } from './stooq'
import { fxSymbol } from './symbolMap'

export type { Quote, QuoteBatch } from './types'
export { toYahooSymbol, fxSymbol } from './symbolMap'

const DEFAULT_MAX_AGE_MS = 10 * 60 * 1000

interface CacheShape {
  quoteCache?: Record<string, Quote>
  fxCache?: Record<string, { rate: number; asOf: string }>
}

async function readCache(): Promise<CacheShape> {
  try {
    return (await getKvSession().get(['quoteCache', 'fxCache'])) as CacheShape
  } catch {
    return {}
  }
}
async function writeCache(patch: CacheShape): Promise<void> {
  try {
    await getKvSession().set(patch as Record<string, unknown>)
  } catch {
    /* session storage unavailable — proceed without caching */
  }
}

function isFresh(asOf: string, maxAgeMs: number): boolean {
  const t = new Date(asOf).getTime()
  return Number.isFinite(t) && Date.now() - t < maxAgeMs
}

/** Fetch quotes for the given provider symbols, using and refreshing the cache. */
export async function getQuotes(
  symbols: string[],
  maxAgeMs = DEFAULT_MAX_AGE_MS,
): Promise<QuoteBatch> {
  const wanted = [...new Set(symbols.filter(Boolean))]
  const { quoteCache = {} } = await readCache()
  const notes: string[] = []

  const fresh = new Map<string, Quote>()
  const need: string[] = []
  for (const s of wanted) {
    const cached = quoteCache[s]
    if (cached && isFresh(cached.asOf, maxAgeMs)) fresh.set(s, cached)
    else need.push(s)
  }

  if (need.length > 0) {
    let fetched = new Map<string, Quote>()
    try {
      fetched = await fetchYahooQuotes(need)
    } catch (err) {
      notes.push(`Yahoo quotes failed: ${(err as Error).message}`)
    }

    const stillMissing = need.filter((s) => !fetched.has(s))
    if (stillMissing.length > 0) {
      try {
        const stooq = await fetchStooqQuotes(stillMissing)
        for (const [k, v] of stooq) fetched.set(k, v)
      } catch {
        /* ignore fallback failure */
      }
    }

    for (const [k, v] of fetched) {
      fresh.set(k, v)
      quoteCache[k] = v
    }
    await writeCache({ quoteCache })
  }

  const missing = wanted.filter((s) => !fresh.has(s))
  if (missing.length > 0) notes.push(`No quote for: ${missing.join(', ')}`)

  return { quotes: fresh, missing, notes }
}

/**
 * Resolve FX rates for a set of `from` currencies into `base`. Same currency
 * resolves to 1. Unknown pairs are simply absent from the map.
 */
export async function getFxRates(
  fromCurrencies: string[],
  base: string,
  maxAgeMs = DEFAULT_MAX_AGE_MS,
): Promise<Map<string, number>> {
  const out = new Map<string, number>()
  const froms = [...new Set(fromCurrencies.map((c) => c.toUpperCase()).filter(Boolean))]
  const { fxCache = {} } = await readCache()

  const need: string[] = []
  for (const from of froms) {
    if (from === base.toUpperCase()) {
      out.set(from, 1)
      continue
    }
    const key = `${from}->${base.toUpperCase()}`
    const cached = fxCache[key]
    if (cached && isFresh(cached.asOf, maxAgeMs)) out.set(from, cached.rate)
    else need.push(from)
  }

  if (need.length > 0) {
    const symbols = need.map((f) => fxSymbol(f, base))
    let quotes = new Map<string, Quote>()
    try {
      quotes = await fetchYahooQuotes(symbols)
    } catch {
      /* leave those pairs unresolved */
    }
    need.forEach((from, i) => {
      const q = quotes.get(symbols[i])
      if (q && q.price > 0) {
        out.set(from, q.price)
        fxCache[`${from}->${base.toUpperCase()}`] = { rate: q.price, asOf: q.asOf }
      }
    })
    await writeCache({ fxCache })
  }

  return out
}

/**
 * Intraday index series for the benchmark strip (SPY, QQQ, …).
 *
 * These are public index/ETF prices — they reveal nothing about the user — but
 * they still go through the same Yahoo endpoint, so the fetch lives in the
 * service worker and is gated on the same "live quotes" opt-in.
 */

const HOSTS = ['https://query1.finance.yahoo.com', 'https://query2.finance.yahoo.com']
const TIMEOUT_MS = 12_000

export interface BenchmarkSeries {
  symbol: string
  price: number
  previousClose: number
  /** Change vs. previous close, as a fraction. */
  changePct: number
  currency: string
  /** Intraday points (epoch ms + close), oldest first. */
  points: Array<{ t: number; c: number }>
  asOf: string
}

interface ChartResult {
  meta?: {
    currency?: string
    regularMarketPrice?: number
    chartPreviousClose?: number
    previousClose?: number
    regularMarketTime?: number
  }
  timestamp?: number[]
  indicators?: { quote?: Array<{ close?: (number | null)[] }> }
}

export async function fetchBenchmarkSeries(symbol: string): Promise<BenchmarkSeries | null> {
  const path = `/v8/finance/chart/${encodeURIComponent(symbol)}?range=1d&interval=5m&includePrePost=false`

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
      const json = (await res.json()) as { chart?: { result?: ChartResult[] } }
      const r = json.chart?.result?.[0]
      const meta = r?.meta
      const price = meta?.regularMarketPrice
      const prevClose = meta?.chartPreviousClose ?? meta?.previousClose
      if (!meta || typeof price !== 'number' || typeof prevClose !== 'number' || prevClose <= 0) {
        return null
      }

      const ts = r?.timestamp ?? []
      const closes = r?.indicators?.quote?.[0]?.close ?? []
      const points: Array<{ t: number; c: number }> = []
      for (let i = 0; i < ts.length; i++) {
        const c = closes[i]
        if (typeof c === 'number' && Number.isFinite(c)) points.push({ t: ts[i] * 1000, c })
      }

      return {
        symbol,
        price,
        previousClose: prevClose,
        changePct: (price - prevClose) / prevClose,
        currency: meta.currency ?? 'USD',
        points,
        asOf: meta.regularMarketTime
          ? new Date(meta.regularMarketTime * 1000).toISOString()
          : new Date().toISOString(),
      }
    } catch {
      // try next host
    } finally {
      clearTimeout(timer)
    }
  }
  return null
}

export async function fetchBenchmarks(symbols: string[]): Promise<Record<string, BenchmarkSeries>> {
  const results = await Promise.all(symbols.map((s) => fetchBenchmarkSeries(s)))
  const out: Record<string, BenchmarkSeries> = {}
  results.forEach((r, i) => {
    if (r) out[symbols[i]] = r
  })
  return out
}

/**
 * Stooq fallback quote fetcher (CSV, no key). US tickers only — used to fill
 * gaps left by the primary provider.
 */

import type { Quote } from './types'

const TIMEOUT_MS = 12_000

/** Only attempt Stooq for plain US-style tickers (no exchange suffix). */
export function stooqEligible(yahooSymbol: string): boolean {
  return /^[A-Z][A-Z.\-]{0,6}$/.test(yahooSymbol) && !yahooSymbol.includes('=')
}

export async function fetchStooqQuotes(symbols: string[]): Promise<Map<string, Quote>> {
  const out = new Map<string, Quote>()
  const eligible = [...new Set(symbols.filter(stooqEligible))]
  if (eligible.length === 0) return out

  const list = eligible.map((s) => `${s.toLowerCase().replace(/-/g, '.')}.us`).join(',')
  const url = `https://stooq.com/q/l/?s=${encodeURIComponent(list)}&f=sd2t2c&h&e=csv`

  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS)
  try {
    const res = await fetch(url, { signal: ctrl.signal, credentials: 'omit', cache: 'no-store' })
    if (!res.ok) return out
    const text = await res.text()
    const lines = text.trim().split(/\r?\n/)
    const header = lines.shift()?.toLowerCase() ?? ''
    const cols = header.split(',')
    const iSym = cols.indexOf('symbol')
    const iDate = cols.indexOf('date')
    const iTime = cols.indexOf('time')
    const iClose = cols.indexOf('close')

    for (const line of lines) {
      const parts = line.split(',')
      const rawSym = (parts[iSym] ?? '').toUpperCase().replace(/\.US$/, '')
      const price = Number(parts[iClose])
      if (!rawSym || !Number.isFinite(price) || price <= 0) continue
      const original = eligible.find((s) => s.replace(/-/g, '.').toUpperCase() === rawSym)
      if (!original) continue
      const date = parts[iDate] ?? ''
      const time = parts[iTime] ?? '00:00:00'
      out.set(original, {
        symbol: original,
        price,
        currency: 'USD',
        asOf: /^\d{4}-\d{2}-\d{2}$/.test(date)
          ? new Date(`${date}T${time}Z`).toISOString()
          : new Date().toISOString(),
        source: 'stooq',
      })
    }
  } catch {
    // ignore — fallback only
  } finally {
    clearTimeout(timer)
  }
  return out
}

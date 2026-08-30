/**
 * Yahoo Finance fetchers for the holding-signals feature.
 *
 * Everything here sends only a ticker symbol (never account data) and runs from
 * the service worker / native HTTP layer. Same hosts as the live-quote feed, so
 * no new host permission is needed.
 *
 *  - `fetchDailyChart`  — 1y of daily closes + volumes (reliable)
 *  - `fetchDividendHistory` — dividend events from the 2y chart (reliable)
 *  - `fetchEarningsDate` — next earnings date via quoteSummary (best-effort / patchy)
 *  - `fetchNews` — recent headlines via the search endpoint (reliable, no crumb)
 */

const HOSTS = ['https://query1.finance.yahoo.com', 'https://query2.finance.yahoo.com']
const TIMEOUT_MS = 12_000

async function getJson(path: string): Promise<unknown | null> {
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
      return await res.json()
    } catch {
      // try next host
    } finally {
      clearTimeout(timer)
    }
  }
  return null
}

// ---- Daily chart -------------------------------------------------------

export interface DailyChart {
  symbol: string
  /** Trading-day closes, oldest first, nulls dropped. */
  closes: number[]
  /** Volumes aligned to `closes`. */
  volumes: number[]
  currency: string
  asOf: string
}

interface ChartResult {
  meta?: { currency?: string; regularMarketTime?: number }
  timestamp?: number[]
  indicators?: {
    quote?: Array<{ close?: (number | null)[]; volume?: (number | null)[] }>
    adjclose?: Array<{ adjclose?: (number | null)[] }>
  }
  events?: {
    dividends?: Record<string, { amount?: number; date?: number }>
  }
}

async function chartResult(symbol: string, range: string, events?: string): Promise<ChartResult | null> {
  const q = `range=${range}&interval=1d${events ? `&events=${events}` : ''}`
  const json = (await getJson(
    `/v8/finance/chart/${encodeURIComponent(symbol)}?${q}`,
  )) as { chart?: { result?: ChartResult[] } } | null
  return json?.chart?.result?.[0] ?? null
}

export async function fetchDailyChart(symbol: string): Promise<DailyChart | null> {
  const r = await chartResult(symbol, '1y')
  if (!r) return null
  const ts = r.timestamp ?? []
  const rawCloses = r.indicators?.quote?.[0]?.close ?? []
  const rawVolumes = r.indicators?.quote?.[0]?.volume ?? []
  const closes: number[] = []
  const volumes: number[] = []
  for (let i = 0; i < ts.length; i++) {
    const c = rawCloses[i]
    if (typeof c === 'number' && Number.isFinite(c) && c > 0) {
      closes.push(c)
      const v = rawVolumes[i]
      volumes.push(typeof v === 'number' && Number.isFinite(v) ? v : 0)
    }
  }
  if (closes.length < 2) return null
  return {
    symbol,
    closes,
    volumes,
    currency: r.meta?.currency ?? 'USD',
    asOf: r.meta?.regularMarketTime
      ? new Date(r.meta.regularMarketTime * 1000).toISOString()
      : new Date().toISOString(),
  }
}

// ---- Dividends --------------------------------------------------------

export interface DividendInfo {
  /** Projected next ex-dividend date (ISO `YYYY-MM-DD`), or null if not a payer. */
  nextExDate: string | null
  /** Sum of the trailing 12 months of per-share dividends. */
  ttmPerShare: number
}

/**
 * Read the last ~2y of dividend events and project the next ex-date by adding
 * the median gap between recent payments to the most recent one.
 */
export async function fetchDividendHistory(symbol: string): Promise<DividendInfo | null> {
  const r = await chartResult(symbol, '2y', 'div')
  const divs = r?.events?.dividends
  if (!divs) return { nextExDate: null, ttmPerShare: 0 }

  const rows = Object.values(divs)
    .map((d) => ({ date: (d.date ?? 0) * 1000, amount: d.amount ?? 0 }))
    .filter((d) => d.date > 0 && d.amount > 0)
    .sort((a, b) => a.date - b.date)
  if (rows.length === 0) return { nextExDate: null, ttmPerShare: 0 }

  const yearAgo = Date.now() - 365 * 864e5
  const ttmPerShare = rows.filter((r2) => r2.date >= yearAgo).reduce((s, r2) => s + r2.amount, 0)

  let nextExDate: string | null = null
  if (rows.length >= 2) {
    const gaps: number[] = []
    for (let i = 1; i < rows.length; i++) gaps.push(rows[i].date - rows[i - 1].date)
    gaps.sort((a, b) => a - b)
    const medianGap = gaps[Math.floor(gaps.length / 2)]
    const last = rows[rows.length - 1].date
    let next = last + medianGap
    // Roll forward if our estimate is already in the past.
    while (next < Date.now() - 3 * 864e5) next += medianGap
    nextExDate = new Date(next).toISOString().slice(0, 10)
  }
  return { nextExDate, ttmPerShare }
}

// ---- Earnings (best-effort) -----------------------------------------

/**
 * Yahoo's `quoteSummary` often needs a crumb/cookie now, so this frequently
 * returns null. When it does work it gives the next earnings date. Callers must
 * treat a null as "unknown", never "no earnings".
 */
export async function fetchEarningsDate(symbol: string): Promise<string | null> {
  const json = (await getJson(
    `/v10/finance/quoteSummary/${encodeURIComponent(symbol)}?modules=calendarEvents`,
  )) as
    | { quoteSummary?: { result?: Array<{ calendarEvents?: { earnings?: { earningsDate?: Array<{ raw?: number }> } } }> } }
    | null
  const dates = json?.quoteSummary?.result?.[0]?.calendarEvents?.earnings?.earningsDate
  const raw = dates?.[0]?.raw
  if (typeof raw !== 'number' || raw <= 0) return null
  return new Date(raw * 1000).toISOString().slice(0, 10)
}

// ---- News -----------------------------------------------------------

const KEYWORDS: Array<{ flag: string; re: RegExp }> = [
  { flag: 'downgrade', re: /\bdowngrade[sd]?\b/i },
  { flag: 'upgrade', re: /\bupgrade[sd]?\b/i },
  { flag: 'cuts guidance', re: /\b(cut|lower|slash)[a-z]*\s+(guidance|outlook|forecast|target)/i },
  { flag: 'raises guidance', re: /\b(rais|hik|lift|boost)[a-z]*\s+(guidance|outlook|forecast|target)/i },
  { flag: 'beats', re: /\bbeat[s]?\b|\btops estimates\b|\bbeats estimates\b/i },
  { flag: 'misses', re: /\bmiss(?:es|ed)?\b|\bfalls short\b/i },
  { flag: 'lawsuit', re: /\b(lawsuit|sues?|probe|investigation|subpoena)\b/i },
  { flag: 'M&A', re: /\b(acqui|merger|buyout|takeover|to buy)\b/i },
  { flag: 'layoffs', re: /\b(layoff|job cuts|restructur)/i },
  { flag: 'dividend', re: /\bdividend\b/i },
]

export interface NewsHeadline {
  title: string
  publisher: string
  link: string
  published: number
  flags: string[]
}

interface SearchNews {
  title?: string
  publisher?: string
  link?: string
  providerPublishTime?: number
}

export async function fetchNews(symbol: string, count = 8): Promise<NewsHeadline[]> {
  const json = (await getJson(
    `/v1/finance/search?q=${encodeURIComponent(symbol)}&newsCount=${count}&quotesCount=0&enableFuzzyQuery=false`,
  )) as { news?: SearchNews[] } | null
  const news = json?.news ?? []
  return news
    .filter((n) => n.title)
    .slice(0, count)
    .map((n) => {
      const title = n.title ?? ''
      const flags = KEYWORDS.filter((k) => k.re.test(title)).map((k) => k.flag)
      return {
        title,
        publisher: n.publisher ?? '',
        link: n.link ?? '',
        published: (n.providerPublishTime ?? 0) * 1000,
        flags,
      }
    })
}

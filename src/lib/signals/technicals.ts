/**
 * Pure technical-indicator math from a daily price/volume series.
 *
 * All functions take arrays ordered oldest → newest. No network, no dates —
 * fully unit-testable.
 */

export interface Technicals {
  /** Latest close. */
  price: number
  sma50: number | null
  sma200: number | null
  /** (price - sma200) / sma200. */
  distToSma200: number | null
  distToSma50: number | null
  /** Wilder's RSI over `rsiPeriod` (default 14). */
  rsi: number | null
  fiftyTwoWeekHigh: number
  fiftyTwoWeekLow: number
  /** (price - low) / (high - low), 0..1 — where price sits in the 52w range. */
  rangePosition: number
  /** today's volume ÷ average of the trailing `volLookback` sessions. */
  volumeRatio: number | null
  /** 'golden' = sma50 crossed above sma200 within `crossLookback` sessions; 'death' = opposite. */
  cross: 'golden' | 'death' | null
}

function sma(values: number[], period: number): number | null {
  if (values.length < period) return null
  let sum = 0
  for (let i = values.length - period; i < values.length; i++) sum += values[i]
  return sum / period
}

/** SMA series aligned to `values` (null until enough data). */
function smaSeries(values: number[], period: number): (number | null)[] {
  const out: (number | null)[] = new Array(values.length).fill(null)
  if (values.length < period) return out
  let sum = 0
  for (let i = 0; i < values.length; i++) {
    sum += values[i]
    if (i >= period) sum -= values[i - period]
    if (i >= period - 1) out[i] = sum / period
  }
  return out
}

function wilderRsi(closes: number[], period = 14): number | null {
  if (closes.length < period + 1) return null
  let gain = 0
  let loss = 0
  for (let i = 1; i <= period; i++) {
    const d = closes[i] - closes[i - 1]
    if (d >= 0) gain += d
    else loss -= d
  }
  let avgGain = gain / period
  let avgLoss = loss / period
  for (let i = period + 1; i < closes.length; i++) {
    const d = closes[i] - closes[i - 1]
    avgGain = (avgGain * (period - 1) + Math.max(d, 0)) / period
    avgLoss = (avgLoss * (period - 1) + Math.max(-d, 0)) / period
  }
  if (avgLoss === 0) return 100
  const rs = avgGain / avgLoss
  return 100 - 100 / (1 + rs)
}

export interface TechnicalsOptions {
  rsiPeriod?: number
  volLookback?: number
  /** How many recent sessions to look back for an SMA-50/200 crossover. */
  crossLookback?: number
}

export function computeTechnicals(
  closes: number[],
  volumes: number[] = [],
  opts: TechnicalsOptions = {},
): Technicals | null {
  const c = closes.filter((x) => Number.isFinite(x) && x > 0)
  if (c.length < 2) return null

  const { rsiPeriod = 14, volLookback = 63, crossLookback = 100 } = opts
  const price = c[c.length - 1]

  const sma50 = sma(c, 50)
  const sma200 = sma(c, 200)

  const hi = Math.max(...c)
  const lo = Math.min(...c)

  let volumeRatio: number | null = null
  const v = volumes.filter((x) => Number.isFinite(x) && x >= 0)
  if (v.length >= 5) {
    const today = v[v.length - 1]
    const window = v.slice(Math.max(0, v.length - 1 - volLookback), v.length - 1)
    const avg = window.reduce((s, x) => s + x, 0) / (window.length || 1)
    if (avg > 0) volumeRatio = today / avg
  }

  let cross: 'golden' | 'death' | null = null
  const s50 = smaSeries(c, 50)
  const s200 = smaSeries(c, 200)
  const diffs: number[] = []
  for (let i = 0; i < c.length; i++) {
    if (s50[i] != null && s200[i] != null) diffs.push((s50[i] as number) - (s200[i] as number))
  }
  if (diffs.length > 2) {
    const recent = diffs.slice(-crossLookback)
    for (let i = 1; i < recent.length; i++) {
      if (recent[i - 1] <= 0 && recent[i] > 0) cross = 'golden'
      else if (recent[i - 1] >= 0 && recent[i] < 0) cross = 'death'
    }
  }

  return {
    price,
    sma50,
    sma200,
    distToSma50: sma50 ? (price - sma50) / sma50 : null,
    distToSma200: sma200 ? (price - sma200) / sma200 : null,
    rsi: wilderRsi(c, rsiPeriod),
    fiftyTwoWeekHigh: hi,
    fiftyTwoWeekLow: lo,
    rangePosition: hi > lo ? (price - lo) / (hi - lo) : 0.5,
    volumeRatio,
    cross,
  }
}

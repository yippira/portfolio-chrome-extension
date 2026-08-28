import type { FlowPoint, NavPoint } from './models'

/**
 * Time-weighted "growth of 1" series with external flows removed, so the curve
 * reflects investment performance rather than deposits.
 *
 * Daily sub-period return, treating a flow as occurring during that day:
 *   r_t   = (NAV_t − flow_t) / NAV_{t−1} − 1
 *   g_t   = g_{t−1} · (1 + r_t)
 */
export function computeGrowthSeries(nav: NavPoint[], flows: FlowPoint[]): NavPoint[] {
  if (nav.length === 0) return []
  const flowByDate = new Map<string, number>()
  for (const f of flows) flowByDate.set(f.date, (flowByDate.get(f.date) ?? 0) + f.amount)

  const out: NavPoint[] = [{ date: nav[0].date, value: 1 }]
  let growth = 1
  for (let i = 1; i < nav.length; i++) {
    const prev = nav[i - 1].value
    const cur = nav[i].value
    const flow = flowByDate.get(nav[i].date) ?? 0
    if (prev > 0) {
      const r = (cur - flow) / prev - 1
      // Guard against absurd single-day jumps from gaps / bad data.
      if (Number.isFinite(r) && r > -0.9 && r < 2) growth *= 1 + r
    }
    out.push({ date: nav[i].date, value: growth })
  }
  return out
}

/** Return over [sinceIso, end] from a growth series, rebased to the range start. */
export function rangeReturn(growth: NavPoint[], sinceIso?: string): number | null {
  if (growth.length < 2) return null
  const start = sinceIso ? (growth.find((p) => p.date >= sinceIso) ?? growth[0]) : growth[0]
  const end = growth[growth.length - 1]
  if (start.value <= 0) return null
  return end.value / start.value - 1
}

/** Net external flows within [sinceIso, now]. */
export function flowsSince(flows: FlowPoint[], sinceIso?: string): number {
  return flows
    .filter((f) => !sinceIso || f.date >= sinceIso)
    .reduce((s, f) => s + f.amount, 0)
}

export interface ReturnSummary {
  /** Time-weighted return over the window, as a fraction. */
  pct: number | null
  /** Dollar gain over the window, excluding deposits/withdrawals. */
  amount: number | null
}

/**
 * Deposit-adjusted return over a trailing window (default 1 year). If the stored
 * history is shorter than the window it falls back to since-inception.
 */
export function summarizeReturns(
  nav: NavPoint[],
  flows: FlowPoint[],
  windowDays = 365,
): ReturnSummary {
  if (nav.length < 2) return { pct: null, amount: null }

  const cutoffIso = new Date(Date.now() - windowDays * 86_400_000).toISOString().slice(0, 10)
  const found = nav.findIndex((p) => p.date >= cutoffIso)
  // Keep at least one prior point so there's a window to measure.
  const startIdx = Math.min(Math.max(found, 0), nav.length - 2)
  const start = nav[startIdx]
  const end = nav[nav.length - 1]

  const pct = rangeReturn(computeGrowthSeries(nav, flows), start.date)
  const amount = end.value - start.value - flowsSince(flows, start.date)
  return { pct, amount }
}

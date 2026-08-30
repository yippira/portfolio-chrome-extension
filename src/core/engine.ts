/**
 * Platform-agnostic "backend": the refresh orchestration, quote overlay,
 * benchmarks and state assembly. Uses only the `kv` seam and `fetch`
 * (native HTTP on mobile, host_permissions in the extension) — no `chrome.*`.
 *
 * The extension service worker and the mobile app both drive this.
 */

import { getActiveProvider, toProviderError } from '../lib/providers'
import { parseFlexStatement } from '../lib/providers/flex/flexParser'
import { fetchFlexStatementXml } from '../lib/providers/flex/flexClient'
import { enrichWithLiveQuotes } from '../lib/quotes/enrich'
import { fetchBenchmarks, type BenchmarkSeries } from '../lib/quotes/benchmarks'
import { toYahooSymbol } from '../lib/quotes/symbolMap'
import { getSignals, refreshSignals, signalsCacheAgeMinutes } from '../lib/signals'
import type { SignalHolding } from '../lib/signals'
import { getKvSession } from '../lib/kv'
import {
  applyLatest,
  applyStatement,
  getFlowHistory,
  getLatest,
  getMeta,
  getNavHistory,
  getPositionHistory,
  getSettings,
  getSignalTargets,
  getStatement,
  isConfigured,
  setSignalTarget,
  setWidgetSnapshot,
  updateMeta,
  MANUAL_REFRESH_COOLDOWN_MS,
} from '../lib/storage'
import { summarizeReturns } from '../lib/returns'
import type { NavPoint, PortfolioData } from '../lib/models'
import type {
  BenchmarksResult,
  PortfolioState,
  RefreshResult,
  Request,
  ResponseFor,
  SignalsResult,
  TestConnectionResult,
} from '../lib/messaging'

/** Pin a live NAV point only when this fraction of holdings priced live. */
const LIVE_NAV_MIN_COVERAGE = 0.8
const DEFAULT_BENCHMARKS = ['SPY', 'QQQ']
const BENCHMARK_TTL_MS = 3 * 60 * 1000

// ---- Cooldown -------------------------------------------------------

export async function cooldownRemainingMs(): Promise<number> {
  const meta = await getMeta()
  if (!meta.lastAttemptAt) return 0
  const elapsed = Date.now() - new Date(meta.lastAttemptAt).getTime()
  return Math.max(0, MANUAL_REFRESH_COOLDOWN_MS - elapsed)
}

// ---- Quote overlay -------------------------------------------------

function maybeLiveNavPoint(data: PortfolioData): NavPoint | undefined {
  const pr = data.pricing
  if (!pr || pr.mode !== 'live' || pr.total === 0) return undefined
  if (pr.livePriced / pr.total < LIVE_NAV_MIN_COVERAGE) return undefined
  return { date: new Date().toISOString().slice(0, 10), value: data.account.netLiquidation }
}

async function overlayQuotes(statement: PortfolioData, providerId: string): Promise<void> {
  try {
    const { quoteRefreshMinutes } = await getSettings()
    const enriched = await enrichWithLiveQuotes(statement, quoteRefreshMinutes * 60_000)
    await applyLatest(enriched, providerId, maybeLiveNavPoint(enriched))
    await updateMeta({
      lastQuoteAt: new Date().toISOString(),
      quoteNote: enriched.pricing?.notes[0] ?? '',
    })
    await refreshWidgetSnapshot()
  } catch (err) {
    await updateMeta({ quoteNote: `Live pricing unavailable: ${(err as Error).message}` })
  }
}

/** Recompute the compact snapshot the Android widget reads. Cheap; best-effort. */
export async function refreshWidgetSnapshot(): Promise<void> {
  try {
    const [latest, navHistory, flowHistory] = await Promise.all([
      getLatest(),
      getNavHistory(),
      getFlowHistory(),
    ])
    if (!latest) return
    const ret = summarizeReturns(navHistory, flowHistory)
    const positions = [...latest.positions]
      .sort((a, b) => Math.abs(b.portfolioWeight) - Math.abs(a.portfolioWeight))
      .slice(0, 40)
      .map((p) => ({
        symbol: p.symbol,
        nativeCurrency: p.nativeCurrency,
        markPrice: p.markPrice,
        dayChangePct: p.dayChangePct ?? null,
        dayChange: p.dayChange ?? null,
        weight: p.portfolioWeight,
        live: p.priceSource === 'live',
      }))
    await setWidgetSnapshot({
      netLiq: latest.account.netLiquidation,
      dayChange: latest.account.dayChange ?? null,
      dayChangePct: latest.account.dayChangePct ?? null,
      unrealizedPnl: latest.account.unrealizedPnl,
      currency: latest.account.currency,
      asOf: latest.account.asOf,
      fetchedAt: latest.fetchedAt,
      pricingMode: latest.pricing?.mode ?? 'statement',
      returnPct: ret.pct,
      returnAmount: ret.amount,
      positions,
    })
  } catch {
    /* ignore */
  }
}

let quoteInFlight: Promise<void> | null = null

export async function runQuoteRefresh(): Promise<RefreshResult> {
  const { liveQuotes } = await getSettings()
  if (!liveQuotes) return { ok: false, error: 'Live quotes are off.' }
  const statement = await getStatement()
  if (!statement) return { ok: false, error: 'No statement to re-price yet.' }

  if (!quoteInFlight) {
    quoteInFlight = overlayQuotes(statement, statement.providerId).finally(() => {
      quoteInFlight = null
    })
  }
  await quoteInFlight
  return { ok: true }
}

// ---- Full refresh (IBKR) -----------------------------------------

let refreshInFlight: Promise<RefreshResult> | null = null

export function isRefreshInFlight(): boolean {
  return refreshInFlight != null
}

export interface RefreshOpts {
  trigger: 'alarm' | 'manual' | 'startup'
  force?: boolean
}

export async function runRefresh(opts: RefreshOpts): Promise<RefreshResult> {
  if (refreshInFlight) return refreshInFlight

  refreshInFlight = (async (): Promise<RefreshResult> => {
    try {
      if (!(await isConfigured())) {
        return { ok: false, errorCode: 'NOT_CONFIGURED', error: 'Not configured yet.' }
      }

      if (opts.trigger === 'manual' && !opts.force) {
        const remaining = await cooldownRemainingMs()
        if (remaining > 0) {
          return {
            ok: false,
            errorCode: 'RATE_LIMITED',
            error: `Please wait ${Math.ceil(remaining / 1000)}s before refreshing again.`,
          }
        }
      }

      await updateMeta({ lastAttemptAt: new Date().toISOString() })

      const provider = await getActiveProvider()
      const data = await provider.fetchPortfolio()
      const statement = await applyStatement(data, provider.id)
      await updateMeta({
        lastFetchAt: new Date().toISOString(),
        lastError: undefined,
        lastErrorCode: undefined,
      })

      const { liveQuotes } = await getSettings()
      if (liveQuotes) await overlayQuotes(statement, provider.id)
      else await refreshWidgetSnapshot()

      void maybeRefreshSignals()

      return { ok: true }
    } catch (err) {
      const pe = toProviderError(err)
      await updateMeta({ lastError: pe.message, lastErrorCode: pe.code })
      return { ok: false, errorCode: pe.code, error: pe.message }
    } finally {
      refreshInFlight = null
    }
  })()

  return refreshInFlight
}

// ---- Benchmarks --------------------------------------------------

export async function getBenchmarks(symbols: string[]): Promise<BenchmarksResult> {
  const { liveQuotes } = await getSettings()
  if (!liveQuotes) return { ok: false, data: {}, error: 'Enable live quotes to see benchmarks.' }

  const wanted = (symbols.length ? symbols : DEFAULT_BENCHMARKS).map((s) => s.toUpperCase())
  const key = 'benchmarkCache'
  let cache: Record<string, { fetchedAt: number; series: BenchmarkSeries }> = {}
  try {
    cache = ((await getKvSession().get(key))[key] as typeof cache) ?? {}
  } catch {
    /* no session storage */
  }

  const fresh: Record<string, BenchmarkSeries> = {}
  const stale: string[] = []
  for (const s of wanted) {
    const c = cache[s]
    if (c && Date.now() - c.fetchedAt < BENCHMARK_TTL_MS) fresh[s] = c.series
    else stale.push(s)
  }

  if (stale.length > 0) {
    try {
      const fetched = await fetchBenchmarks(stale)
      for (const [s, series] of Object.entries(fetched)) {
        fresh[s] = series
        cache[s] = { fetchedAt: Date.now(), series }
      }
      try {
        await getKvSession().set({ [key]: cache })
      } catch {
        /* ignore */
      }
    } catch (err) {
      if (Object.keys(fresh).length === 0) {
        return { ok: false, data: {}, error: (err as Error).message }
      }
    }
  }

  return { ok: true, data: fresh }
}

// ---- Holding signals -------------------------------------------

const SIGNAL_ASSET_CLASSES = new Set(['STK', 'ETF', 'FUND', 'CRYPTO'])

/** The distinct quotable holdings in the latest snapshot, as Yahoo symbols. */
async function signalHoldings(): Promise<SignalHolding[]> {
  const latest = await getLatest()
  if (!latest) return []
  const seen = new Set<string>()
  const out: SignalHolding[] = []
  for (const p of latest.positions) {
    if (!SIGNAL_ASSET_CLASSES.has(p.assetClass) || p.quantity === 0) continue
    if (seen.has(p.symbol)) continue
    seen.add(p.symbol)
    out.push({ symbol: p.symbol, yahooSymbol: toYahooSymbol(p.symbol, p.listingExchange) })
  }
  return out
}

let signalsInFlight: Promise<string | null> | null = null

export function isSignalsRefreshInFlight(): boolean {
  return signalsInFlight != null
}

/** Refetch signal metrics for every holding. Best-effort; never throws. */
export async function runSignalsRefresh(): Promise<{ ok: boolean; error?: string }> {
  const { signalsEnabled } = await getSettings()
  if (!signalsEnabled) return { ok: false, error: 'Signals are off.' }

  if (!signalsInFlight) {
    signalsInFlight = (async () => {
      try {
        const holdings = await signalHoldings()
        if (holdings.length === 0) return null
        return await refreshSignals(holdings)
      } catch {
        return null
      } finally {
        signalsInFlight = null
      }
    })()
  }
  await signalsInFlight
  return { ok: true }
}

/** Refresh signals if enabled and the cache is older than the user's cadence. */
export async function maybeRefreshSignals(): Promise<void> {
  const { signalsEnabled, signalsRefreshMinutes } = await getSettings()
  if (!signalsEnabled) return
  if ((await signalsCacheAgeMinutes()) < signalsRefreshMinutes) return
  await runSignalsRefresh()
}

export async function getSignalsState(): Promise<SignalsResult> {
  const [{ signalsEnabled }, targets, holdings] = await Promise.all([
    getSettings(),
    getSignalTargets(),
    signalHoldings(),
  ])
  if (!signalsEnabled) {
    return {
      ok: true,
      enabled: false,
      signals: {},
      targets,
      refreshedAt: null,
      refreshing: false,
      notes: [],
    }
  }
  const { signals, refreshedAt, notes } = await getSignals(holdings, targets)
  return {
    ok: true,
    enabled: true,
    signals,
    targets,
    refreshedAt,
    refreshing: isSignalsRefreshInFlight(),
    notes,
  }
}

export async function updateSignalTarget(
  symbol: string,
  target: number | null,
): Promise<SignalsResult> {
  await setSignalTarget(symbol, target)
  return getSignalsState()
}

// ---- Test connection -------------------------------------------

export async function testConnection(
  token: string,
  queryId: string,
): Promise<TestConnectionResult> {
  try {
    if (!token.trim() || !queryId.trim()) {
      return { ok: false, errorCode: 'NOT_CONFIGURED', error: 'Enter both a token and a query id.' }
    }
    const xml = await fetchFlexStatementXml(token.trim(), queryId.trim())
    const { baseCurrency } = await getSettings()
    const data = parseFlexStatement(xml, { baseCurrencyOverride: baseCurrency })
    return {
      ok: true,
      accountId: data.account.accountId,
      positionCount: data.positions.length,
      asOf: data.account.asOf,
    }
  } catch (err) {
    const pe = toProviderError(err)
    return { ok: false, errorCode: pe.code, error: pe.message }
  }
}

// ---- State for the UI ----------------------------------------

export async function computeState(): Promise<PortfolioState> {
  const [configured, latest, navHistory, flowHistory, positionHistory, meta, settings, remaining] =
    await Promise.all([
      isConfigured(),
      getLatest(),
      getNavHistory(),
      getFlowHistory(),
      getPositionHistory(),
      getMeta(),
      getSettings(),
      cooldownRemainingMs(),
    ])

  // Never expose the token to page contexts / message channels.
  const safeSettings = { ...settings, token: settings.token ? '__set__' : '' }

  return {
    configured,
    latest,
    navHistory,
    flowHistory,
    positionHistory,
    meta,
    settings: safeSettings,
    canRefresh: configured && remaining === 0 && !isRefreshInFlight(),
    refreshCooldownMs: remaining,
  }
}

// ---- Request router (shared by SW message handler and mobile) --------

export async function handleRequest<R extends Request>(message: R): Promise<ResponseFor<R>> {
  switch (message.type) {
    case 'GET_STATE':
      return (await computeState()) as ResponseFor<R>
    case 'REFRESH':
      return (await runRefresh({ trigger: 'manual', force: message.force })) as ResponseFor<R>
    case 'REFRESH_QUOTES':
      return (await runQuoteRefresh()) as ResponseFor<R>
    case 'GET_BENCHMARKS':
      return (await getBenchmarks(message.symbols ?? [])) as ResponseFor<R>
    case 'TEST_CONNECTION':
      return (await testConnection(message.token, message.queryId)) as ResponseFor<R>
    case 'GET_SIGNALS':
      return (await getSignalsState()) as ResponseFor<R>
    case 'REFRESH_SIGNALS': {
      await runSignalsRefresh()
      return (await getSignalsState()) as ResponseFor<R>
    }
    case 'SET_SIGNAL_TARGET':
      return (await updateSignalTarget(message.symbol, message.target)) as ResponseFor<R>
    default:
      return { ok: false, error: 'Unknown message' } as ResponseFor<R>
  }
}

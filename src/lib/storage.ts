/**
 * Typed wrappers around the local key/value store (via the `kv` seam:
 * `chrome.storage.local` in the extension, Capacitor Preferences on mobile).
 *
 * We deliberately use device-local storage (never `chrome.storage.sync`): the
 * Flex token must not leave this device. It is not encrypted at rest — it is
 * protected at the level of the browser profile / app sandbox. See README.
 */

import { getKvLocal, type KvChange } from './kv'
import type {
  FlowPoint,
  NavPoint,
  PortfolioData,
  PortfolioSnapshot,
  PositionHistory,
  PositionHistoryEntry,
} from './models'

export interface Settings {
  /** Flex Web Service token (from IBKR Client Portal → Settings → Flex Web Service). */
  token: string
  /** Numeric Flex Query id. */
  queryId: string
  /** Auto-refresh cadence in minutes. */
  refreshMinutes: number
  /**
   * Base/reporting currency override, e.g. `SGD`. Empty = auto-detect from the
   * statement's Account Information. Only relabels the overview totals (which
   * the NAV-in-Base section already reports in base currency).
   */
  baseCurrency: string
  /** Overlay live quote prices on the statement holdings. */
  liveQuotes: boolean
  /** How often to re-price from the quote feed (no IBKR call), minutes. */
  quoteRefreshMinutes: number
  /** Blur monetary amounts across the UI (percentages stay visible). */
  privacyMode: boolean
  /**
   * Fetch per-holding screening signals (moving averages, RSI, 52-week range,
   * earnings / ex-div countdown, news headlines) from Yahoo Finance. Sends your
   * ticker symbols only, on its own slow timer. Off by default.
   */
  signalsEnabled: boolean
  /** How often to refresh signals, minutes (own timer, no IBKR call). */
  signalsRefreshMinutes: number
}

export interface Meta {
  /** ISO timestamp of the last successful fetch. */
  lastFetchAt?: string
  /** ISO timestamp of the last fetch attempt (success or failure). */
  lastAttemptAt?: string
  /** Human-readable message from the last failure, cleared on success. */
  lastError?: string
  /** Machine-readable code from the last failure. */
  lastErrorCode?: string
  /** ISO timestamp of the last successful quote overlay. */
  lastQuoteAt?: string
  /** First note from the last quote overlay (missing symbols / FX / errors). */
  quoteNote?: string
}

export const MIN_REFRESH_MINUTES = 15
export const DEFAULT_REFRESH_MINUTES = 60
export const MIN_QUOTE_REFRESH_MINUTES = 5
export const DEFAULT_QUOTE_REFRESH_MINUTES = 15
export const MIN_SIGNALS_REFRESH_MINUTES = 60
export const DEFAULT_SIGNALS_REFRESH_MINUTES = 240
/** IBKR throttles regeneration of the same query; stay well clear. */
export const MANUAL_REFRESH_COOLDOWN_MS = 5 * 60 * 1000
export const POSITION_HISTORY_MAX_DAYS = 730

const DEFAULT_SETTINGS: Settings = {
  token: '',
  queryId: '',
  refreshMinutes: DEFAULT_REFRESH_MINUTES,
  baseCurrency: '',
  liveQuotes: false,
  quoteRefreshMinutes: DEFAULT_QUOTE_REFRESH_MINUTES,
  privacyMode: false,
  signalsEnabled: false,
  signalsRefreshMinutes: DEFAULT_SIGNALS_REFRESH_MINUTES,
}

/**
 * Compact snapshot for the Android home-screen widget. Written to the same
 * key/value store the widget reads (Capacitor Preferences → `CapacitorStorage`
 * SharedPreferences, key `widget`). Kept small and flat for easy Kotlin parsing.
 */
export interface WidgetPosition {
  symbol: string
  nativeCurrency: string
  markPrice: number
  /** Intraday % move vs prior close (fraction), live only. */
  dayChangePct: number | null
  /** This position's day P/L in base currency, live only. */
  dayChange: number | null
  /** Portfolio weight 0..1. */
  weight: number
  live: boolean
}

export interface WidgetSnapshot {
  netLiq: number
  dayChange: number | null
  dayChangePct: number | null
  unrealizedPnl: number
  currency: string
  asOf: string
  fetchedAt: string
  pricingMode: 'statement' | 'live'
  returnPct: number | null
  returnAmount: number | null
  /** Positions sorted by weight desc (capped). */
  positions: WidgetPosition[]
}

type StorageShape = {
  settings: Settings
  meta: Meta
  /** Raw statement snapshot from the Flex provider (EOD, pre-quote-overlay). */
  statement: PortfolioSnapshot | null
  /** What the UI shows: `statement`, optionally re-priced with live quotes. */
  latest: PortfolioSnapshot | null
  navHistory: NavPoint[]
  /** Dated external flows accumulated across statements. */
  flowHistory: FlowPoint[]
  positionHistory: PositionHistory
  widget: WidgetSnapshot | null
  /** Manual fair-value targets, keyed by IBKR symbol (native currency). */
  signalTargets: Record<string, number>
}

async function get<K extends keyof StorageShape>(
  key: K,
  fallback: StorageShape[K],
): Promise<StorageShape[K]> {
  const raw = await getKvLocal().get(key)
  return (raw[key] as StorageShape[K] | undefined) ?? fallback
}

async function set<K extends keyof StorageShape>(key: K, value: StorageShape[K]): Promise<void> {
  await getKvLocal().set({ [key]: value })
}

async function setMany(items: Partial<StorageShape>): Promise<void> {
  await getKvLocal().set(items as Record<string, unknown>)
}

// ---- Settings -------------------------------------------------------------

export async function getSettings(): Promise<Settings> {
  return { ...DEFAULT_SETTINGS, ...(await get('settings', DEFAULT_SETTINGS)) }
}

export async function updateSettings(patch: Partial<Settings>): Promise<Settings> {
  const next = { ...(await getSettings()), ...patch }
  if (next.refreshMinutes < MIN_REFRESH_MINUTES) next.refreshMinutes = MIN_REFRESH_MINUTES
  if (next.quoteRefreshMinutes < MIN_QUOTE_REFRESH_MINUTES) {
    next.quoteRefreshMinutes = MIN_QUOTE_REFRESH_MINUTES
  }
  if (next.signalsRefreshMinutes < MIN_SIGNALS_REFRESH_MINUTES) {
    next.signalsRefreshMinutes = MIN_SIGNALS_REFRESH_MINUTES
  }
  await set('settings', next)
  return next
}

export async function isConfigured(): Promise<boolean> {
  const s = await getSettings()
  return s.token.trim().length > 0 && s.queryId.trim().length > 0
}

// ---- Meta ---------------------------------------------------------------

export async function getMeta(): Promise<Meta> {
  return get('meta', {})
}

export async function updateMeta(patch: Partial<Meta>): Promise<Meta> {
  const next = { ...(await getMeta()), ...patch }
  await set('meta', next)
  return next
}

// ---- Portfolio data ---------------------------------------------------------

export async function getLatest(): Promise<PortfolioSnapshot | null> {
  return get('latest', null)
}

export async function getStatement(): Promise<PortfolioSnapshot | null> {
  return get('statement', null)
}

export async function setLatest(snapshot: PortfolioSnapshot): Promise<void> {
  await set('latest', snapshot)
}

export async function getNavHistory(): Promise<NavPoint[]> {
  return get('navHistory', [])
}

export async function getFlowHistory(): Promise<FlowPoint[]> {
  return get('flowHistory', [])
}

/** Merge dated flows, newest statement wins per date, sorted ascending. */
export function mergeFlows(existing: FlowPoint[], incoming: FlowPoint[]): FlowPoint[] {
  const byDate = new Map<string, number>()
  for (const f of existing) byDate.set(f.date, f.amount)
  for (const f of incoming) byDate.set(f.date, f.amount)
  return [...byDate.entries()]
    .map(([date, amount]) => ({ date, amount }))
    .filter((f) => Math.abs(f.amount) > 0.005)
    .sort((a, b) => a.date.localeCompare(b.date))
}

export async function getPositionHistory(): Promise<PositionHistory> {
  return get('positionHistory', {})
}

/** Merge two NAV series, de-duplicating by date (new values win), sorted ascending. */
export function mergeNavHistory(existing: NavPoint[], incoming: NavPoint[]): NavPoint[] {
  const byDate = new Map<string, number>()
  for (const p of existing) byDate.set(p.date, p.value)
  for (const p of incoming) byDate.set(p.date, p.value)
  return [...byDate.entries()]
    .map(([date, value]) => ({ date, value }))
    .sort((a, b) => a.date.localeCompare(b.date))
}

function trimPositionHistory(history: PositionHistory): PositionHistory {
  const dates = Object.keys(history).sort()
  if (dates.length <= POSITION_HISTORY_MAX_DAYS) return history
  const keep = new Set(dates.slice(dates.length - POSITION_HISTORY_MAX_DAYS))
  const trimmed: PositionHistory = {}
  for (const d of dates) if (keep.has(d)) trimmed[d] = history[d]
  return trimmed
}

/**
 * Persist a freshly fetched **statement** (Flex, end-of-day):
 *  - store it as both `statement` and `latest` (a later quote overlay replaces `latest`)
 *  - merge the account NAV series
 *  - record the position-level snapshot keyed by the statement's report date
 */
export async function applyStatement(
  data: PortfolioData,
  providerId: string,
): Promise<PortfolioSnapshot> {
  const snapshot: PortfolioSnapshot = {
    ...data,
    fetchedAt: new Date().toISOString(),
    providerId,
  }

  const navHistory = mergeNavHistory(await getNavHistory(), data.navHistory)
  const flowHistory = mergeFlows(await getFlowHistory(), data.flows)

  const positionHistory = { ...(await getPositionHistory()) }
  positionHistory[data.account.asOf] = data.positions.map<PositionHistoryEntry>((p) => ({
    symbol: p.symbol,
    quantity: p.quantity,
    marketValue: p.marketValue,
    unrealizedPnl: p.unrealizedPnl,
  }))

  await setMany({
    statement: snapshot,
    latest: snapshot,
    navHistory,
    flowHistory,
    positionHistory: trimPositionHistory(positionHistory),
  })

  return snapshot
}

/**
 * Persist a quote-overlaid view as `latest` (does not touch `statement`).
 * Optionally pins today's live value onto the NAV chart.
 */
export async function applyLatest(
  data: PortfolioData,
  providerId: string,
  liveNavPoint?: NavPoint,
): Promise<PortfolioSnapshot> {
  const snapshot: PortfolioSnapshot = {
    ...data,
    fetchedAt: new Date().toISOString(),
    providerId,
  }
  const patch: Partial<StorageShape> = { latest: snapshot }
  if (liveNavPoint) {
    patch.navHistory = mergeNavHistory(await getNavHistory(), [liveNavPoint])
  }
  await setMany(patch)
  return snapshot
}

// ---- Widget snapshot --------------------------------------------------

export async function setWidgetSnapshot(w: WidgetSnapshot): Promise<void> {
  await set('widget', w)
}

// ---- Signal targets --------------------------------------------------

export async function getSignalTargets(): Promise<Record<string, number>> {
  return get('signalTargets', {})
}

/** Set (or clear, with `null`) the manual fair-value target for one symbol. */
export async function setSignalTarget(symbol: string, target: number | null): Promise<Record<string, number>> {
  const next = { ...(await getSignalTargets()) }
  if (target == null || !Number.isFinite(target) || target <= 0) delete next[symbol]
  else next[symbol] = target
  await set('signalTargets', next)
  return next
}

// ---- Change subscription (for UI) ----------------------------------------

export type StorageListener = (changed: Partial<StorageShape>) => void

export function onStorageChange(listener: StorageListener): () => void {
  return getKvLocal().subscribe((changes: Record<string, KvChange>) => {
    const mapped: Partial<StorageShape> = {}
    for (const [k, v] of Object.entries(changes)) {
      ;(mapped as Record<string, unknown>)[k] = v.newValue
    }
    listener(mapped)
  })
}

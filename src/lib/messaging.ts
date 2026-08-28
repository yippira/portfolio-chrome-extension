/** Typed runtime messaging contract between UI pages and the service worker. */

import type { Meta, Settings } from './storage'
import type { PortfolioSnapshot, NavPoint, FlowPoint, PositionHistory } from './models'
import type { ProviderErrorCode } from './providers/types'
import type { BenchmarkSeries } from './quotes/benchmarks'

export interface PortfolioState {
  configured: boolean
  latest: PortfolioSnapshot | null
  navHistory: NavPoint[]
  flowHistory: FlowPoint[]
  positionHistory: PositionHistory
  meta: Meta
  settings: Settings
  /** Whether a manual refresh is allowed right now (cooldown elapsed). */
  canRefresh: boolean
  /** ms remaining on the manual-refresh cooldown, 0 when ready. */
  refreshCooldownMs: number
}

export interface TestConnectionResult {
  ok: boolean
  accountId?: string
  positionCount?: number
  asOf?: string
  errorCode?: ProviderErrorCode
  error?: string
}

export interface RefreshResult {
  ok: boolean
  errorCode?: ProviderErrorCode
  error?: string
}

export interface BenchmarksResult {
  ok: boolean
  data: Record<string, BenchmarkSeries>
  error?: string
}

export type Request =
  | { type: 'GET_STATE' }
  | { type: 'REFRESH'; force?: boolean }
  | { type: 'REFRESH_QUOTES' }
  | { type: 'GET_BENCHMARKS'; symbols?: string[] }
  | { type: 'TEST_CONNECTION'; token: string; queryId: string }

export type ResponseFor<R extends Request> = R extends { type: 'GET_STATE' }
  ? PortfolioState
  : R extends { type: 'REFRESH' }
    ? RefreshResult
    : R extends { type: 'REFRESH_QUOTES' }
      ? RefreshResult
      : R extends { type: 'GET_BENCHMARKS' }
        ? BenchmarksResult
        : R extends { type: 'TEST_CONNECTION' }
          ? TestConnectionResult
          : never

export type MessageTransport = <R extends Request>(req: R) => Promise<ResponseFor<R>>

/** Extension default: round-trip to the background service worker. */
const chromeTransport: MessageTransport = async (req) =>
  (await chrome.runtime.sendMessage(req)) as ResponseFor<typeof req>

let transport: MessageTransport = chromeTransport

/** The mobile build calls this at startup to route messages to the in-process engine. */
export function configureMessaging(t: MessageTransport): void {
  transport = t
}

export async function sendMessage<R extends Request>(req: R): Promise<ResponseFor<R>> {
  return transport(req)
}

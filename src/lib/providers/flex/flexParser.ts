/**
 * Parse a Flex `<FlexQueryResponse>` (Activity statement) into normalized models.
 *
 * Flex quirks handled here:
 *  - dates are `YYYYMMDD`
 *  - numbers arrive as strings (empty string = absent)
 *  - repeated elements are objects when there is only one, arrays otherwise
 *  - position rows may include per-lot detail; we keep only SUMMARY rows
 */

import { XMLParser } from 'fast-xml-parser'
import type {
  AccountSummary,
  AssetClass,
  FlowPoint,
  NavChange,
  NavPoint,
  PortfolioData,
  Position,
} from '../../models'
import { ProviderError } from '../types'

const REPEATED = new Set([
  'FlexStatement',
  'OpenPosition',
  'EquitySummaryByReportDateInBase',
  'CashReportCurrency',
  'CashTransaction',
  'ChangeInNAV',
  'Trade',
])

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '',
  parseAttributeValue: false,
  trimValues: true,
  isArray: (name) => REPEATED.has(name),
})

type El = Record<string, unknown>

function toArray<T>(v: T | T[] | undefined | null): T[] {
  if (v == null) return []
  return Array.isArray(v) ? v : [v]
}

/**
 * Collect every value stored under `key` anywhere in the parsed tree.
 * IBKR nests the same section differently across statement styles / section
 * names (e.g. "Equity Summary in Base" vs "Net Asset Value (NAV) in Base"),
 * so we search by leaf element name rather than a fixed path.
 */
function deepCollect(node: unknown, key: string, out: El[] = []): El[] {
  if (node == null || typeof node !== 'object') return out
  if (Array.isArray(node)) {
    for (const item of node) deepCollect(item, key, out)
    return out
  }
  for (const [k, v] of Object.entries(node as El)) {
    if (k === key) {
      for (const item of toArray(v as El | El[])) {
        if (item && typeof item === 'object') out.push(item)
      }
    } else {
      deepCollect(v, key, out)
    }
  }
  return out
}

function num(v: unknown): number {
  if (v == null || v === '') return 0
  const n = typeof v === 'number' ? v : parseFloat(String(v).replace(/,/g, ''))
  return Number.isFinite(n) ? n : 0
}

/** `20260828` -> `2026-08-28`. Passes through values already ISO. */
function flexDateToIso(v: unknown): string {
  if (v == null) return ''
  const s = String(v).trim()
  if (!s) return ''
  const compact = /^(\d{4})(\d{2})(\d{2})$/.exec(s)
  if (compact) return `${compact[1]}-${compact[2]}-${compact[3]}`
  const dashed = /^(\d{4})-(\d{2})-(\d{2})/.exec(s)
  if (dashed) return `${dashed[1]}-${dashed[2]}-${dashed[3]}`
  return s
}

function mapAssetClass(raw: unknown): AssetClass {
  const s = String(raw ?? '').toUpperCase()
  if (s === 'STK') return 'STK'
  if (s === 'ETF') return 'ETF'
  if (s === 'OPT' || s === 'IOPT' || s === 'FOP') return 'OPT'
  if (s === 'FUT') return 'FUT'
  if (s === 'BOND' || s === 'BILL') return 'BOND'
  if (s === 'FUND') return 'FUND'
  if (s === 'CASH') return 'CASH'
  if (s === 'CRYPTO') return 'CRYPTO'
  return 'OTHER'
}

function parsePositions(stmt: El, baseCurrency: string, asOf: string): Position[] {
  const priceAsOf = `${asOf}T00:00:00.000Z`
  const container = stmt.OpenPositions as El | undefined
  const rows = toArray<El>(container?.OpenPosition as El | El[] | undefined).filter((r) => {
    const lod = String(r.levelOfDetail ?? '').toUpperCase()
    return lod === '' || lod === 'SUMMARY'
  })

  const raw = rows.map((r) => {
    const nativeCurrency = String(r.currency ?? baseCurrency)
    // fxRateToBase converts native-currency amounts into the account base currency.
    // Missing/zero => assume 1 (correct for same-currency; best effort otherwise).
    const fx = num(r.fxRateToBase) > 0 ? num(r.fxRateToBase) : 1

    const quantity = num(r.position)
    const markPrice = num(r.markPrice)
    const multiplier = num(r.multiplier) || 1

    const mvNative =
      r.positionValue != null && r.positionValue !== ''
        ? num(r.positionValue)
        : quantity * markPrice * multiplier
    const cbNative =
      r.costBasisMoney != null && r.costBasisMoney !== ''
        ? num(r.costBasisMoney)
        : num(r.costBasisPrice) * quantity * multiplier
    const pnlNative =
      r.fifoPnlUnrealized != null && r.fifoPnlUnrealized !== ''
        ? num(r.fifoPnlUnrealized)
        : mvNative - cbNative

    const avgCost =
      quantity !== 0 ? cbNative / (quantity * multiplier) : num(r.costBasisPrice)

    const marketValue = mvNative * fx
    const costBasis = cbNative * fx
    const unrealizedPnl = pnlNative * fx

    return {
      symbol: String(r.symbol ?? r.ticker ?? '—'),
      description: String(r.description ?? ''),
      assetClass: mapAssetClass(r.assetCategory),
      nativeCurrency,
      fxRateToBase: fx,
      multiplier,
      listingExchange: String(r.listingExchange ?? r.exchange ?? ''),
      quantity,
      markPrice,
      avgCost,
      marketValue,
      costBasis,
      unrealizedPnl,
      unrealizedPnlPct: costBasis !== 0 ? unrealizedPnl / Math.abs(costBasis) : 0,
      portfolioWeight: 0,
      priceSource: 'statement' as const,
      priceAsOf,
    } satisfies Position
  })

  const totalAbs = raw.reduce((sum, p) => sum + Math.abs(p.marketValue), 0)
  for (const p of raw) p.portfolioWeight = totalAbs !== 0 ? p.marketValue / totalAbs : 0

  return raw.sort((a, b) => Math.abs(b.marketValue) - Math.abs(a.marketValue))
}

/** Dated external flows (deposits +, withdrawals −) in base currency. */
function parseFlows(stmt: El): FlowPoint[] {
  const rows = deepCollect(stmt, 'CashTransaction').filter((r) => {
    const t = String(r.type ?? '').toLowerCase()
    return t.includes('deposit') || t.includes('withdrawal')
  })
  const byDate = new Map<string, number>()
  for (const r of rows) {
    const date = flexDateToIso(r.reportDate ?? r.dateTime ?? r.settleDate)
    if (date.length !== 10) continue
    const fx = num(r.fxRateToBase) > 0 ? num(r.fxRateToBase) : 1
    byDate.set(date, (byDate.get(date) ?? 0) + num(r.amount) * fx)
  }
  return [...byDate.entries()]
    .map(([date, amount]) => ({ date, amount }))
    .filter((f) => Math.abs(f.amount) > 0.005)
    .sort((a, b) => a.date.localeCompare(b.date))
}

/** Period NAV attribution from <ChangeInNAV>. */
function parseNavChange(stmt: El): NavChange | undefined {
  const rows = deepCollect(stmt, 'ChangeInNAV')
  const row = rows.at(-1)
  if (!row) return undefined
  const externalFlows =
    num(row.depositsWithdrawals) +
    num(row.internalCashTransfers) +
    num(row.assetTransfers) +
    num(row.transfers)
  const twrRaw = row.twr
  const twr =
    twrRaw != null && twrRaw !== '' && Number.isFinite(num(twrRaw)) ? num(twrRaw) / 100 : undefined
  return {
    from: flexDateToIso(row.fromDate),
    to: flexDateToIso(row.toDate),
    startingValue: num(row.startingValue),
    endingValue: num(row.endingValue),
    externalFlows,
    twr,
  }
}

/** Cash in the account base currency, from the Cash Report's BASE_SUMMARY row. */
function parseCashBase(stmt: El): number | undefined {
  const container = stmt.CashReport as El | undefined
  const rows = toArray<El>(container?.CashReportCurrency as El | El[] | undefined)
  const base =
    rows.find((r) => String(r.currency).toUpperCase() === 'BASE_SUMMARY') ??
    rows.find((r) => r.currency === 'BASE')
  if (!base) return undefined
  const v = base.endingCash ?? base.endingSettledCash ?? base.slbNetCash
  return v != null && v !== '' ? num(v) : undefined
}

/** Daily equity-summary rows, wherever IBKR nested them. */
function navSummaryRows(stmt: El): El[] {
  const rows = deepCollect(stmt, 'EquitySummaryByReportDateInBase')
  // Keep only rows that actually carry a date + a total-like value.
  return rows.filter((r) => {
    const d = flexDateToIso(r.reportDate ?? r.date ?? r.fromDate)
    return d.length === 10 && (r.total != null || r.netAssetValue != null || r.endingValue != null)
  })
}

function rowDate(r: El): string {
  return flexDateToIso(r.reportDate ?? r.date ?? r.fromDate)
}
function rowTotal(r: El): number {
  return num(r.total ?? r.netAssetValue ?? r.endingValue)
}

function parseNavHistory(stmt: El): NavPoint[] {
  const points = navSummaryRows(stmt)
    .map((r) => ({ date: rowDate(r), value: rowTotal(r) }))
    .filter((p) => p.date && Number.isFinite(p.value) && p.value !== 0)

  // De-dup by date, last wins.
  const byDate = new Map<string, number>()
  for (const p of points) byDate.set(p.date, p.value)
  return [...byDate.entries()]
    .map(([date, value]) => ({ date, value }))
    .sort((a, b) => a.date.localeCompare(b.date))
}

function statementAsOf(stmt: El, navHistory: NavPoint[]): string {
  const rows = navSummaryRows(stmt)
    .slice()
    .sort((a, b) => rowDate(a).localeCompare(rowDate(b)))
  return (
    (rows.at(-1) && rowDate(rows.at(-1)!)) ||
    navHistory.at(-1)?.date ||
    flexDateToIso(stmt.toDate) ||
    new Date().toISOString().slice(0, 10)
  )
}

function parseAccountSummary(
  stmt: El,
  positions: Position[],
  asOf: string,
  baseCurrency: string,
  currencyKnown: boolean,
): AccountSummary {
  const info = (stmt.AccountInformation as El | undefined) ?? {}
  const accountId = String(stmt.accountId ?? info.accountId ?? 'unknown')

  const summaryRows = navSummaryRows(stmt)
    .slice()
    .sort((a, b) => rowDate(a).localeCompare(rowDate(b)))

  const last = summaryRows.at(-1)
  const prev = summaryRows.at(-2)

  // All position amounts are already in base currency.
  const securitiesValueFromPositions = positions.reduce((s, p) => s + p.marketValue, 0)
  const cashBase = parseCashBase(stmt)

  const hasSummary = last != null
  const cash = last && last.cash != null ? num(last.cash) : (cashBase ?? 0)
  const netLiquidation = last ? rowTotal(last) : securitiesValueFromPositions + cash
  const securitiesValue = last
    ? rowTotal(last) - cash
    : securitiesValueFromPositions

  let dayChange: number | undefined
  let dayChangePct: number | undefined
  if (last && prev) {
    const a = rowTotal(prev)
    const b = rowTotal(last)
    dayChange = b - a
    dayChangePct = a !== 0 ? (b - a) / a : undefined
  }

  return {
    asOf,
    accountId,
    currency: baseCurrency,
    currencyKnown,
    derived: !hasSummary,
    netLiquidation,
    cash,
    securitiesValue,
    unrealizedPnl: positions.reduce((s, p) => s + p.unrealizedPnl, 0),
    dayChange,
    dayChangePct,
  }
}

export interface ParseOptions {
  /** Force the base currency label instead of reading Account Information. */
  baseCurrencyOverride?: string
}

export function parseFlexStatement(xml: string, opts: ParseOptions = {}): PortfolioData {
  let doc: El
  try {
    doc = parser.parse(xml) as El
  } catch (err) {
    throw new ProviderError('PARSE', `Could not parse Flex XML: ${(err as Error).message}`)
  }

  const response = doc.FlexQueryResponse as El | undefined
  const statements = response?.FlexStatements as El | undefined
  const list = toArray<El>(statements?.FlexStatement as El | El[] | undefined)

  if (list.length === 0) {
    // Surface IBKR's own error envelope if that is what came back.
    const env = doc.FlexStatementResponse as El | undefined
    if (env?.ErrorMessage) {
      throw new ProviderError('PARSE', `IBKR Flex: ${String(env.ErrorMessage)}`)
    }
    throw new ProviderError('EMPTY', 'The Flex statement contained no account data. Check the query configuration.')
  }

  const stmt = list[0]
  const override = opts.baseCurrencyOverride?.trim()
  const detected = String((stmt.AccountInformation as El | undefined)?.currency ?? '').trim()
  const baseCurrency = (override || detected || 'USD').toUpperCase()
  const currencyKnown = Boolean(override || detected)

  const navHistory = parseNavHistory(stmt)
  const asOf = statementAsOf(stmt, navHistory)
  const positions = parsePositions(stmt, baseCurrency, asOf)
  const account = parseAccountSummary(stmt, positions, asOf, baseCurrency, currencyKnown)
  const flows = parseFlows(stmt)
  const navChange = parseNavChange(stmt)

  if (positions.length === 0 && navHistory.length === 0) {
    throw new ProviderError(
      'EMPTY',
      'No positions or NAV history found. Enable "Open Positions" and "Net Asset Value (NAV) in Base" on the Flex query.',
    )
  }

  return {
    account,
    positions,
    navHistory,
    flows,
    navChange,
    pricing: {
      mode: 'statement',
      asOf: `${asOf}T00:00:00.000Z`,
      livePriced: 0,
      total: positions.length,
      notes: [],
    },
  }
}

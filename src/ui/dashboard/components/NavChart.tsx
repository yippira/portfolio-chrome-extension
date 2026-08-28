import { useMemo, useState } from 'react'
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import type { FlowPoint, NavChange, NavPoint } from '../../../lib/models'
import { formatCurrency, formatDate, formatPercent, pnlSign } from '../../../lib/format'
import { computeGrowthSeries, flowsSince } from '../../../lib/returns'

const RANGES = [
  { key: '1M', days: 31 },
  { key: '3M', days: 92 },
  { key: '6M', days: 183 },
  { key: '1Y', days: 366 },
  { key: 'All', days: Infinity },
] as const

type RangeKey = (typeof RANGES)[number]['key']
type Mode = 'value' | 'return'

interface TooltipLike {
  active?: boolean
  payload?: Array<{ value?: number | string; payload?: { date?: string } }>
}

function ChartTooltip({
  fmt,
  ...props
}: { fmt: (v: number) => string } & TooltipLike) {
  const p = props.payload?.[0]
  if (!props.active || !p) return null
  return (
    <div className="tooltip">
      <div className="t-date">{formatDate(String(p.payload?.date ?? ''))}</div>
      <div className="mono">{fmt(Number(p.value))}</div>
    </div>
  )
}

function cutoffFor(range: RangeKey): number {
  const days = RANGES.find((r) => r.key === range)?.days ?? Infinity
  return Number.isFinite(days) ? Date.now() - days * 86_400_000 : 0
}

export function NavChart({
  navHistory,
  flowHistory,
  navChange,
  currency,
  hidden = false,
}: {
  navHistory: NavPoint[]
  flowHistory: FlowPoint[]
  navChange?: NavChange
  currency: string
  hidden?: boolean
}) {
  const [range, setRange] = useState<RangeKey>('1Y')
  const [mode, setMode] = useState<Mode>('value')

  const growth = useMemo(
    () => computeGrowthSeries(navHistory, flowHistory),
    [navHistory, flowHistory],
  )

  const inRange = <T extends { date: string }>(rows: T[]) => {
    const cutoff = cutoffFor(range)
    return cutoff === 0
      ? rows
      : rows.filter((p) => new Date(`${p.date}T00:00:00`).getTime() >= cutoff)
  }

  const valueData = useMemo(() => inRange(navHistory), [navHistory, range])

  const returnData = useMemo(() => {
    const rows = inRange(growth)
    if (rows.length < 2) return []
    const base = rows[0].value || 1
    return rows.map((p) => ({ date: p.date, value: p.value / base - 1 }))
  }, [growth, range])

  const sinceIso = valueData[0]?.date
  const netFlow = useMemo(
    () => flowsSince(flowHistory, sinceIso),
    [flowHistory, sinceIso],
  )

  const valueChange = useMemo(() => {
    if (valueData.length < 2) return null
    const first = valueData[0].value
    const last = valueData[valueData.length - 1].value
    return { abs: last - first, pct: first !== 0 ? (last - first) / first : 0 }
  }, [valueData])

  const trueReturn = returnData.length ? returnData[returnData.length - 1].value : null

  const hasFlowData = flowHistory.length > 0
  const flowsExistButUndated =
    !hasFlowData && !!navChange && Math.abs(navChange.externalFlows) > 1

  if (navHistory.length < 2) {
    return (
      <div className="card chart-card">
        <div className="chart-head">
          <h3 style={{ fontSize: 15 }}>Portfolio value</h3>
        </div>
        <p className="muted" style={{ fontSize: 14 }}>
          Not enough history yet. The chart fills in as the extension collects daily
          statements (and from any NAV history your Flex query returns).
        </p>
      </div>
    )
  }

  const showReturn = mode === 'return'
  const headline = showReturn ? trueReturn : valueChange?.pct ?? null
  const sign = pnlSign(headline ?? 0)
  const stroke = sign === 'neg' ? 'var(--neg)' : 'var(--accent)'

  return (
    <div className="card chart-card">
      <div className="chart-head">
        <div>
          <h3 style={{ fontSize: 15 }}>{showReturn ? 'Investment return' : 'Portfolio value'}</h3>
          <div className={sign} style={{ fontSize: 13, marginTop: 2 }}>
            {showReturn ? (
              <>
                {trueReturn != null ? formatPercent(trueReturn, { signed: true }) : '—'}
                <span className="faint"> · after deposits · {range}</span>
              </>
            ) : (
              <>
                {valueChange && (
                  <>
                    <span className="blurable">
                      {formatCurrency(valueChange.abs, currency, { signed: true })}
                    </span>{' '}
                    <span className="faint">
                      ({formatPercent(valueChange.pct, { signed: true })})
                    </span>
                  </>
                )}
                {Math.abs(netFlow) > 1 && (
                  <span className="faint">
                    {' '}
                    · incl. net{' '}
                    {netFlow >= 0 ? 'deposits ' : 'withdrawals '}
                    <span className="blurable">
                      {formatCurrency(Math.abs(netFlow), currency)}
                    </span>
                  </span>
                )}
                <span className="faint"> · {range}</span>
              </>
            )}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <div className="range-toggle" role="group" aria-label="Chart mode">
            <button className={mode === 'value' ? 'active' : ''} onClick={() => setMode('value')}>
              Value
            </button>
            <button className={mode === 'return' ? 'active' : ''} onClick={() => setMode('return')}>
              Return
            </button>
          </div>
          <div className="range-toggle" role="group" aria-label="Chart range">
            {RANGES.map((r) => (
              <button
                key={r.key}
                className={r.key === range ? 'active' : ''}
                onClick={() => setRange(r.key)}
              >
                {r.key}
              </button>
            ))}
          </div>
        </div>
      </div>

      {showReturn && flowsExistButUndated && (
        <p className="faint" style={{ fontSize: 12, margin: '4px 0 0' }}>
          Deposits detected but not dated — add the <strong>Cash Transactions</strong>{' '}
          section to your Flex query for an accurate return curve.
        </p>
      )}

      <div style={{ width: '100%', height: 280, marginTop: 6 }}>
        <ResponsiveContainer>
          <AreaChart
            data={showReturn ? returnData : valueData}
            margin={{ top: 8, right: 8, bottom: 0, left: 8 }}
          >
            <defs>
              <linearGradient id="navFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={stroke} stopOpacity={0.28} />
                <stop offset="100%" stopColor={stroke} stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke="var(--border)" vertical={false} />
            <XAxis
              dataKey="date"
              tick={{ fontSize: 11, fill: 'var(--text-faint)' }}
              tickLine={false}
              axisLine={{ stroke: 'var(--border)' }}
              minTickGap={40}
              tickFormatter={(d: string) => formatDate(d).replace(/,.*/, '')}
            />
            <YAxis
              width={showReturn ? 48 : hidden ? 24 : 72}
              tick={{ fontSize: 11, fill: 'var(--text-faint)' }}
              tickLine={false}
              axisLine={false}
              domain={['auto', 'auto']}
              tickFormatter={(v: number) =>
                showReturn
                  ? formatPercent(v)
                  : hidden
                    ? ''
                    : formatCurrency(v, currency, { compact: true })
              }
            />
            {showReturn && <ReferenceLine y={0} stroke="var(--border-strong)" />}
            <Tooltip
              content={
                <ChartTooltip
                  fmt={(v) =>
                    showReturn
                      ? formatPercent(v, { signed: true })
                      : hidden
                        ? '••••••'
                        : formatCurrency(v, currency)
                  }
                />
              }
            />
            <Area
              type="monotone"
              dataKey="value"
              stroke={stroke}
              strokeWidth={2}
              fill="url(#navFill)"
              isAnimationActive={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
}

import { Fragment, useMemo, useState, type ReactNode } from 'react'
import type { Position } from '../../../lib/models'
import type { HoldingSignal } from '../../../lib/signals/types'
import { formatCurrency, formatNumber, formatPercent, pnlSign } from '../../../lib/format'
import { SignalGlyphs } from './SignalGlyphs'
import { SignalDetail } from './SignalDetail'

type SortKey =
  | 'symbol'
  | 'quantity'
  | 'markPrice'
  | 'dayChangePct'
  | 'dayChange'
  | 'marketValue'
  | 'avgCost'
  | 'unrealizedPnl'
  | 'unrealizedPnlPct'
  | 'portfolioWeight'

/** Default left-to-right order. */
const COLUMN_ORDER: SortKey[] = [
  'symbol',
  'quantity',
  'markPrice',
  'dayChangePct',
  'dayChange',
  'marketValue',
  'avgCost',
  'unrealizedPnl',
  'unrealizedPnlPct',
  'portfolioWeight',
]

const daySign = (p: Position) => (p.dayChangePct != null ? pnlSign(p.dayChangePct) : '')
const plSign = (p: Position) => pnlSign(p.unrealizedPnl)
const DASH = <span className="faint">—</span>

interface RenderCtx {
  currency: string
  maxWeight: number
  /** Card layout: use short/compact number formats so values don't get clipped. */
  compact: boolean
}

interface CellDef {
  label: string
  cls?: (p: Position) => string
  render: (p: Position, ctx: RenderCtx) => ReactNode
}

function symbolNode(p: Position): ReactNode {
  const linkable = p.assetClass === 'STK' || p.assetClass === 'ETF'
  const text = linkable ? (
    <a
      href={`https://www.qualtrim.com/app/insights/${encodeURIComponent(p.symbol.split(/\s/)[0])}`}
      target="_blank"
      rel="noopener noreferrer"
      title="Open in Qualtrim"
    >
      {p.symbol}
    </a>
  ) : (
    p.symbol
  )
  return (
    <span className="sym">
      {text}
      {p.description && <span className="desc">{p.description}</span>}
    </span>
  )
}

const CELLS: Record<SortKey, CellDef> = {
  symbol: { label: 'Symbol', render: (p) => symbolNode(p) },
  quantity: {
    label: 'Qty',
    render: (p, c) => (
      <span className="blurable">{formatNumber(p.quantity, c.compact ? 2 : 4)}</span>
    ),
  },
  markPrice: {
    label: 'Mark',
    cls: daySign,
    render: (p) => (
      <>
        {p.priceSource === 'live' && <span className="live-dot" />}
        {formatCurrency(p.markPrice, p.nativeCurrency)}
      </>
    ),
  },
  dayChangePct: {
    label: 'Day %',
    cls: daySign,
    render: (p) => (p.dayChangePct != null ? formatPercent(p.dayChangePct, { signed: true }) : DASH),
  },
  dayChange: {
    label: 'Day P/L',
    cls: daySign,
    render: (p, c) =>
      p.dayChange != null ? (
        <span className="blurable">
          {formatCurrency(p.dayChange, c.currency, { signed: true, compact: c.compact })}
        </span>
      ) : (
        DASH
      ),
  },
  marketValue: {
    label: 'Mkt value',
    render: (p, c) => (
      <span className="blurable">
        {formatCurrency(p.marketValue, c.currency, { compact: c.compact })}
      </span>
    ),
  },
  avgCost: {
    label: 'Avg cost',
    render: (p) => <span className="blurable">{formatCurrency(p.avgCost, p.nativeCurrency)}</span>,
  },
  unrealizedPnl: {
    label: 'Unrl P/L',
    cls: plSign,
    render: (p, c) => (
      <span className="blurable">
        {formatCurrency(p.unrealizedPnl, c.currency, { signed: true, compact: c.compact })}
      </span>
    ),
  },
  unrealizedPnlPct: {
    label: 'Unrl %',
    cls: plSign,
    render: (p) => formatPercent(p.unrealizedPnlPct, { signed: true }),
  },
  portfolioWeight: {
    label: 'Weight',
    render: (p, c) => (
      <span className="weight-cell mono">
        {formatPercent(p.portfolioWeight)}
        <span className="weight-bar">
          <span style={{ width: `${(Math.abs(p.portfolioWeight) / c.maxWeight) * 100}%` }} />
        </span>
      </span>
    ),
  },
}

function useSorted(positions: Position[]) {
  const [sortKey, setSortKey] = useState<SortKey>('marketValue')
  const [dir, setDir] = useState<'asc' | 'desc'>('desc')

  const sorted = useMemo(() => {
    const rows = [...positions]
    rows.sort((a, b) => {
      const av = a[sortKey]
      const bv = b[sortKey]
      if (typeof av === 'string' && typeof bv === 'string') {
        return dir === 'asc' ? av.localeCompare(bv) : bv.localeCompare(av)
      }
      const an = av == null ? null : Number(av)
      const bn = bv == null ? null : Number(bv)
      if (an == null && bn == null) return 0
      if (an == null) return 1
      if (bn == null) return -1
      return dir === 'asc' ? an - bn : bn - an
    })
    return rows
  }, [positions, sortKey, dir])

  function toggleSort(key: SortKey) {
    if (key === sortKey) setDir((d) => (d === 'asc' ? 'desc' : 'asc'))
    else {
      setSortKey(key)
      setDir(key === 'symbol' ? 'asc' : 'desc')
    }
  }

  return { sorted, sortKey, setSortKey, dir, setDir, toggleSort }
}

export function PositionsTable({
  positions,
  currency,
  layout = 'table',
  signals,
  onSetTarget,
}: {
  positions: Position[]
  currency: string
  layout?: 'table' | 'cards'
  signals?: Record<string, HoldingSignal>
  onSetTarget?: (symbol: string, target: number | null) => void | Promise<void>
}) {
  const { sorted, sortKey, setSortKey, dir, setDir, toggleSort } = useSorted(positions)
  const maxWeight = Math.max(...positions.map((p) => Math.abs(p.portfolioWeight)), 0.0001)
  const [openSym, setOpenSym] = useState<string | null>(null)
  const toggleOpen = (sym: string) => setOpenSym((s) => (s === sym ? null : sym))

  // Symbol first, then the active sort column, then the rest in default order.
  const orderedKeys: SortKey[] = [
    'symbol',
    ...(sortKey !== 'symbol' ? [sortKey] : []),
    ...COLUMN_ORDER.filter((k) => k !== 'symbol' && k !== sortKey),
  ]

  if (positions.length === 0) {
    return (
      <div className="card table-card" style={{ padding: 24 }}>
        <p className="muted">No open positions in the latest statement.</p>
      </div>
    )
  }

  const note = (
    <p className="faint" style={{ fontSize: 12, padding: '10px 14px 4px' }}>
      Mark and avg cost are in each position's own currency; market value and unrealized
      P/L are converted to {currency}.{' '}
      {positions.some((p) => p.priceSource === 'live') && (
        <>
          A <span className="live-dot" /> marks a live quote; Mark / Day are coloured by
          today's move.
        </>
      )}
    </p>
  )

  // ---- Card layout (mobile) ------------------------------------------
  if (layout === 'cards') {
    const ctx: RenderCtx = { currency, maxWeight, compact: true }
    const gridKeys = orderedKeys.filter((k) => k !== 'symbol')
    return (
      <div className="card table-card">
        <div className="pos-sort">
          <label>
            Sort by{' '}
            <select value={sortKey} onChange={(e) => setSortKey(e.target.value as SortKey)}>
              {COLUMN_ORDER.map((k) => (
                <option key={k} value={k}>
                  {CELLS[k].label}
                </option>
              ))}
            </select>
          </label>
          <button onClick={() => setDir((d) => (d === 'asc' ? 'desc' : 'asc'))}>
            {dir === 'asc' ? '▲ Asc' : '▼ Desc'}
          </button>
        </div>

        <div className="pos-cards">
          {sorted.map((p) => {
            const sig = signals?.[p.symbol]
            const open = openSym === p.symbol
            return (
              <div className="pos-card" key={`${p.symbol}-${p.assetClass}-${p.nativeCurrency}`}>
                <div className="pc-head">
                  {symbolNode(p)}
                  {sig && <SignalGlyphs signal={sig} onClick={() => toggleOpen(p.symbol)} />}
                </div>
                <div className="pc-grid">
                  {gridKeys.map((k) => {
                    const def = CELLS[k]
                    return (
                      <div className="pc-cell" key={k}>
                        <span className="pc-l">{def.label}</span>
                        <span className={`pc-v mono ${def.cls?.(p) ?? ''}`}>
                          {def.render(p, ctx)}
                        </span>
                      </div>
                    )
                  })}
                </div>
                {open && sig && <SignalDetail signal={sig} onSetTarget={onSetTarget} />}
              </div>
            )
          })}
        </div>
        {note}
      </div>
    )
  }

  // ---- Table layout (extension) -------------------------------------
  const ctx: RenderCtx = { currency, maxWeight, compact: false }
  return (
    <div className="card table-card">
      <table className="positions">
        <thead>
          <tr>
            {orderedKeys.map((k) => (
              <th key={k} onClick={() => toggleSort(k)} title="Sort">
                {CELLS[k].label}
                {sortKey === k && <span className="arrow"> {dir === 'asc' ? '▲' : '▼'}</span>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map((p) => {
            const sig = signals?.[p.symbol]
            const open = openSym === p.symbol
            return (
              <Fragment key={`${p.symbol}-${p.assetClass}-${p.nativeCurrency}`}>
                <tr className={sig ? 'has-sig' : undefined}>
                  {orderedKeys.map((k) =>
                    k === 'symbol' ? (
                      <td key={k}>
                        <span className="sym-cell">
                          {CELLS[k].render(p, ctx)}
                          {sig && (
                            <SignalGlyphs signal={sig} onClick={() => toggleOpen(p.symbol)} />
                          )}
                        </span>
                      </td>
                    ) : (
                      <td key={k} className={`mono ${CELLS[k].cls?.(p) ?? ''}`}>
                        {CELLS[k].render(p, ctx)}
                      </td>
                    ),
                  )}
                </tr>
                {open && sig && (
                  <tr className="sig-row">
                    <td colSpan={orderedKeys.length}>
                      <SignalDetail signal={sig} onSetTarget={onSetTarget} />
                    </td>
                  </tr>
                )}
              </Fragment>
            )
          })}
        </tbody>
      </table>
      {note}
    </div>
  )
}

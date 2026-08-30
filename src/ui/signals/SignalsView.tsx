import { Fragment, useMemo, useState, type ReactNode } from 'react'
import type { Position } from '../../lib/models'
import type { HoldingSignal } from '../../lib/signals/types'
import { formatRelativeTime } from '../../lib/format'
import { SIGNAL_TONE_CLASS } from '../dashboard/components/SignalGlyphs'
import { SignalDetail } from '../dashboard/components/SignalDetail'

const pct = (f: number | null | undefined, signed = false) =>
  f == null || !Number.isFinite(f)
    ? '—'
    : `${signed && f >= 0 ? '+' : ''}${(f * 100).toFixed(1)}%`

type SortKey = 'score' | 'symbol' | 'sma200' | 'rsi' | 'range' | 'target'

function sortValue(s: HoldingSignal, key: SortKey): number | string {
  const t = s.metrics.technicals
  switch (key) {
    case 'symbol':
      return s.symbol
    case 'sma200':
      return t?.distToSma200 ?? Number.POSITIVE_INFINITY
    case 'rsi':
      return t?.rsi ?? -1
    case 'range':
      return t?.rangePosition ?? -1
    case 'target':
      return s.targetGap ?? Number.POSITIVE_INFINITY
    default:
      return s.score
  }
}

export function SignalsView({
  positions,
  signals,
  refreshedAt,
  refreshing,
  notes,
  enabled,
  tabs,
  onRefresh,
  onSetTarget,
  onOpenSettings,
}: {
  positions: Position[]
  signals: Record<string, HoldingSignal>
  refreshedAt: string | null
  refreshing: boolean
  notes: string[]
  enabled: boolean
  tabs?: ReactNode
  onRefresh: () => void
  onSetTarget: (symbol: string, target: number | null) => void | Promise<void>
  onOpenSettings: () => void
}) {
  const [sortKey, setSortKey] = useState<SortKey>('score')
  const [dir, setDir] = useState<'asc' | 'desc'>('desc')
  const [openSym, setOpenSym] = useState<string | null>(null)

  const rows = useMemo(() => {
    const list = positions
      .map((p) => signals[p.symbol])
      .filter((s): s is HoldingSignal => !!s)
    list.sort((a, b) => {
      const av = sortValue(a, sortKey)
      const bv = sortValue(b, sortKey)
      if (typeof av === 'string' || typeof bv === 'string') {
        return dir === 'asc'
          ? String(av).localeCompare(String(bv))
          : String(bv).localeCompare(String(av))
      }
      return dir === 'asc' ? av - bv : bv - av
    })
    return list
  }, [positions, signals, sortKey, dir])

  function sortBy(key: SortKey) {
    if (key === sortKey) setDir((d) => (d === 'asc' ? 'desc' : 'asc'))
    else {
      setSortKey(key)
      setDir(key === 'symbol' ? 'asc' : 'desc')
    }
  }

  if (!enabled) {
    return (
      <div className="wrap">
        {tabs}
        <div className="card empty">
          <h2>Holding signals are off</h2>
          <p>
            Turn on <strong>Holding signals</strong> in settings to see a screening indicator
            for each holding — moving averages, RSI, 52-week range, unusual volume, an
            earnings / ex-dividend countdown and flagged news headlines. Only your ticker
            symbols are sent to Yahoo Finance, on a slow timer.
          </p>
          <button className="primary" onClick={onOpenSettings}>
            Open settings
          </button>
        </div>
      </div>
    )
  }

  const flagged = rows.filter((s) => s.tone === 'neg' || s.tone === 'warn').length
  const arrow = (k: SortKey) => (sortKey === k ? <span className="arrow"> {dir === 'asc' ? '▲' : '▼'}</span> : null)

  return (
    <div className="wrap">
      {tabs}
      <div className="topbar">
        <div>
          <h1>Signals</h1>
          <div className="sub muted">
            {refreshedAt ? `Updated ${formatRelativeTime(refreshedAt)}` : 'Not fetched yet'} ·{' '}
            {flagged} of {rows.length} holdings flagged
          </div>
        </div>
        <div className="actions">
          <button className="primary" onClick={onRefresh} disabled={refreshing}>
            {refreshing ? 'Refreshing…' : 'Refresh signals'}
          </button>
        </div>
      </div>

      {notes.length > 0 && (
        <div className="banner info" style={{ marginBottom: 16 }}>
          {notes[0]}
          {notes.length > 1 ? ` (+${notes.length - 1} more)` : ''}
        </div>
      )}

      {rows.length === 0 ? (
        <div className="card empty">
          <h2>No signals yet</h2>
          <p>Press “Refresh signals” to fetch indicators for your holdings.</p>
          <button className="primary" onClick={onRefresh} disabled={refreshing}>
            {refreshing ? 'Refreshing…' : 'Refresh signals'}
          </button>
        </div>
      ) : (
        <div className="card table-card">
          <table className="positions signals-table">
            <thead>
              <tr>
                <th onClick={() => sortBy('symbol')}>Symbol{arrow('symbol')}</th>
                <th>Signals</th>
                <th onClick={() => sortBy('sma200')} className="mono">
                  vs 200-DMA{arrow('sma200')}
                </th>
                <th onClick={() => sortBy('rsi')} className="mono">
                  RSI{arrow('rsi')}
                </th>
                <th onClick={() => sortBy('range')} className="mono">
                  52w{arrow('range')}
                </th>
                <th className="mono">Next event</th>
                <th onClick={() => sortBy('target')} className="mono">
                  vs target{arrow('target')}
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((s) => {
                const t = s.metrics.technicals
                const open = openSym === s.symbol
                const nextEvent =
                  s.metrics.earningsInDays != null && s.metrics.earningsInDays >= 0
                    ? `Earnings ${s.metrics.earningsInDays}d`
                    : s.metrics.exDivInDays != null && s.metrics.exDivInDays >= 0
                      ? `Ex-div ${s.metrics.exDivInDays}d`
                      : '—'
                return (
                  <Fragment key={s.symbol}>
                    <tr
                      className={`sig-clickable ${s.tone ? SIGNAL_TONE_CLASS[s.tone] : ''}`}
                      onClick={() => setOpenSym((v) => (v === s.symbol ? null : s.symbol))}
                    >
                      <td>
                        <strong>{s.symbol}</strong>
                      </td>
                      <td>
                        <span className="sig-chiprow tight">
                          {s.chips.slice(0, 4).map((c) => (
                            <span
                              key={c.id}
                              className={`sig-chip ${SIGNAL_TONE_CLASS[c.tone]}`}
                              title={c.detail}
                            >
                              <span className="sig-chip-g">{c.glyph}</span> {c.label}
                            </span>
                          ))}
                          {s.chips.length > 4 && <span className="sig-more">+{s.chips.length - 4}</span>}
                        </span>
                      </td>
                      <td className="mono">{pct(t?.distToSma200, true)}</td>
                      <td className="mono">{t?.rsi != null ? t.rsi.toFixed(0) : '—'}</td>
                      <td className="mono">{t ? `${pct(t.rangePosition)}` : '—'}</td>
                      <td className="mono">{nextEvent}</td>
                      <td className="mono">{pct(s.targetGap, true)}</td>
                    </tr>
                    {open && (
                      <tr className="sig-row">
                        <td colSpan={7}>
                          <SignalDetail signal={s} onSetTarget={onSetTarget} />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                )
              })}
            </tbody>
          </table>
          <p className="faint" style={{ fontSize: 12, padding: '10px 14px 4px' }}>
            Indicators from Yahoo Finance daily data. Earnings / ex-div dates are best-effort.
            Informational only — not investment advice.
          </p>
        </div>
      )}
    </div>
  )
}

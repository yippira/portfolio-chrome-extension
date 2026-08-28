import { useMemo, useState } from 'react'
import { Cell, Pie, PieChart, ResponsiveContainer } from 'recharts'
import type { Position } from '../../../lib/models'
import { formatCurrency, formatPercent } from '../../../lib/format'

/** Deterministic, evenly spread palette. */
function sliceColor(i: number, total: number): string {
  const hue = Math.round((i / Math.max(total, 1)) * 320)
  return `hsl(${hue} 62% ${i % 2 ? 52 : 60}%)`
}

interface Slice {
  symbol: string
  value: number
  weight: number
  color: string
}

export function AllocationDonut({
  positions,
  currency,
  hidden,
}: {
  positions: Position[]
  currency: string
  hidden: boolean
}) {
  const [active, setActive] = useState<number | undefined>(undefined)

  const slices = useMemo<Slice[]>(() => {
    const longs = positions.filter((p) => p.marketValue > 0)
    const total = longs.reduce((s, p) => s + p.marketValue, 0)
    return longs
      .slice()
      .sort((a, b) => b.marketValue - a.marketValue)
      .map((p, i, arr) => ({
        symbol: p.symbol,
        value: p.marketValue,
        weight: total > 0 ? p.marketValue / total : 0,
        color: sliceColor(i, arr.length),
      }))
  }, [positions])

  if (slices.length === 0) {
    return (
      <div className="card chart-card">
        <h3 style={{ fontSize: 15 }}>Allocation</h3>
        <p className="muted" style={{ fontSize: 14 }}>No long positions to chart.</p>
      </div>
    )
  }

  const sel = active != null ? slices[active] : undefined

  return (
    <div className="card chart-card allocation">
      <h3 style={{ fontSize: 15, marginBottom: 8 }}>Allocation</h3>
      <div className="allocation-body">
        <div className="donut-wrap">
          <ResponsiveContainer>
            <PieChart>
              <Pie
                data={slices}
                dataKey="value"
                nameKey="symbol"
                cx="50%"
                cy="50%"
                innerRadius="62%"
                outerRadius="92%"
                paddingAngle={1}
                stroke="var(--bg-elevated)"
                strokeWidth={1}
                isAnimationActive={false}
                onMouseEnter={(_: unknown, i: number) => setActive(i)}
                onMouseLeave={() => setActive(undefined)}
              >
                {slices.map((s, i) => (
                  <Cell
                    key={s.symbol}
                    fill={s.color}
                    fillOpacity={active == null || active === i ? 1 : 0.3}
                  />
                ))}
              </Pie>
            </PieChart>
          </ResponsiveContainer>
          <div className="donut-center">
            {sel ? (
              <>
                <div className="donut-center-sym">{sel.symbol}</div>
                <div className="donut-center-pct">{formatPercent(sel.weight)}</div>
                <div className="faint blurable" style={{ fontSize: 12 }}>
                  {formatCurrency(sel.value, currency, { compact: true })}
                </div>
              </>
            ) : (
              <>
                <div className="donut-center-sym">{slices.length}</div>
                <div className="faint" style={{ fontSize: 12 }}>positions</div>
              </>
            )}
          </div>
        </div>

        <ul className="alloc-legend">
          {slices.map((s, i) => (
            <li
              key={s.symbol}
              className={active === i ? 'on' : ''}
              onMouseEnter={() => setActive(i)}
              onMouseLeave={() => setActive(undefined)}
            >
              <span className="dot" style={{ background: s.color }} />
              <span className="lg-sym">{s.symbol}</span>
              <span className="lg-pct mono">{formatPercent(s.weight)}</span>
              <span className="lg-val mono blurable">
                {formatCurrency(s.value, currency, { compact: !hidden })}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

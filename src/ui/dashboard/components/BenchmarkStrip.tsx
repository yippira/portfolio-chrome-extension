import { useEffect, useMemo, useRef, useState } from 'react'
import { Area, AreaChart, ResponsiveContainer, Tooltip, YAxis } from 'recharts'
import { sendMessage } from '../../../lib/messaging'
import type { BenchmarkSeries } from '../../../lib/quotes/benchmarks'
import { formatNumber, formatPercent, pnlSign } from '../../../lib/format'

const SYMBOLS = ['SPY', 'QQQ']
const POLL_MS = 90_000

interface TipLike {
  active?: boolean
  payload?: Array<{ value?: number | string }>
}

function BenchTip({ prevClose, ...props }: { prevClose: number } & TipLike) {
  const p = props.payload?.[0]
  if (!props.active || !p) return null
  const c = Number(p.value)
  const chg = prevClose ? (c - prevClose) / prevClose : 0
  return (
    <div className="bench-tip mono">
      {formatNumber(c, 2)}{' '}
      <span className={pnlSign(chg)}>{formatPercent(chg, { signed: true })}</span>
    </div>
  )
}

function MiniChart({ s }: { s: BenchmarkSeries }) {
  const sign = pnlSign(s.changePct)
  const stroke = sign === 'neg' ? 'var(--neg)' : 'var(--pos)'
  const data = useMemo(() => s.points.map((p) => ({ t: p.t, c: p.c })), [s.points])
  const domain = useMemo<[number, number]>(() => {
    if (data.length === 0) return [s.previousClose * 0.99, s.previousClose * 1.01]
    const vals = data.map((d) => d.c).concat(s.previousClose)
    return [Math.min(...vals), Math.max(...vals)]
  }, [data, s.previousClose])

  return (
    <div className="bench">
      <div className="bench-head">
        <span className="bench-sym">{s.symbol}</span>
        <span className={`bench-chg ${sign}`}>{formatPercent(s.changePct, { signed: true })}</span>
      </div>
      <div className="bench-price mono">{formatNumber(s.price, 2)}</div>
      <div className="bench-spark">
        <ResponsiveContainer>
          <AreaChart data={data} margin={{ top: 2, right: 0, bottom: 0, left: 0 }}>
            <YAxis hide domain={domain} />
            <defs>
              <linearGradient id={`bench-${s.symbol}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={stroke} stopOpacity={0.25} />
                <stop offset="100%" stopColor={stroke} stopOpacity={0} />
              </linearGradient>
            </defs>
            <Tooltip
              isAnimationActive={false}
              cursor={{ stroke: 'var(--border-strong)', strokeWidth: 1 }}
              wrapperStyle={{ outline: 'none', zIndex: 5 }}
              allowEscapeViewBox={{ x: true, y: true }}
              content={<BenchTip prevClose={s.previousClose} />}
            />
            <Area
              type="monotone"
              dataKey="c"
              stroke={stroke}
              strokeWidth={1.5}
              fill={`url(#bench-${s.symbol})`}
              isAnimationActive={false}
              dot={false}
              activeDot={{ r: 3 }}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
}

export function BenchmarkStrip({ enabled, onEnable }: { enabled: boolean; onEnable: () => void }) {
  const [data, setData] = useState<Record<string, BenchmarkSeries>>({})
  const [error, setError] = useState<string | null>(null)
  const timer = useRef<number | undefined>(undefined)

  useEffect(() => {
    if (!enabled) return
    let cancelled = false

    async function load() {
      const res = await sendMessage({ type: 'GET_BENCHMARKS', symbols: SYMBOLS })
      if (cancelled) return
      if (res.ok) {
        setData(res.data)
        setError(null)
      } else {
        setError(res.error ?? 'Unavailable')
      }
    }

    void load()
    timer.current = setInterval(load, POLL_MS) as unknown as number
    return () => {
      cancelled = true
      if (timer.current) clearInterval(timer.current)
    }
  }, [enabled])

  if (!enabled) {
    return (
      <div className="card chart-card bench-strip">
        <h3 style={{ fontSize: 15, marginBottom: 8 }}>Benchmarks</h3>
        <p className="muted" style={{ fontSize: 13 }}>
          <button className="linklike" onClick={onEnable}>
            Enable live quotes
          </button>{' '}
          to see SPY &amp; QQQ.
        </p>
      </div>
    )
  }

  const list = SYMBOLS.map((s) => data[s]).filter(Boolean) as BenchmarkSeries[]

  return (
    <div className="card chart-card bench-strip">
      <h3 style={{ fontSize: 15, marginBottom: 8 }}>Benchmarks</h3>
      {list.length === 0 ? (
        <p className="muted" style={{ fontSize: 13 }}>{error ?? 'Loading…'}</p>
      ) : (
        <div className="bench-grid">
          {list.map((s) => (
            <MiniChart key={s.symbol} s={s} />
          ))}
        </div>
      )}
    </div>
  )
}

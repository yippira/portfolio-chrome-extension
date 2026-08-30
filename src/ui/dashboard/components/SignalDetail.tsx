import { useEffect, useState } from 'react'
import type { HoldingSignal } from '../../../lib/signals/types'
import { formatRelativeTime } from '../../../lib/format'
import { SIGNAL_TONE_CLASS } from './SignalGlyphs'

const pct = (f: number | null | undefined, signed = false) =>
  f == null || !Number.isFinite(f)
    ? '—'
    : `${signed && f >= 0 ? '+' : ''}${(f * 100).toFixed(1)}%`

/** One-holding breakdown: every chip, the raw technicals, headlines, target editor. */
export function SignalDetail({
  signal,
  onSetTarget,
}: {
  signal: HoldingSignal
  onSetTarget?: (symbol: string, target: number | null) => void | Promise<void>
}) {
  const t = signal.metrics.technicals
  const [draft, setDraft] = useState(signal.target != null ? String(signal.target) : '')
  useEffect(() => {
    setDraft(signal.target != null ? String(signal.target) : '')
  }, [signal.target])

  const fresh = signal.metrics.news
    .slice()
    .sort((a, b) => b.published - a.published)
    .slice(0, 5)

  return (
    <div className="sig-detail">
      {signal.chips.length > 0 && (
        <div className="sig-chiprow">
          {signal.chips.map((c) => (
            <span key={c.id} className={`sig-chip ${SIGNAL_TONE_CLASS[c.tone]}`} title={c.detail}>
              <span className="sig-chip-g">{c.glyph}</span> {c.label}
            </span>
          ))}
        </div>
      )}

      {t && (
        <dl className="sig-metrics">
          <div>
            <dt>Price</dt>
            <dd>{t.price.toFixed(2)}</dd>
          </div>
          <div>
            <dt>50-DMA</dt>
            <dd>
              {t.sma50 != null ? t.sma50.toFixed(2) : '—'}{' '}
              <span className="faint">({pct(t.distToSma50, true)})</span>
            </dd>
          </div>
          <div>
            <dt>200-DMA</dt>
            <dd>
              {t.sma200 != null ? t.sma200.toFixed(2) : '—'}{' '}
              <span className="faint">({pct(t.distToSma200, true)})</span>
            </dd>
          </div>
          <div>
            <dt>Cross</dt>
            <dd>{t.cross ? (t.cross === 'golden' ? 'Golden ✦' : 'Death ✖') : '—'}</dd>
          </div>
          <div>
            <dt>RSI (14)</dt>
            <dd>{t.rsi != null ? t.rsi.toFixed(0) : '—'}</dd>
          </div>
          <div>
            <dt>52-week</dt>
            <dd>
              {t.fiftyTwoWeekLow.toFixed(2)}–{t.fiftyTwoWeekHigh.toFixed(2)}{' '}
              <span className="faint">({pct(t.rangePosition)} up)</span>
            </dd>
          </div>
          <div>
            <dt>Volume</dt>
            <dd>{t.volumeRatio != null ? `${t.volumeRatio.toFixed(1)}× avg` : '—'}</dd>
          </div>
          {signal.metrics.dividendYield != null && (
            <div>
              <dt>Div yield</dt>
              <dd>{pct(signal.metrics.dividendYield)}</dd>
            </div>
          )}
        </dl>
      )}

      <div className="sig-52bar" aria-hidden={!t}>
        {t && (
          <span
            className="sig-52fill"
            style={{ width: `${Math.min(100, Math.max(0, t.rangePosition * 100))}%` }}
          />
        )}
      </div>

      {(signal.metrics.earningsDate || signal.metrics.exDivDate) && (
        <p className="faint sig-dates">
          {signal.metrics.earningsDate && <>Earnings ~{signal.metrics.earningsDate}. </>}
          {signal.metrics.exDivDate && <>Est. ex-div ~{signal.metrics.exDivDate}.</>}
        </p>
      )}

      {onSetTarget && (
        <div className="sig-target">
          <label>
            Fair-value target
            <input
              type="number"
              inputMode="decimal"
              step="any"
              min="0"
              placeholder="e.g. from Qualtrim"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  const n = parseFloat(draft)
                  void onSetTarget(signal.symbol, Number.isFinite(n) && n > 0 ? n : null)
                }
              }}
            />
          </label>
          <button
            type="button"
            onClick={() => {
              const n = parseFloat(draft)
              void onSetTarget(signal.symbol, Number.isFinite(n) && n > 0 ? n : null)
            }}
          >
            Save
          </button>
          {signal.target != null && (
            <button type="button" className="linklike" onClick={() => void onSetTarget(signal.symbol, null)}>
              Clear
            </button>
          )}
          {signal.targetGap != null && (
            <span className={signal.targetGap <= 0 ? 'sig-pos' : 'sig-warn'}>
              {pct(signal.targetGap, true)} vs target
            </span>
          )}
        </div>
      )}

      {fresh.length > 0 && (
        <ul className="sig-news">
          {fresh.map((n, i) => (
            <li key={i}>
              <a href={n.link} target="_blank" rel="noopener noreferrer">
                {n.title}
              </a>
              <span className="faint">
                {' '}
                — {n.publisher}
                {n.published > 0 ? ` · ${formatRelativeTime(new Date(n.published).toISOString())}` : ''}
              </span>
              {n.flags.map((f) => (
                <span key={f} className="sig-chip sig-warn sig-flag">
                  {f}
                </span>
              ))}
            </li>
          ))}
        </ul>
      )}

      <p className="faint sig-foot">
        Signals updated {formatRelativeTime(signal.fetchedAt)}. Informational only — not advice.
      </p>
    </div>
  )
}

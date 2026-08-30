/**
 * Turn raw {@link HoldingMetrics} + a manual fair-value target into a list of
 * evaluated {@link SignalChip}s. Pure — no network, no storage.
 *
 * The design answers "the glyph alone lacks information": each chip carries a
 * one-glyph summary (for the compact row indicator), a short label, and a longer
 * `detail` string (for the drawer). The row shows the loudest few glyphs; the
 * drawer and Signals screen show everything.
 */

import type { HoldingMetrics, HoldingSignal, SignalChip } from './types'

const pct = (f: number) => `${(f * 100).toFixed(1)}%`
const signedPct = (f: number) => `${f >= 0 ? '+' : ''}${(f * 100).toFixed(1)}%`

/** How soon an event counts as "imminent". */
const EARNINGS_SOON_DAYS = 7
const EXDIV_SOON_DAYS = 5
const NEWS_FRESH_MS = 3 * 864e5

export interface EvaluateOptions {
  /** Manual fair-value target (native currency). */
  target?: number | null
}

export function evaluateSignals(m: HoldingMetrics, opts: EvaluateOptions = {}): HoldingSignal {
  const chips: SignalChip[] = []
  const t = m.technicals

  // ---- Moving averages + cross -------------------------------------
  if (t) {
    if (t.distToSma200 != null) {
      const above = t.distToSma200 >= 0
      chips.push({
        id: 'sma200',
        glyph: above ? '↑' : '↓',
        label: above ? 'Above 200-DMA' : 'Below 200-DMA',
        tone: above ? 'pos' : 'warn',
        detail: `Price ${signedPct(t.distToSma200)} vs the 200-day average (${t.sma200!.toFixed(2)}). ${
          above ? 'Long-term trend intact.' : 'Long-term trend broken — worth a look.'
        }`,
        weight: above ? 1 : 3,
      })
    }
    if (t.distToSma50 != null) {
      const above = t.distToSma50 >= 0
      chips.push({
        id: 'sma50',
        glyph: above ? '⌃' : '⌄',
        label: above ? 'Above 50-DMA' : 'Below 50-DMA',
        tone: above ? 'info' : 'info',
        detail: `Price ${signedPct(t.distToSma50)} vs the 50-day average (${t.sma50!.toFixed(2)}).`,
        weight: 0.5,
      })
    }
    if (t.cross === 'golden') {
      chips.push({
        id: 'cross',
        glyph: '✦',
        label: 'Golden cross',
        tone: 'pos',
        detail: 'The 50-day average recently crossed above the 200-day — a bullish trend signal.',
        weight: 2,
      })
    } else if (t.cross === 'death') {
      chips.push({
        id: 'cross',
        glyph: '✖',
        label: 'Death cross',
        tone: 'neg',
        detail: 'The 50-day average recently crossed below the 200-day — a bearish trend signal.',
        weight: 3,
      })
    }

    // ---- RSI -----------------------------------------------------
    if (t.rsi != null) {
      if (t.rsi >= 70) {
        chips.push({
          id: 'rsi',
          glyph: '⚠',
          label: `Overbought (RSI ${t.rsi.toFixed(0)})`,
          tone: 'warn',
          detail: `14-day RSI is ${t.rsi.toFixed(1)}. Above 70 is typically considered overbought / extended.`,
          weight: 2,
        })
      } else if (t.rsi <= 30) {
        chips.push({
          id: 'rsi',
          glyph: '⚑',
          label: `Oversold (RSI ${t.rsi.toFixed(0)})`,
          tone: 'warn',
          detail: `14-day RSI is ${t.rsi.toFixed(1)}. Below 30 is typically considered oversold.`,
          weight: 2,
        })
      }
    }

    // ---- 52-week range ----------------------------------------
    if (t.rangePosition >= 0.95) {
      chips.push({
        id: 'range',
        glyph: '▲',
        label: 'Near 52-week high',
        tone: 'info',
        detail: `Trading in the top ${pct(1 - t.rangePosition)} of its 52-week range (${t.fiftyTwoWeekLow.toFixed(
          2,
        )}–${t.fiftyTwoWeekHigh.toFixed(2)}).`,
        weight: 1,
      })
    } else if (t.rangePosition <= 0.1) {
      chips.push({
        id: 'range',
        glyph: '▼',
        label: 'Near 52-week low',
        tone: 'warn',
        detail: `Only ${pct(t.rangePosition)} off the 52-week low (${t.fiftyTwoWeekLow.toFixed(
          2,
        )}–${t.fiftyTwoWeekHigh.toFixed(2)}).`,
        weight: 2.5,
      })
    } else {
      const offHigh = (t.fiftyTwoWeekHigh - t.price) / t.fiftyTwoWeekHigh
      if (offHigh >= 0.2) {
        chips.push({
          id: 'range',
          glyph: '·',
          label: `${pct(offHigh)} below 52w high`,
          tone: 'info',
          detail: `Down ${pct(offHigh)} from the 52-week high of ${t.fiftyTwoWeekHigh.toFixed(2)}.`,
          weight: 0.5,
        })
      }
    }

    // ---- Volume ---------------------------------------------------
    if (t.volumeRatio != null && t.volumeRatio >= 2) {
      chips.push({
        id: 'volume',
        glyph: '≋',
        label: `Volume ${t.volumeRatio.toFixed(1)}×`,
        tone: 'warn',
        detail: `Today's volume is ${t.volumeRatio.toFixed(1)}× the 3-month average — something is moving the stock.`,
        weight: 2,
      })
    }
  }

  // ---- Earnings ----------------------------------------------------
  if (m.earningsInDays != null && m.earningsInDays >= 0 && m.earningsInDays <= EARNINGS_SOON_DAYS) {
    chips.push({
      id: 'earnings',
      glyph: '◆',
      label: m.earningsInDays === 0 ? 'Earnings today' : `Earnings in ${m.earningsInDays}d`,
      tone: 'warn',
      detail: `Next earnings report ${m.earningsDate ?? 'soon'} — expect a volatility spike.`,
      weight: 3,
    })
  }

  // ---- Ex-dividend ----------------------------------------------
  if (m.exDivInDays != null && m.exDivInDays >= 0 && m.exDivInDays <= EXDIV_SOON_DAYS) {
    const y = m.dividendYield != null ? ` (~${pct(m.dividendYield)} yield)` : ''
    chips.push({
      id: 'exdiv',
      glyph: '$',
      label: m.exDivInDays === 0 ? 'Ex-div today' : `Ex-div in ${m.exDivInDays}d`,
      tone: 'info',
      detail: `Projected ex-dividend date ${m.exDivDate ?? 'soon'}${y}. Buy before it to receive the next payment.`,
      weight: 1,
    })
  }

  // ---- News -------------------------------------------------------
  const fresh = m.news.filter((n) => n.published >= Date.now() - NEWS_FRESH_MS)
  const flagged = fresh.filter((n) => n.flags.length > 0)
  if (flagged.length > 0) {
    const uniqueFlags = [...new Set(flagged.flatMap((n) => n.flags))]
    chips.push({
      id: 'news',
      glyph: '!',
      label: uniqueFlags.slice(0, 2).join(', '),
      tone: uniqueFlags.some((f) => ['downgrade', 'misses', 'cuts guidance', 'lawsuit', 'layoffs'].includes(f))
        ? 'neg'
        : 'info',
      detail: `${flagged.length} flagged headline${flagged.length === 1 ? '' : 's'} in the last 3 days: ${uniqueFlags.join(', ')}.`,
      weight: 2.5,
    })
  } else if (fresh.length >= 3) {
    chips.push({
      id: 'news',
      glyph: '•',
      label: `${fresh.length} headlines`,
      tone: 'info',
      detail: `${fresh.length} news items in the last 3 days.`,
      weight: 0.5,
    })
  }

  // ---- Manual fair-value target -------------------------------
  const target = opts.target ?? null
  let targetGap: number | null = null
  if (target != null && target > 0 && t) {
    targetGap = (t.price - target) / target
    if (targetGap <= 0) {
      chips.push({
        id: 'target',
        glyph: '◎',
        label: `${signedPct(targetGap)} vs target`,
        tone: 'pos',
        detail: `Price ${t.price.toFixed(2)} is ${pct(-targetGap)} below your fair-value target of ${target.toFixed(2)}.`,
        weight: 2.5,
      })
    } else if (targetGap >= 0.15) {
      chips.push({
        id: 'target',
        glyph: '◍',
        label: `${signedPct(targetGap)} vs target`,
        tone: 'warn',
        detail: `Price ${t.price.toFixed(2)} is ${pct(targetGap)} above your fair-value target of ${target.toFixed(2)}.`,
        weight: 2,
      })
    } else {
      chips.push({
        id: 'target',
        glyph: '◉',
        label: 'Near target',
        tone: 'info',
        detail: `Price ${t.price.toFixed(2)} is within 15% of your fair-value target of ${target.toFixed(2)}.`,
        weight: 0.5,
      })
    }
  }

  chips.sort((a, b) => b.weight - a.weight)

  const score = chips.reduce((s, c) => s + c.weight, 0)
  const tone = pickTone(chips)

  return {
    symbol: m.symbol,
    yahooSymbol: m.yahooSymbol,
    fetchedAt: m.fetchedAt,
    metrics: m,
    chips,
    score,
    tone,
    target,
    targetGap,
  }
}

function pickTone(chips: SignalChip[]): HoldingSignal['tone'] {
  if (chips.some((c) => c.tone === 'neg')) return 'neg'
  if (chips.some((c) => c.tone === 'warn')) return 'warn'
  if (chips.some((c) => c.tone === 'pos')) return 'pos'
  if (chips.length > 0) return 'info'
  return null
}

/** Shared types for the holding-signals feature. */

import type { Technicals } from './technicals'

/** A holding we can look signals up for (stocks / ETFs / funds). */
export interface SignalHolding {
  /** IBKR display symbol, e.g. `BRK B`. */
  symbol: string
  /** Resolved Yahoo symbol, e.g. `BRK-B`. */
  yahooSymbol: string
}

export interface NewsItem {
  title: string
  publisher: string
  link: string
  /** epoch ms */
  published: number
  /** Naive keyword flags found in the title. */
  flags: string[]
}

/** Raw, un-evaluated metrics fetched for one holding. */
export interface HoldingMetrics {
  symbol: string
  yahooSymbol: string
  /** ISO timestamp of when these metrics were fetched. */
  fetchedAt: string
  technicals: Technicals | null
  /** Days until the next earnings report, if known (best-effort). */
  earningsInDays: number | null
  /** ISO date of the next earnings report, if known. */
  earningsDate: string | null
  /** Days until the projected next ex-dividend date, if the holding pays one. */
  exDivInDays: number | null
  exDivDate: string | null
  /** Trailing-twelve-month dividend yield as a fraction, if derivable. */
  dividendYield: number | null
  news: NewsItem[]
  /** Non-fatal notes (a sub-fetch failed, etc.). */
  notes: string[]
}

export type ChipTone = 'pos' | 'neg' | 'warn' | 'info'

/** One evaluated signal shown as a chip / row. */
export interface SignalChip {
  /** Stable id, e.g. `sma`, `rsi`, `earnings`. */
  id: string
  /** One-glyph summary for the compact row indicator. */
  glyph: string
  /** Short label, e.g. `Above 200-DMA`. */
  label: string
  tone: ChipTone
  /** Longer explanation for the drawer. */
  detail: string
  /** Sort weight for "needs attention" ordering (higher = louder). */
  weight: number
}

export interface HoldingSignal {
  symbol: string
  yahooSymbol: string
  fetchedAt: string
  metrics: HoldingMetrics
  chips: SignalChip[]
  /** Overall attention score (sum of chip weights). */
  score: number
  /** Loudest tone among the chips, for the row dot. */
  tone: ChipTone | null
  /** Manual fair-value target the user pasted, if any (native currency). */
  target: number | null
  /** (price - target) / target when a target is set. */
  targetGap: number | null
}

export interface SignalsPayload {
  /** Keyed by IBKR symbol. */
  signals: Record<string, HoldingSignal>
  /** When the batch last ran. */
  refreshedAt: string | null
  /** True while a refresh is in flight. */
  refreshing: boolean
  enabled: boolean
  notes: string[]
}

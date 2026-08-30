import type { HoldingSignal, ChipTone } from '../../../lib/signals/types'

const TONE_CLASS: Record<ChipTone, string> = {
  pos: 'sig-pos',
  neg: 'sig-neg',
  warn: 'sig-warn',
  info: 'sig-info',
}

/**
 * The compact row indicator: a tone dot plus up to `max` signal glyphs, loudest
 * first. The glyph alone is deliberately terse — hover/tap opens the drawer with
 * the full breakdown.
 */
export function SignalGlyphs({
  signal,
  max = 3,
  onClick,
}: {
  signal?: HoldingSignal
  max?: number
  onClick?: () => void
}) {
  if (!signal || signal.chips.length === 0) return null
  const shown = signal.chips.slice(0, max)
  const extra = signal.chips.length - shown.length
  const title = signal.chips.map((c) => `${c.glyph} ${c.label}`).join('\n')

  return (
    <button
      type="button"
      className={`sig-glyphs ${signal.tone ? TONE_CLASS[signal.tone] : ''}`}
      title={title}
      onClick={
        onClick
          ? (e) => {
              e.stopPropagation()
              onClick()
            }
          : undefined
      }
    >
      {shown.map((c) => (
        <span key={c.id} className={`sig-g ${TONE_CLASS[c.tone]}`}>
          {c.glyph}
        </span>
      ))}
      {extra > 0 && <span className="sig-more">+{extra}</span>}
    </button>
  )
}

export { TONE_CLASS as SIGNAL_TONE_CLASS }

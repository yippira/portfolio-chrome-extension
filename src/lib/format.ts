/** Presentation helpers. Pure functions, safe to use anywhere. */

export function formatCurrency(
  value: number,
  currency = 'USD',
  opts: { compact?: boolean; signed?: boolean } = {},
): string {
  if (!Number.isFinite(value)) return '—'
  const nf = new Intl.NumberFormat(undefined, {
    style: 'currency',
    currency,
    notation: opts.compact ? 'compact' : 'standard',
    maximumFractionDigits: opts.compact ? 1 : 2,
    signDisplay: opts.signed ? 'exceptZero' : 'auto',
  })
  return nf.format(value)
}

export function formatNumber(value: number, maxFractionDigits = 2): string {
  if (!Number.isFinite(value)) return '—'
  return new Intl.NumberFormat(undefined, {
    maximumFractionDigits: maxFractionDigits,
  }).format(value)
}

export function formatPercent(fraction: number, opts: { signed?: boolean } = {}): string {
  if (!Number.isFinite(fraction)) return '—'
  return new Intl.NumberFormat(undefined, {
    style: 'percent',
    minimumFractionDigits: 1,
    maximumFractionDigits: 2,
    signDisplay: opts.signed ? 'exceptZero' : 'auto',
  }).format(fraction)
}

/** `2026-08-28` -> `Aug 28, 2026`. */
export function formatDate(iso: string): string {
  const d = new Date(`${iso}T00:00:00`)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
}

/** Relative "time ago" for a full ISO timestamp. */
export function formatRelativeTime(iso: string): string {
  const then = new Date(iso).getTime()
  if (Number.isNaN(then)) return 'unknown'
  const seconds = Math.round((Date.now() - then) / 1000)
  if (seconds < 60) return 'just now'
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} h ago`
  const days = Math.round(hours / 24)
  return `${days} d ago`
}

export function pnlSign(value: number): 'pos' | 'neg' | 'flat' {
  if (value > 0) return 'pos'
  if (value < 0) return 'neg'
  return 'flat'
}

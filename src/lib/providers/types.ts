import type { PortfolioData } from '../models'

/**
 * A source of read-only portfolio data.
 *
 * The Flex Web Service provider is the only implementation today. A live
 * Client Portal provider can be added later without touching the UI or the
 * background worker — both depend only on this interface and `getActiveProvider`.
 */
export interface PortfolioProvider {
  readonly id: string
  readonly label: string
  /** Whether the user has supplied the credentials this provider needs. */
  isConfigured(): Promise<boolean>
  /** Fetch and normalize the current portfolio. Throws {@link ProviderError}. */
  fetchPortfolio(): Promise<PortfolioData>
}

export type ProviderErrorCode =
  | 'NOT_CONFIGURED'
  | 'AUTH'
  | 'RATE_LIMITED'
  | 'IN_PROGRESS_TIMEOUT'
  | 'NETWORK'
  | 'PARSE'
  | 'EMPTY'
  | 'UNKNOWN'

export class ProviderError extends Error {
  readonly code: ProviderErrorCode
  /** Whether retrying later (without user action) might succeed. */
  readonly retryable: boolean

  constructor(code: ProviderErrorCode, message: string, retryable = false) {
    super(message)
    this.name = 'ProviderError'
    this.code = code
    this.retryable = retryable
  }
}

export function toProviderError(err: unknown): ProviderError {
  if (err instanceof ProviderError) return err
  if (err instanceof Error) return new ProviderError('UNKNOWN', err.message)
  return new ProviderError('UNKNOWN', String(err))
}

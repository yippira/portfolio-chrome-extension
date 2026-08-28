import type { PortfolioProvider } from './types'
import { flexProvider } from './flex/flexProvider'

export { ProviderError, toProviderError } from './types'
export type { PortfolioProvider, ProviderErrorCode } from './types'

/** All providers known to the extension. */
export const PROVIDERS: readonly PortfolioProvider[] = [flexProvider]

/**
 * The provider the extension currently uses. Only Flex exists today; when a
 * live Client Portal provider is added, this becomes a lookup against a
 * user setting.
 */
export async function getActiveProvider(): Promise<PortfolioProvider> {
  return flexProvider
}

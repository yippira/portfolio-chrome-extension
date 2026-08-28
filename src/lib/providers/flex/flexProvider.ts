import type { PortfolioData } from '../../models'
import { getSettings, isConfigured } from '../../storage'
import { ProviderError, type PortfolioProvider } from '../types'
import { fetchFlexStatementXml } from './flexClient'
import { parseFlexStatement } from './flexParser'

export const flexProvider: PortfolioProvider = {
  id: 'ibkr-flex',
  label: 'IBKR Flex Web Service',

  isConfigured() {
    return isConfigured()
  },

  async fetchPortfolio(): Promise<PortfolioData> {
    const { token, queryId, baseCurrency } = await getSettings()
    if (!token.trim() || !queryId.trim()) {
      throw new ProviderError('NOT_CONFIGURED', 'Add your Flex token and query id in the extension options.')
    }
    const xml = await fetchFlexStatementXml(token.trim(), queryId.trim())
    return parseFlexStatement(xml, { baseCurrencyOverride: baseCurrency })
  },
}

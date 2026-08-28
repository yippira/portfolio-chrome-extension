import { useCallback, useEffect, useState } from 'react'
import { sendMessage, type PortfolioState, type RefreshResult } from '../../lib/messaging'
import { onStorageChange } from '../../lib/storage'

export interface UsePortfolio {
  state: PortfolioState | null
  loading: boolean
  refreshing: boolean
  /** Trigger a manual refresh; resolves with the outcome. */
  refresh: () => Promise<RefreshResult>
  /** Re-pull state from the worker without hitting IBKR. */
  reload: () => Promise<void>
}

export function usePortfolio(): UsePortfolio {
  const [state, setState] = useState<PortfolioState | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)

  const reload = useCallback(async () => {
    try {
      const next = await sendMessage({ type: 'GET_STATE' })
      setState(next)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void reload()
    // The worker writes to storage.local on every refresh; mirror that here.
    const off = onStorageChange(() => void reload())
    return off
  }, [reload])

  const refresh = useCallback(async (): Promise<RefreshResult> => {
    setRefreshing(true)
    try {
      const result = await sendMessage({ type: 'REFRESH' })
      await reload()
      return result
    } finally {
      setRefreshing(false)
    }
  }, [reload])

  return { state, loading, refreshing, refresh, reload }
}

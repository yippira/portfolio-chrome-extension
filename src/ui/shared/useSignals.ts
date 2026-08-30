import { useCallback, useEffect, useState } from 'react'
import { sendMessage, type SignalsResult } from '../../lib/messaging'
import { onStorageChange } from '../../lib/storage'

export interface UseSignals {
  data: SignalsResult | null
  loading: boolean
  refreshing: boolean
  /** Force a re-fetch of all holding metrics. */
  refresh: () => Promise<void>
  /** Set (or clear, with null) the manual fair-value target for a symbol. */
  setTarget: (symbol: string, target: number | null) => Promise<void>
}

export function useSignals(): UseSignals {
  const [data, setData] = useState<SignalsResult | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)

  const reload = useCallback(async () => {
    try {
      setData(await sendMessage({ type: 'GET_SIGNALS' }))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void reload()
    const off = onStorageChange((changed) => {
      if ('signalsCache' in changed || 'signalTargets' in changed || 'settings' in changed) {
        void reload()
      }
    })
    return off
  }, [reload])

  const refresh = useCallback(async () => {
    setRefreshing(true)
    try {
      setData(await sendMessage({ type: 'REFRESH_SIGNALS' }))
    } finally {
      setRefreshing(false)
    }
  }, [])

  const setTarget = useCallback(async (symbol: string, target: number | null) => {
    setData(await sendMessage({ type: 'SET_SIGNAL_TARGET', symbol, target }))
  }, [])

  return { data, loading, refreshing, refresh, setTarget }
}

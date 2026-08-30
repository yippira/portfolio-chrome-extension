/**
 * Background-ish refresh loop for the mobile app.
 *
 * There is no service worker; while the app is foregrounded a 60-second tick
 * decides whether a Flex refresh or a quote-only refresh is due (based on the
 * user's cadence settings and the last-run timestamps). It also refreshes on
 * app resume. True OS-level background refresh would need a WorkManager plugin —
 * this covers "current when you open it".
 */

import { App } from '@capacitor/app'
import {
  maybeRefreshSignals,
  refreshWidgetSnapshot,
  runQuoteRefresh,
  runRefresh,
} from '../core/engine'
import { getMeta, getSettings, isConfigured } from '../lib/storage'

const TICK_MS = 60_000
let timer: ReturnType<typeof setInterval> | null = null
let running = false

function minutesSince(iso?: string): number {
  if (!iso) return Infinity
  return (Date.now() - new Date(iso).getTime()) / 60_000
}

async function tick(): Promise<void> {
  if (running || !(await isConfigured())) return
  running = true
  try {
    const [settings, meta] = await Promise.all([getSettings(), getMeta()])

    if (minutesSince(meta.lastFetchAt) >= settings.refreshMinutes) {
      await runRefresh({ trigger: 'alarm' })
    } else if (
      settings.liveQuotes &&
      minutesSince(meta.lastQuoteAt) >= settings.quoteRefreshMinutes
    ) {
      await runQuoteRefresh()
    }
    // Own slow cadence; no-ops when disabled or the cache is still fresh.
    await maybeRefreshSignals()
  } finally {
    running = false
  }
}

export function startScheduler(): void {
  if (timer) return
  void refreshWidgetSnapshot() // seed the widget from whatever's already stored
  void tick()
  timer = setInterval(() => void tick(), TICK_MS)

  void App.addListener('resume', () => {
    void tick()
  })
}

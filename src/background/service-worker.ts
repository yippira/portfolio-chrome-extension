/**
 * Background service worker (extension target).
 *
 * Thin wiring: it owns the Chrome-specific bits — alarms, the toolbar badge,
 * the keyboard command, and the message channel — and delegates all logic to
 * `core/engine`.
 */

import {
  computeState,
  handleRequest,
  runQuoteRefresh,
  runRefresh,
  runSignalsRefresh,
} from '../core/engine'
import { getLatest, getSettings, updateSettings, type Settings } from '../lib/storage'
import type { Request } from '../lib/messaging'
import { pnlSign } from '../lib/format'
import { toProviderError } from '../lib/providers'

const FLEX_ALARM = 'ibkr-portfolio-refresh'
const QUOTE_ALARM = 'ibkr-portfolio-quotes'
const SIGNALS_ALARM = 'ibkr-portfolio-signals'

// ---- Alarm scheduling --------------------------------------------------

async function rescheduleAlarms(): Promise<void> {
  const { refreshMinutes, quoteRefreshMinutes, liveQuotes, signalsEnabled, signalsRefreshMinutes } =
    await getSettings()

  const flex = await chrome.alarms.get(FLEX_ALARM)
  if (!flex || flex.periodInMinutes !== refreshMinutes) {
    await chrome.alarms.create(FLEX_ALARM, {
      periodInMinutes: refreshMinutes,
      delayInMinutes: Math.min(1, refreshMinutes),
    })
  }

  const quote = await chrome.alarms.get(QUOTE_ALARM)
  if (liveQuotes) {
    if (!quote || quote.periodInMinutes !== quoteRefreshMinutes) {
      await chrome.alarms.create(QUOTE_ALARM, {
        periodInMinutes: quoteRefreshMinutes,
        delayInMinutes: Math.min(1, quoteRefreshMinutes),
      })
    }
  } else if (quote) {
    await chrome.alarms.clear(QUOTE_ALARM)
  }

  const signals = await chrome.alarms.get(SIGNALS_ALARM)
  if (signalsEnabled) {
    if (!signals || signals.periodInMinutes !== signalsRefreshMinutes) {
      await chrome.alarms.create(SIGNALS_ALARM, {
        periodInMinutes: signalsRefreshMinutes,
        delayInMinutes: 1,
      })
    }
  } else if (signals) {
    await chrome.alarms.clear(SIGNALS_ALARM)
  }
}

chrome.runtime.onInstalled.addListener(() => void rescheduleAlarms())
chrome.runtime.onStartup.addListener(() => void rescheduleAlarms())

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === FLEX_ALARM) void runRefresh({ trigger: 'alarm' }).then(() => updateBadge())
  if (alarm.name === QUOTE_ALARM) void runQuoteRefresh().then(() => updateBadge())
  if (alarm.name === SIGNALS_ALARM) void runSignalsRefresh()
})

chrome.commands.onCommand.addListener((command) => {
  if (command === 'toggle-privacy') {
    void getSettings().then((s) => updateSettings({ privacyMode: !s.privacyMode }))
  }
})

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return
  if (changes.settings) {
    const before = changes.settings.oldValue as Settings | undefined
    const after = changes.settings.newValue as Settings | undefined
    if (
      before?.refreshMinutes !== after?.refreshMinutes ||
      before?.quoteRefreshMinutes !== after?.quoteRefreshMinutes ||
      before?.liveQuotes !== after?.liveQuotes ||
      before?.signalsEnabled !== after?.signalsEnabled ||
      before?.signalsRefreshMinutes !== after?.signalsRefreshMinutes
    ) {
      void rescheduleAlarms()
    }
  }
  if (changes.latest || changes.meta) void updateBadge()
})

// ---- Badge ---------------------------------------------------------

async function updateBadge(): Promise<void> {
  const latest = await getLatest()
  const pct = latest?.account.dayChangePct
  if (pct == null || !Number.isFinite(pct)) {
    await chrome.action.setBadgeText({ text: '' })
    await chrome.action.setTitle({ title: 'IBKR Portfolio Tracker' })
    return
  }
  const sign = pnlSign(pct)
  await chrome.action.setBadgeText({ text: `${(pct * 100).toFixed(1)}` })
  await chrome.action.setBadgeBackgroundColor({
    color: sign === 'pos' ? '#16a34a' : sign === 'neg' ? '#dc2626' : '#6b7280',
  })
  await chrome.action.setTitle({
    title: `IBKR Portfolio — day change ${(pct * 100).toFixed(2)}%`,
  })
}

// ---- Message router --------------------------------------------------

chrome.runtime.onMessage.addListener((message: Request, _sender, sendResponse) => {
  handleRequest(message)
    .then(sendResponse)
    .catch((err) => sendResponse({ ok: false, error: toProviderError(err).message }))
  return true // keep the channel open for the async response
})

// Warm up shortly after the worker spins up (e.g. browser launch).
void (async () => {
  await rescheduleAlarms()
  const state = await computeState()
  if (!state.configured) return
  if (state.refreshCooldownMs === 0) void runRefresh({ trigger: 'startup' }).then(updateBadge)
  else {
    void runQuoteRefresh().then(updateBadge)
    void updateBadge()
  }
})()

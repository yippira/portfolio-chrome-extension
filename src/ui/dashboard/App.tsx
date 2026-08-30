import { useState } from 'react'
import { usePortfolio } from '../shared/usePortfolio'
import { useSignals } from '../shared/useSignals'
import { useApplyPrivacy, PrivacyToggle } from '../shared/privacy'
import { SignalsView } from '../signals/SignalsView'
import { sendMessage } from '../../lib/messaging'
import { summarizeReturns } from '../../lib/returns'
import { formatDate, formatRelativeTime } from '../../lib/format'
import { AccountSummaryCards } from './components/AccountSummaryCards'
import { AllocationDonut } from './components/AllocationDonut'
import { BenchmarkStrip } from './components/BenchmarkStrip'
import { NavChart } from './components/NavChart'
import { PositionsTable } from './components/PositionsTable'

const defaultOpenSettings = () => chrome.runtime.openOptionsPage()

export function App({
  onOpenSettings,
  mobile = false,
}: { onOpenSettings?: () => void; mobile?: boolean } = {}) {
  const openOptions = onOpenSettings ?? defaultOpenSettings
  const { state, loading, refreshing, refresh, reload } = usePortfolio()
  const signals = useSignals()
  const [view, setView] = useState<'portfolio' | 'signals'>('portfolio')
  const [refreshMsg, setRefreshMsg] = useState<string | null>(null)
  const [quoteBusy, setQuoteBusy] = useState(false)
  useApplyPrivacy(state?.settings.privacyMode)

  async function handleRefresh() {
    setRefreshMsg(null)
    const res = await refresh()
    if (!res.ok) setRefreshMsg(res.error ?? 'Refresh failed.')
  }

  async function handleRefreshQuotes() {
    setRefreshMsg(null)
    setQuoteBusy(true)
    try {
      const res = await sendMessage({ type: 'REFRESH_QUOTES' })
      if (!res.ok) setRefreshMsg(res.error ?? 'Could not refresh prices.')
      await reload()
    } finally {
      setQuoteBusy(false)
    }
  }

  if (loading) {
    return (
      <div className="wrap">
        <div className="skeleton" style={{ height: 40, width: 260, marginBottom: 24 }} />
        <div className="stat-grid">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="skeleton" style={{ height: 92 }} />
          ))}
        </div>
        <div className="skeleton" style={{ height: 300, marginTop: 24 }} />
      </div>
    )
  }

  if (!state?.configured) {
    return (
      <div className="wrap">
        <div className="card empty">
          <h2>Connect your IBKR account</h2>
          <p>
            Add your read-only Flex Web Service token and query id to start tracking your
            portfolio. Nothing leaves this machine.
          </p>
          <button className="primary" onClick={openOptions}>
            Open settings
          </button>
        </div>
      </div>
    )
  }

  const tabs = (
    <div className="view-tabs">
      <button
        className={view === 'portfolio' ? 'active' : ''}
        onClick={() => setView('portfolio')}
      >
        Portfolio
      </button>
      <button className={view === 'signals' ? 'active' : ''} onClick={() => setView('signals')}>
        Signals
        {signals.data?.enabled &&
          (() => {
            const flagged = Object.values(signals.data.signals).filter(
              (s) => s.tone === 'neg' || s.tone === 'warn',
            ).length
            return flagged > 0 ? <span className="tab-badge">{flagged}</span> : null
          })()}
      </button>
    </div>
  )

  if (view === 'signals') {
    return (
      <SignalsView
        positions={state.latest?.positions ?? []}
        signals={signals.data?.signals ?? {}}
        refreshedAt={signals.data?.refreshedAt ?? null}
        refreshing={signals.refreshing || !!signals.data?.refreshing}
        notes={signals.data?.notes ?? []}
        enabled={!!signals.data?.enabled}
        tabs={tabs}
        onRefresh={() => void signals.refresh()}
        onSetTarget={signals.setTarget}
        onOpenSettings={openOptions}
      />
    )
  }

  const { latest, meta, navHistory, flowHistory } = state
  const pricing = latest?.pricing
  const live = pricing?.mode === 'live'
  const hidden = !!state.settings.privacyMode
  // If the statement shows external flows but we have none dated (Cash
  // Transactions section missing), a deposit-adjusted return would be wrong.
  const undatedDeposits =
    flowHistory.length === 0 &&
    !!latest?.navChange &&
    Math.abs(latest.navChange.externalFlows) > 1
  const returns = undatedDeposits
    ? { pct: null, amount: null }
    : summarizeReturns(navHistory, flowHistory)

  return (
    <div className="wrap">
      {tabs}
      <div className="topbar">
        <div>
          <h1>Portfolio</h1>
          <div className="sub muted">
            {latest ? (
              <>
                {live && pricing ? (
                  <>
                    Prices {formatRelativeTime(pricing.asOf)} · {pricing.livePriced}/
                    {pricing.total} live · statement {formatDate(latest.account.asOf)}
                  </>
                ) : (
                  <>
                    As of {formatDate(latest.account.asOf)} · updated{' '}
                    {formatRelativeTime(latest.fetchedAt)}
                  </>
                )}{' '}
                · account {latest.account.accountId}
              </>
            ) : (
              'No data yet — try refreshing.'
            )}
          </div>
        </div>
        <div className="actions">
          <PrivacyToggle enabled={hidden} />
          <button onClick={openOptions}>Settings</button>
          {state.settings.liveQuotes && (
            <button onClick={handleRefreshQuotes} disabled={quoteBusy || refreshing}>
              {quoteBusy ? 'Prices…' : 'Refresh prices'}
            </button>
          )}
          <button
            className="primary"
            onClick={handleRefresh}
            disabled={refreshing || !state.canRefresh}
            title={
              !state.canRefresh && state.refreshCooldownMs > 0
                ? `Cooldown: ${Math.ceil(state.refreshCooldownMs / 1000)}s`
                : undefined
            }
          >
            {refreshing ? 'Refreshing…' : 'Refresh statement'}
          </button>
        </div>
      </div>

      {meta.lastError && (
        <div className="banner error" style={{ marginBottom: 16 }}>
          Last refresh failed: {meta.lastError}
        </div>
      )}
      {latest && !latest.account.currencyKnown && (
        <div className="banner error" style={{ marginBottom: 16 }}>
          Couldn't read your account's base currency from the statement — amounts are
          labelled <strong>{latest.account.currency}</strong> but may actually be in another
          currency. If your account is in e.g. SGD, set{' '}
          <strong>Base currency</strong> in <button className="linklike" onClick={openOptions}>Settings</button>,
          or add the Currency field to your Flex query's Account Information section.
        </div>
      )}
      {latest?.account.derived && (
        <div className="banner info" style={{ marginBottom: 16 }}>
          Net liquidation, cash and day change are estimated from your positions.
          For exact figures and the portfolio-value chart, add the{' '}
          <strong>Net Asset Value (NAV) in Base</strong> section to your Flex query
          (older accounts call it "Equity Summary in Base").
        </div>
      )}
      {refreshMsg && (
        <div className="banner info" style={{ marginBottom: 16 }}>
          {refreshMsg}
        </div>
      )}
      {live && pricing && pricing.notes.length > 0 && (
        <div className="banner info" style={{ marginBottom: 16 }}>
          {pricing.notes[0]}
          {meta.quoteNote && meta.quoteNote !== pricing.notes[0] ? ` · ${meta.quoteNote}` : ''}
        </div>
      )}

      {latest ? (
        <>
          <div className="section">
            <AccountSummaryCards account={latest.account} returns={returns} />
          </div>

          <div className="section allocation-row">
            <AllocationDonut
              positions={latest.positions}
              currency={latest.account.currency}
              hidden={hidden}
            />
            <BenchmarkStrip enabled={state.settings.liveQuotes} onEnable={openOptions} />
          </div>

          <div className="section">
            <NavChart
              navHistory={navHistory}
              flowHistory={flowHistory}
              navChange={latest.navChange}
              currency={latest.account.currency}
              hidden={hidden}
            />
          </div>

          <div className="section">
            <h2>Positions ({latest.positions.length})</h2>
            <PositionsTable
              positions={latest.positions}
              currency={latest.account.currency}
              layout={mobile ? 'cards' : 'table'}
              signals={signals.data?.enabled ? signals.data.signals : undefined}
              onSetTarget={signals.setTarget}
            />
          </div>
        </>
      ) : (
        <div className="card empty">
          <h2>No snapshot yet</h2>
          <p>Press “Refresh now” to pull your first statement from IBKR.</p>
          <button className="primary" onClick={handleRefresh} disabled={refreshing}>
            {refreshing ? 'Refreshing…' : 'Refresh now'}
          </button>
        </div>
      )}
    </div>
  )
}

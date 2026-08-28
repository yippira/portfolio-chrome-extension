import { usePortfolio } from '../shared/usePortfolio'
import { openDashboard } from '../shared/openDashboard'
import { useApplyPrivacy, PrivacyToggle } from '../shared/privacy'
import {
  formatCurrency,
  formatDate,
  formatPercent,
  formatRelativeTime,
  pnlSign,
} from '../../lib/format'

export function Popup() {
  const { state, loading, refreshing, refresh } = usePortfolio()
  useApplyPrivacy(state?.settings.privacyMode)

  if (loading) {
    return (
      <div className="popup">
        <div className="skeleton" style={{ height: 28, width: 160, marginBottom: 10 }} />
        <div className="skeleton" style={{ height: 36 }} />
      </div>
    )
  }

  if (!state?.configured) {
    return (
      <div className="popup">
        <div className="head">
          <h1>IBKR Portfolio</h1>
        </div>
        <p className="muted" style={{ fontSize: 13 }}>
          Add your read-only Flex token to get started.
        </p>
        <div className="row">
          <button className="primary" onClick={() => chrome.runtime.openOptionsPage()}>
            Open settings
          </button>
        </div>
      </div>
    )
  }

  const acct = state.latest?.account
  const daySign = acct?.dayChange != null ? pnlSign(acct.dayChange) : 'flat'

  return (
    <div className="popup">
      <div className="head">
        <h1>IBKR Portfolio</h1>
        <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {state.latest && <span className="meta">{formatDate(state.latest.account.asOf)}</span>}
          <PrivacyToggle enabled={!!state.settings.privacyMode} />
        </span>
      </div>

      {acct ? (
        <>
          <div className="nav blurable">{formatCurrency(acct.netLiquidation, acct.currency)}</div>
          <div className={`day ${daySign}`}>
            {acct.dayChange != null ? (
              <>
                <span className="blurable">
                  {formatCurrency(acct.dayChange, acct.currency, { signed: true })}
                </span>{' '}
                ({formatPercent(acct.dayChangePct ?? 0, { signed: true })})
              </>
            ) : (
              'Day change unavailable'
            )}
          </div>
          <div className="meta">
            {state.latest?.pricing?.mode === 'live'
              ? `Prices ${formatRelativeTime(state.latest.pricing.asOf)} · ${state.latest.pricing.livePriced}/${state.latest.pricing.total} live`
              : state.latest
                ? `Statement · updated ${formatRelativeTime(state.latest.fetchedAt)}`
                : ''}
          </div>
        </>
      ) : (
        <p className="muted" style={{ fontSize: 13 }}>
          No snapshot yet — refresh to pull your first statement.
        </p>
      )}

      {state.meta.lastError && (
        <div className="banner error">{state.meta.lastError}</div>
      )}

      <div className="row">
        <button onClick={() => void openDashboard()}>Open dashboard</button>
        <button
          className="primary"
          onClick={() => void refresh()}
          disabled={refreshing || !state.canRefresh}
        >
          {refreshing ? 'Refreshing…' : 'Refresh'}
        </button>
      </div>
    </div>
  )
}

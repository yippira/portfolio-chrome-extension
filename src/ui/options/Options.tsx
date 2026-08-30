import { useEffect, useState } from 'react'
import {
  getSettings,
  updateSettings,
  MIN_REFRESH_MINUTES,
  MIN_QUOTE_REFRESH_MINUTES,
  MIN_SIGNALS_REFRESH_MINUTES,
  type Settings,
} from '../../lib/storage'
import { sendMessage, type TestConnectionResult } from '../../lib/messaging'

const REFRESH_OPTIONS = [15, 30, 60, 120, 240]
const QUOTE_REFRESH_OPTIONS = [5, 10, 15, 30, 60]
const SIGNALS_REFRESH_OPTIONS = [60, 120, 240, 360, 720]

export function Options() {
  const [settings, setSettings] = useState<Settings | null>(null)
  const [token, setToken] = useState('')
  const [queryId, setQueryId] = useState('')
  const [baseCurrency, setBaseCurrency] = useState('')
  const [refreshMinutes, setRefreshMinutes] = useState(60)
  const [liveQuotes, setLiveQuotes] = useState(false)
  const [quoteRefreshMinutes, setQuoteRefreshMinutes] = useState(15)
  const [privacyMode, setPrivacyMode] = useState(false)
  const [signalsEnabled, setSignalsEnabled] = useState(false)
  const [signalsRefreshMinutes, setSignalsRefreshMinutes] = useState(240)
  const [showToken, setShowToken] = useState(false)
  const [busy, setBusy] = useState<'test' | 'save' | null>(null)
  const [test, setTest] = useState<TestConnectionResult | null>(null)
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    void getSettings().then((s) => {
      setSettings(s)
      setToken(s.token)
      setQueryId(s.queryId)
      setBaseCurrency(s.baseCurrency)
      setRefreshMinutes(s.refreshMinutes)
      setLiveQuotes(s.liveQuotes)
      setQuoteRefreshMinutes(s.quoteRefreshMinutes)
      setPrivacyMode(s.privacyMode)
      setSignalsEnabled(s.signalsEnabled)
      setSignalsRefreshMinutes(s.signalsRefreshMinutes)
    })
  }, [])

  async function handleTest() {
    setBusy('test')
    setTest(null)
    try {
      setTest(await sendMessage({ type: 'TEST_CONNECTION', token, queryId }))
    } finally {
      setBusy(null)
    }
  }

  async function handleSave() {
    setBusy('save')
    setSaved(false)
    try {
      await updateSettings({
        token: token.trim(),
        queryId: queryId.trim(),
        baseCurrency: baseCurrency.trim().toUpperCase(),
        refreshMinutes: Math.max(MIN_REFRESH_MINUTES, refreshMinutes),
        liveQuotes,
        quoteRefreshMinutes: Math.max(MIN_QUOTE_REFRESH_MINUTES, quoteRefreshMinutes),
        privacyMode,
        signalsEnabled,
        signalsRefreshMinutes: Math.max(MIN_SIGNALS_REFRESH_MINUTES, signalsRefreshMinutes),
      })
      setSaved(true)
      if (token.trim() && queryId.trim()) {
        void sendMessage({ type: 'REFRESH', force: true })
      }
    } finally {
      setBusy(null)
    }
  }

  if (!settings) return <div className="wrap">Loading…</div>

  const dirty =
    token.trim() !== settings.token ||
    queryId.trim() !== settings.queryId ||
    baseCurrency.trim().toUpperCase() !== settings.baseCurrency ||
    refreshMinutes !== settings.refreshMinutes ||
    liveQuotes !== settings.liveQuotes ||
    quoteRefreshMinutes !== settings.quoteRefreshMinutes ||
    privacyMode !== settings.privacyMode ||
    signalsEnabled !== settings.signalsEnabled ||
    signalsRefreshMinutes !== settings.signalsRefreshMinutes

  return (
    <div className="wrap">
      <h1>IBKR Portfolio — Settings</h1>
      <p className="lede">
        This extension reads your portfolio through Interactive Brokers' <strong>Flex Web
        Service</strong>. That interface is read-only: it cannot trade and never sees your
        password. Your token and data stay in this browser profile on this machine.
      </p>

      <div className="field">
        <label htmlFor="token">Flex Web Service token</label>
        <div className="with-button">
          <input
            id="token"
            type={showToken ? 'text' : 'password'}
            value={token}
            spellCheck={false}
            autoComplete="off"
            placeholder="e.g. 123456789012345678901234"
            onChange={(e) => setToken(e.target.value)}
          />
          <button type="button" onClick={() => setShowToken((v) => !v)}>
            {showToken ? 'Hide' : 'Show'}
          </button>
        </div>
        <div className="hint">
          IBKR Client Portal → Settings → Account Settings → Flex Web Service → generate
          token. Tokens are valid for about a year.
        </div>
      </div>

      <div className="field">
        <label htmlFor="query">Flex Query ID</label>
        <input
          id="query"
          type="text"
          inputMode="numeric"
          value={queryId}
          spellCheck={false}
          autoComplete="off"
          placeholder="e.g. 987654"
          onChange={(e) => setQueryId(e.target.value)}
        />
        <div className="hint">
          The numeric id shown next to your Activity Flex Query in the query list.
        </div>
      </div>

      <div className="field">
        <label htmlFor="ccy">Base currency</label>
        <input
          id="ccy"
          type="text"
          value={baseCurrency}
          spellCheck={false}
          autoComplete="off"
          maxLength={3}
          placeholder="Auto-detect (e.g. SGD)"
          style={{ maxWidth: 160, textTransform: 'uppercase' }}
          onChange={(e) => setBaseCurrency(e.target.value.replace(/[^A-Za-z]/g, ''))}
        />
        <div className="hint">
          Leave blank to read it from the statement. Set it (e.g. <code>SGD</code>) if the
          overview shows the wrong currency — the NAV-in-Base figures are already in your
          account's base currency, this only fixes the label.
        </div>
      </div>

      <div className="field">
        <label htmlFor="refresh">Auto-refresh every</label>
        <select
          id="refresh"
          value={refreshMinutes}
          onChange={(e) => setRefreshMinutes(Number(e.target.value))}
        >
          {REFRESH_OPTIONS.map((m) => (
            <option key={m} value={m}>
              {m < 60 ? `${m} minutes` : `${m / 60} hour${m > 60 ? 's' : ''}`}
            </option>
          ))}
        </select>
        <div className="hint">
          Flex statements only update a few times a day, so there is little benefit to
          refreshing faster than hourly. Minimum {MIN_REFRESH_MINUTES} minutes.
        </div>
      </div>

      <div className="field">
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={liveQuotes}
            style={{ width: 'auto' }}
            onChange={(e) => setLiveQuotes(e.target.checked)}
          />
          Blend live quotes
        </label>
        <div className="hint">
          Recompute market value and unrealized P/L from current prices (stocks &amp; ETFs)
          so the overview tracks intraday instead of the last statement. Your{' '}
          <strong>ticker symbols</strong> (not account data) are sent to Yahoo Finance to
          get prices. Quotes are typically ~15&nbsp;min delayed. Options, bonds and funds
          without coverage keep their statement value.
        </div>
        {liveQuotes && (
          <div style={{ marginTop: 10 }}>
            <label htmlFor="qrefresh">Re-price every</label>
            <select
              id="qrefresh"
              value={quoteRefreshMinutes}
              onChange={(e) => setQuoteRefreshMinutes(Number(e.target.value))}
              style={{ maxWidth: 200 }}
            >
              {QUOTE_REFRESH_OPTIONS.map((m) => (
                <option key={m} value={m}>
                  {m < 60 ? `${m} minutes` : '1 hour'}
                </option>
              ))}
            </select>
            <div className="hint">
              No IBKR call — just quotes. Minimum {MIN_QUOTE_REFRESH_MINUTES} minutes.
            </div>
          </div>
        )}
      </div>

      <div className="field">
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={privacyMode}
            style={{ width: 'auto' }}
            onChange={(e) => setPrivacyMode(e.target.checked)}
          />
          Privacy mode
        </label>
        <div className="hint">
          Blur all monetary amounts (percentages stay visible). Toggle any time with the
          eye button in the popup or dashboard, or <code>Alt+Shift+H</code>.
        </div>
      </div>

      <div className="field">
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={signalsEnabled}
            style={{ width: 'auto' }}
            onChange={(e) => setSignalsEnabled(e.target.checked)}
          />
          Holding signals
        </label>
        <div className="hint">
          Show a per-holding screening indicator — price vs the 50/200-day moving averages,
          RSI, 52-week range, unusual volume, an earnings / ex-dividend countdown and flagged
          news headlines. Your <strong>ticker symbols</strong> (not account data) are sent to
          Yahoo Finance on a slow timer. Paste a fair-value target on any holding to track
          discount/premium.
        </div>
        {signalsEnabled && (
          <div style={{ marginTop: 10 }}>
            <label htmlFor="srefresh">Refresh signals every</label>
            <select
              id="srefresh"
              value={signalsRefreshMinutes}
              onChange={(e) => setSignalsRefreshMinutes(Number(e.target.value))}
              style={{ maxWidth: 200 }}
            >
              {SIGNALS_REFRESH_OPTIONS.map((m) => (
                <option key={m} value={m}>
                  {m < 60 ? `${m} minutes` : `${m / 60} hour${m > 60 ? 's' : ''}`}
                </option>
              ))}
            </select>
            <div className="hint">
              No IBKR call. These indicators barely move intra-day. Minimum{' '}
              {MIN_SIGNALS_REFRESH_MINUTES} minutes.
            </div>
          </div>
        )}
      </div>

      <div className="actions">
        <button type="button" onClick={handleTest} disabled={busy !== null || !token || !queryId}>
          {busy === 'test' ? 'Testing…' : 'Test connection'}
        </button>
        <button
          type="button"
          className="primary"
          onClick={handleSave}
          disabled={busy !== null || !dirty}
        >
          {busy === 'save' ? 'Saving…' : 'Save'}
        </button>
      </div>

      {test && (
        <div className={`banner ${test.ok ? 'info' : 'error'} result`}>
          {test.ok
            ? `Connected. Account ${test.accountId} · ${test.positionCount} open position${
                test.positionCount === 1 ? '' : 's'
              } · statement dated ${test.asOf}.`
            : `Failed: ${test.error}`}
        </div>
      )}
      {saved && !test && (
        <div className="banner info result">Saved. Fetching your latest statement…</div>
      )}

      <div className="card steps">
        <h2>Creating the Flex Query</h2>
        <ol>
          <li>
            In Client Portal, go to <code>Performance &amp; Reports → Flex Queries</code> and
            create a new <strong>Activity Flex Query</strong>.
          </li>
          <li>
            Enable these sections: <em>Account Information</em>, <em>Open Positions</em>{' '}
            (Summary), <em>Net Asset Value (NAV) in Base</em>, <em>Change in NAV</em>,{' '}
            <em>Cash Report</em>, <em>Cash Transactions</em> (for deposit-adjusted
            returns). Set level of detail to <em>Summary</em> where asked.
          </li>
          <li>
            Set the period to <em>Last 365 Calendar Days</em>, format <code>XML</code>, and
            turn on <em>Include Base Currency</em>.
          </li>
          <li>Save the query and note its numeric ID.</li>
          <li>
            Under <code>Settings → Flex Web Service</code>, enable the service and generate a
            token. Paste both above.
          </li>
        </ol>
      </div>
    </div>
  )
}

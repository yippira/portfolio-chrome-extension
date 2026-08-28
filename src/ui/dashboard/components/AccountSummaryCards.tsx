import type { AccountSummary } from '../../../lib/models'
import type { ReturnSummary } from '../../../lib/returns'
import { formatCurrency, formatPercent, pnlSign } from '../../../lib/format'

export function AccountSummaryCards({
  account,
  returns,
}: {
  account: AccountSummary
  returns: ReturnSummary
}) {
  const ccy = account.currency
  const daySign = account.dayChange != null ? pnlSign(account.dayChange) : 'flat'
  const uplSign = pnlSign(account.unrealizedPnl)
  const retSign = returns.pct != null ? pnlSign(returns.pct) : 'flat'

  return (
    <div className="stat-grid">
      <div className="card stat">
        <div className="label">Net liquidation</div>
        <div className="value">
          <span className="blurable">{formatCurrency(account.netLiquidation, ccy)}</span>
        </div>
        {returns.pct != null && (
          <div className={`sub-return ${retSign}`}>
            {returns.amount != null && (
              <div className="blurable" style={{ fontWeight: 600 }}>
                {formatCurrency(returns.amount, ccy, { signed: true })}
              </div>
            )}
            <div style={{ fontSize: 11.5 }}>
              {formatPercent(returns.pct, { signed: true })}
              <span className="faint"> · 1y after deposits</span>
            </div>
          </div>
        )}
      </div>

      <div className="card stat">
        <div className="label">Day change</div>
        <div className={`value sm ${daySign}`}>
          {account.dayChange != null ? (
            <>
              <span className="blurable">
                {formatCurrency(account.dayChange, ccy, { signed: true })}
              </span>
              {account.dayChangePct != null && (
                <span className="faint" style={{ fontSize: 13, marginLeft: 6 }}>
                  {formatPercent(account.dayChangePct, { signed: true })}
                </span>
              )}
            </>
          ) : (
            <span className="faint">—</span>
          )}
        </div>
      </div>

      <div className="card stat">
        <div className="label">Unrealized P/L</div>
        <div className={`value sm ${uplSign}`}>
          <span className="blurable">
            {formatCurrency(account.unrealizedPnl, ccy, { signed: true })}
          </span>
        </div>
      </div>

      <div className="card stat">
        <div className="label">Cash</div>
        <div className="value sm">
          <span className="blurable">{formatCurrency(account.cash, ccy)}</span>
        </div>
      </div>
    </div>
  )
}

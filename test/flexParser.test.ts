import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { parseFlexStatement } from '../src/lib/providers/flex/flexParser'
import { mergeNavHistory } from '../src/lib/storage'
import { ProviderError } from '../src/lib/providers/types'

const sampleXml = readFileSync(
  fileURLToPath(new URL('./fixtures/flex-sample.xml', import.meta.url)),
  'utf8',
)

describe('parseFlexStatement', () => {
  const data = parseFlexStatement(sampleXml)

  it('parses the account summary', () => {
    expect(data.account.accountId).toBe('U1234567')
    expect(data.account.currency).toBe('USD')
    expect(data.account.asOf).toBe('2026-08-28')
    expect(data.account.netLiquidation).toBe(105000)
    expect(data.account.cash).toBe(10250)
    expect(data.account.securitiesValue).toBeCloseTo(94750, 2)
  })

  it('derives the day change from consecutive equity summary rows', () => {
    expect(data.account.dayChange).toBeCloseTo(1750, 2)
    expect(data.account.dayChangePct).toBeCloseTo(1750 / 103250, 6)
  })

  it('keeps only SUMMARY-level positions, sorted by market value', () => {
    expect(data.positions.map((p) => p.symbol)).toEqual(['AAPL', 'MSFT', 'VOO'])
  })

  it('computes per-position derived fields', () => {
    const aapl = data.positions.find((p) => p.symbol === 'AAPL')!
    expect(aapl.marketValue).toBe(47000)
    expect(aapl.costBasis).toBe(30000)
    expect(aapl.unrealizedPnl).toBe(17000)
    expect(aapl.avgCost).toBeCloseTo(150, 6)
    expect(aapl.unrealizedPnlPct).toBeCloseTo(17000 / 30000, 6)
    expect(aapl.portfolioWeight).toBeCloseTo(47000 / 94750, 6)
  })

  it('sums unrealized P/L into the account summary', () => {
    expect(data.account.unrealizedPnl).toBeCloseTo(27250, 2)
  })

  it('builds an ascending NAV history', () => {
    expect(data.navHistory).toHaveLength(5)
    expect(data.navHistory[0]).toEqual({ date: '2026-08-24', value: 100000 })
    expect(data.navHistory.at(-1)).toEqual({ date: '2026-08-28', value: 105000 })
    const dates = data.navHistory.map((p) => p.date)
    expect([...dates].sort()).toEqual(dates)
  })

  it('throws a ProviderError on malformed input', () => {
    expect(() => parseFlexStatement('<nonsense/>')).toThrow(ProviderError)
  })

  it('surfaces an IBKR error envelope', () => {
    const errXml =
      '<FlexStatementResponse><Status>Fail</Status><ErrorCode>1014</ErrorCode><ErrorMessage>Query is invalid</ErrorMessage></FlexStatementResponse>'
    expect(() => parseFlexStatement(errXml)).toThrow(/Query is invalid/)
  })
})

describe('parseFlexStatement — multi-currency, no equity summary', () => {
  const xml = `<FlexQueryResponse type="AF"><FlexStatements count="1">
    <FlexStatement accountId="U9" toDate="20260826">
      <AccountInformation accountId="U9" currency="SGD" name="SG" />
      <OpenPositions>
        <OpenPosition currency="USD" symbol="NVDA" description="NVIDIA" assetCategory="STK"
          levelOfDetail="SUMMARY" fxRateToBase="1.3" position="10" markPrice="1000" positionValue="10000"
          multiplier="1" costBasisPrice="600" costBasisMoney="6000" fifoPnlUnrealized="4000" />
      </OpenPositions>
      <CashReport>
        <CashReportCurrency currency="USD" endingCash="500" />
        <CashReportCurrency currency="BASE_SUMMARY" endingCash="2600" />
      </CashReport>
    </FlexStatement>
  </FlexStatements></FlexQueryResponse>`

  const data = parseFlexStatement(xml)
  const nvda = data.positions[0]

  it('converts position values into the base currency via fxRateToBase', () => {
    expect(data.account.currency).toBe('SGD')
    expect(nvda.nativeCurrency).toBe('USD')
    expect(nvda.markPrice).toBe(1000) // native, unchanged
    expect(nvda.marketValue).toBeCloseTo(13000, 2) // 10000 * 1.3
    expect(nvda.costBasis).toBeCloseTo(7800, 2)
    expect(nvda.unrealizedPnl).toBeCloseTo(5200, 2) // 4000 * 1.3
    expect(nvda.unrealizedPnlPct).toBeCloseTo(4000 / 6000, 6)
  })

  it('flags derived totals and uses BASE_SUMMARY cash + converted positions', () => {
    expect(data.account.derived).toBe(true)
    expect(data.account.cash).toBeCloseTo(2600, 2)
    expect(data.account.netLiquidation).toBeCloseTo(15600, 2) // 13000 + 2600
    expect(data.account.unrealizedPnl).toBeCloseTo(5200, 2)
  })

  it('honours a base-currency override for the label only', () => {
    const usd = parseFlexStatement(sampleXml, { baseCurrencyOverride: 'sgd' })
    expect(usd.account.currency).toBe('SGD')
    // amounts unchanged by the relabel
    expect(usd.account.netLiquidation).toBe(105000)
  })
})

describe('parseFlexStatement — flows and Change in NAV', () => {
  const xml = `<FlexQueryResponse type="AF"><FlexStatements count="1">
    <FlexStatement accountId="U5" toDate="20260826">
      <AccountInformation accountId="U5" currency="USD" />
      <OpenPositions>
        <OpenPosition currency="USD" symbol="A" assetCategory="STK" levelOfDetail="SUMMARY"
          fxRateToBase="1" position="1" markPrice="10" positionValue="10" multiplier="1"
          costBasisMoney="8" fifoPnlUnrealized="2" />
      </OpenPositions>
      <CashTransactions>
        <CashTransaction type="Deposits/Withdrawals" currency="USD" fxRateToBase="1" amount="5000" reportDate="20260610" />
        <CashTransaction type="Deposits/Withdrawals" currency="USD" fxRateToBase="1" amount="-1200" reportDate="20260715" />
        <CashTransaction type="Dividends" currency="USD" fxRateToBase="1" amount="30" reportDate="20260720" />
      </CashTransactions>
      <ChangeInNAV startingValue="100000" endingValue="120000" depositsWithdrawals="3800"
        assetTransfers="0" internalCashTransfers="0" twr="8.5" fromDate="20250826" toDate="20260826" />
    </FlexStatement>
  </FlexStatements></FlexQueryResponse>`

  const data = parseFlexStatement(xml)

  it('extracts dated deposits/withdrawals only', () => {
    expect(data.flows).toEqual([
      { date: '2026-06-10', amount: 5000 },
      { date: '2026-07-15', amount: -1200 },
    ])
  })

  it('parses Change in NAV attribution', () => {
    expect(data.navChange?.startingValue).toBe(100000)
    expect(data.navChange?.endingValue).toBe(120000)
    expect(data.navChange?.externalFlows).toBeCloseTo(3800, 2)
    expect(data.navChange?.twr).toBeCloseTo(0.085, 6)
  })
})

describe('parseFlexStatement — NAV rows nested unusually', () => {
  it('finds EquitySummaryByReportDateInBase regardless of wrapper element', () => {
    const xml = `<FlexQueryResponse type="AF"><FlexStatements count="1">
      <FlexStatement accountId="U7" toDate="20260827">
        <AccountInformation accountId="U7" currency="USD" />
        <OpenPositions>
          <OpenPosition currency="USD" symbol="T" assetCategory="STK" levelOfDetail="SUMMARY"
            fxRateToBase="1" position="1" markPrice="10" positionValue="10" multiplier="1"
            costBasisMoney="8" fifoPnlUnrealized="2" />
        </OpenPositions>
        <NAVSummary>
          <EquitySummaryByReportDateInBase reportDate="20260826" cash="5" total="105" />
          <EquitySummaryByReportDateInBase reportDate="20260827" cash="5" total="110" />
        </NAVSummary>
      </FlexStatement>
    </FlexStatements></FlexQueryResponse>`
    const data = parseFlexStatement(xml)
    expect(data.navHistory).toHaveLength(2)
    expect(data.account.derived).toBe(false)
    expect(data.account.netLiquidation).toBe(110)
    expect(data.account.dayChange).toBe(5)
  })
})

describe('mergeNavHistory', () => {
  it('de-duplicates by date with incoming winning, sorted ascending', () => {
    const merged = mergeNavHistory(
      [
        { date: '2026-08-01', value: 100 },
        { date: '2026-08-02', value: 200 },
      ],
      [
        { date: '2026-08-02', value: 250 },
        { date: '2026-08-03', value: 300 },
      ],
    )
    expect(merged).toEqual([
      { date: '2026-08-01', value: 100 },
      { date: '2026-08-02', value: 250 },
      { date: '2026-08-03', value: 300 },
    ])
  })
})

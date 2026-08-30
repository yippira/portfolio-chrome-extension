# IBKR Portfolio Tracker

A **read-only** Chrome extension that shows your Interactive Brokers portfolio —
positions, account value, and value-over-time — using IBKR's **Flex Web Service**.

Think of it as a small, private, local version of the kind of dashboard Joseph
Carlson uses. Nothing is hosted; nothing leaves your machine.

## Why Flex Web Service?

| | Flex Web Service (this extension) | Client Portal API |
| --- | --- | --- |
| Can place trades | **No, ever** | Yes (if you enable it) |
| Needs your password | No | Yes, at login |
| Extra software running | None | A local Java gateway, re-login ~daily |
| Data freshness | End-of-day (updated a few times/day) | Real-time |

For "review my portfolio" this is the right trade-off, and it is the safest
option available.

## Setup

### 1. Create an Activity Flex Query (in IBKR Client Portal)

1. **Performance & Reports → Flex Queries → Activity Flex Query → +**
2. Enable these sections (defaults are fine for each):
   - **Account Information**
   - **Open Positions** — level of detail *Summary*
   - **Change in NAV**
   - **Cash Report**
   - **Net Asset Value (NAV) in Base** *(older accounts: "Equity Summary in Base" — this powers the value chart and gives exact net-liq / cash / day-change)*
   - **Cash Transactions** *(lets the chart separate deposits from investment return)*
3. **Period:** `Last 365 Calendar Days`
4. **Format:** `XML`; **Date/Time format:** default; turn on **Include Base Currency**.
5. Save. Note the **Query ID** (the number next to the query name).

### 2. Generate a Flex Web Service token

**Settings → Account Settings → Flex Web Service** → enable → **Generate token**.
Copy it immediately (it is shown once). Tokens last ~1 year.

### 3. Build and load the extension

```bash
npm install
npm run build          # outputs dist/  (also generates icons/)
```

Then in Chrome:

1. `chrome://extensions` → enable **Developer mode**
2. **Load unpacked** → select the `dist/` folder
3. Click the extension → **Open settings** → paste the **token** and **Query ID** →
   **Test connection** → **Save**

The first statement is fetched right after you save. After that it refreshes on the
schedule you pick (hourly by default).

### Development

```bash
npm run dev            # Vite + HMR; load dist/ unpacked and it live-reloads
npm test               # parser unit tests (vitest)
npm run typecheck
```

## What you get (v1)

- **Popup** — net liquidation value, day change, last-updated time.
- **Dashboard** (full page) — account summary cards; an **allocation doughnut**
  (every position by weight + market value) next to a **SPY / QQQ** intraday
  strip; a portfolio-value chart with range toggles; and a sortable positions
  table (market value, cost basis, unrealized P/L, portfolio weight).
- **Privacy mode** — blur every monetary amount (percentages stay). Toggle with
  the eye button in the popup/dashboard or `Alt+Shift+H`.
- **Value vs Return** — the value chart's % includes deposits; switch to *Return*
  for a time-weighted "growth of 1" curve that strips external cash flows out
  (needs the Cash Transactions section for dated flows).
- **Per-position day move** — live-priced rows show today's % change vs prior
  close, coloured, with a matching dot on the price.
- **Qualtrim link** — each stock/ETF ticker links to its Qualtrim insights page.
- **Daily snapshots** — each fetch stores a per-position snapshot in
  `chrome.storage.local`, so per-position history charts can be added later even
  though Flex only returns account-level NAV history.

## Holding signals (optional)

Enable **Holding signals** in settings for a per-holding screening indicator. It
sends only your ticker symbols to Yahoo Finance, on its own slow timer (default
4 h, no IBKR call), and caches the result locally.

- **Compact row indicator** — a tone dot + a few glyphs on each positions row
  (e.g. `↓` below the 200-day average, `◆` earnings soon, `≋` unusual volume).
  Tap it for the full breakdown.
- **Drawer** — 50/200-day averages and % distance, golden/death cross, RSI-14,
  52-week range bar, volume ratio, projected ex-dividend / best-effort earnings
  date, recent headlines with naive keyword flags (downgrade, beats, lawsuit…).
- **Signals screen** — the `Signals` tab compares every holding in one sortable
  table and shows a "N of M holdings flagged" count.
- **Manual fair-value target** — paste a number (e.g. from Qualtrim) on any
  holding to track live discount / premium vs. that target.

Earnings dates come from an endpoint that Yahoo often gates, so that one is
best-effort; everything derived from the daily price chart is reliable.

## Live quotes (optional)

Flex data is end-of-day (often T-1/T-2). Enable **Blend live quotes** in settings
to overlay current prices so the overview tracks intraday:

- Holdings, quantities and **cost basis** always come from the Flex statement.
  Only the *price* is refreshed — market value and unrealized P/L are recomputed.
- Prices come from **Yahoo Finance** (`query1.finance.yahoo.com`), with **Stooq**
  as a fallback for US tickers. Your **ticker symbols** (not account numbers, not
  position sizes) are sent to get quotes. Quotes are typically ~15 min delayed.
- Stocks / ETFs / funds are re-priced. Options, bonds and anything without
  coverage keep their statement value (shown without the live dot).
- FX rates (e.g. USD→SGD) are fetched the same way to keep the overview in base
  currency.
- Re-pricing runs on its own timer (default 15 min) and makes **no IBKR call**,
  so it doesn't count against Flex rate limits.
- Quote cache lives in `chrome.storage.session` (memory only, gone when the
  browser closes).

It will not match IBKR's live page exactly — trades made today aren't in Flex
yet, and price marks differ slightly. See the `--fix` discussion in the repo
history for the full list of caveats.

## Security model

- Permissions requested: only `storage` and `alarms`. No `tabs`, no `scripting`,
  no content scripts, no remote code.
- Network access limited to `interactivebrokers.com` (always) and, only when live
  quotes are enabled, `query1/2.finance.yahoo.com` and `stooq.com`. All requests
  are made from the background service worker.
- The Flex token and all portfolio data live in `chrome.storage.local` — this
  machine, this browser profile only (never `storage.sync`). `storage.local` is
  **not encrypted at rest**; it is protected at the level of your browser profile.
- The Flex Web Service cannot trade and never receives your account password. If a
  token is ever leaked, revoke it in Client Portal — the blast radius is
  "someone can read this one report".

## Architecture

```
src/
  background/service-worker.ts   alarms, refresh orchestration, message router
  lib/
    models.ts                    normalized Account / Position / NavPoint types
    storage.ts                   typed chrome.storage wrappers + history merge
    messaging.ts                 typed UI <-> worker message contract
    format.ts                    currency / percent / date formatters
    providers/
      types.ts                   PortfolioProvider interface + typed errors
      index.ts                   getActiveProvider() factory
      flex/                      Flex Web Service implementation
    quotes/
      yahoo.ts  stooq.ts         quote fetchers
      symbolMap.ts               IBKR -> Yahoo symbol / FX pair mapping
      index.ts                   cache + fallback orchestration
      enrich.ts                  overlay quotes onto a statement snapshot
  ui/
    shared/                      theme, usePortfolio hook, helpers
    dashboard/  popup/  options/  three React entry points
```

The UI and background code depend only on the `PortfolioProvider` interface and
`getActiveProvider()`. Adding a live **Client Portal** provider later means adding
one folder under `providers/` and a setting to choose it — no UI changes.

## Roadmap (not built yet)

- Per-position **performance** charts from the stored daily snapshots
- Realized P/L and dividend income
- Live **Client Portal** provider for exact intraday data (vs. the quote blend)
- Android build (Capacitor wrapper — see `mobile/`)

### Holding signals — remaining phases

Phase 1 (chart-derived signals + best-effort earnings/ex-div + news) and the
manual fair-value target are **built** — see "Holding signals" above. Still to do:

**Phase 2 — best-effort / from fundamentals**

- Analyst **rating + price-target gap**, **PEG / forward P/E**, **FCF yield** —
  shown as informational chips, hidden when Yahoo doesn't return them
- A "crossed your target" alert (needs the alerting work below)

**Phase 3 — Qualtrim integration (extension only, grey area)**

Qualtrim has no public API. An extension with a host permission for
`qualtrim.com` could read the logged-in user's own data (fair value, quality /
dividend-safety scores) from its internal API and use that as the signal.
Powerful, but undocumented, fragile, and against Qualtrim's ToS for automated
access — a personal-use judgement call. Not possible in the Android app without
also logging into Qualtrim in a WebView.

### QQQ research screener (future)

Run the Phase-1 signals across **all ~100 Nasdaq-100 holdings** (constituent
list from Yahoo or a bundled static list), rank them, and surface a short list of
names worth researching — filtered by the criteria you care about (e.g. below
200-DMA + earnings not imminent + reasonable forward P/E). Separate screen from
the portfolio views.

### Alerting

Push a notification (extension: `chrome.notifications`; Android: local
notification) when a signal fires for a holding — earnings tomorrow, price
crossed a manual target, RSI < 30, a flagged headline.

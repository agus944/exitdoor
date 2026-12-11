# ExitDoor — can you actually sell it?

**Position exit & liquidity reality checker for long-tail Solana tokens.**
Your balance says one number. The pool will pay another.

Built new during the Superteam Earn × CoinGecko **“Long Tail”** hackathon
(Trading & Financial Markets track), December 2026. Market data by
[CoinGecko](https://www.coingecko.com). Read-only: no wallet connect, no signing,
no transactions, no seeds — ever.

**Live app:** https://exitdoor.vercel.app
**Repository:** https://github.com/agus944/exitdoor

**Demo video:** https://youtu.be/ZVRhPMzOe2c

![Landing](docs/screenshots/01-landing.png)

## The problem, with live numbers (11 Dec 2026)

Long-tail holders are shown a price × balance and a market cap. Neither is money
waiting to buy. Checked live while building this (full log: `docs/smoke-2026-12-11.txt`):

- **BONK** — $163,971,419 CoinGecko market cap, deepest *credible* pool $188,091.
  A $25,000 position (0.015% of market cap!) models to **$19,711 one-shot —
  78.8% of mark, 21.0% price impact**. Max sale at 2% impact: about $1,919.
- **USDC pool list** — the largest pools by reported `reserve_in_usd` included a
  **$9,834,135,893 “GRAM / USDC” pool with 27 transactions in 24h** and multi-billion
  “MONERO/USDC”, “TAO/USDC” pools. Their reserves are priced by worthless
  counter-tokens. Any tool that naively picks the “deepest pool” lies to its user.
  ExitDoor rejected **39 of 40** pools and kept the real $14.1M SOL/USDC pool.

![BONK exit](docs/screenshots/02-bonk-exit.png)
![Rejected mirage pools](docs/screenshots/04-rejected-mirage-pools.png)

## Quickstart (judge path — no install, no key needed)

Requires Node ≥ 18. Zero dependencies, no CDN, no build step.

```bash
npm start          # → http://localhost:4173
npm test           # 15 unit tests (math, screen, parsing, auth, validation)
npm run smoke      # live smoke test against BONK / JUP / USDC real mints
```

Click a live example, or paste any Solana mint + position size (USD or tokens),
optional pool fee (bps), clip target, and an optional **public** wallet address.
Reports are shareable by URL and exportable as Markdown/JSON.

Optional configuration — copy `.env.example` to `.env`:

| Variable | Effect |
|---|---|
| `COINGECKO_API_KEY` | Server-side CoinGecko key (never sent to the browser). Also switches pool data to the official CoinGecko onchain endpoint. |
| `COINGECKO_PLAN` | `demo` (default with a key) · `analyst` · `pro` |
| `SOLANA_RPC_URL` | Mainnet JSON-RPC. A provider RPC enables `getTokenLargestAccounts` concentration, which the public endpoint disables. |
| `PORT` | Default 4173 |

Without a key it uses CoinGecko's keyless public endpoints (IP rate limits;
verified live 2026-12-11) with caching, polite 429 backoff and stale-cache
labelling. If a source is unavailable the report says so — numbers are never invented.

## What a report contains

Verdict (WIDE DOOR → PAINTED DOOR / NO DOOR) · modelled one-shot proceeds vs mark ·
price impact & slippage cost · max sale at 1/2/5% impact · days-to-exit at 5/10% of
screened 24h volume · market-cap ÷ liquidity · SVG impact curve · clip plan with
pacing hint · risk flags (mint/freeze authority, concentration, thin/new/stale pool,
volume ≫ liquidity, unlisted) · credible **and rejected** pool table with reasons ·
on-chain mint card · per-source timestamps and status · Markdown/JSON export.

![USDC stress test](docs/screenshots/03-usdc-pool-screen.png)

## How CoinGecko API is used

CoinGecko is the valuation and identity core — not a price sticker:

1. `GET /simple/token_price/solana` — price, market cap, 24h volume/change,
   last-updated. **This price drives mark value, token amount, impact dollars,
   market-cap share and the pool-price sanity check.**
2. `GET /coins/solana/contract/{mint}` — listing identity (id, name, symbol, rank,
   categories, FDV, circulating supply). An unlisted mint is flagged, and only then
   does valuation fall back to the screened pool price, clearly labelled.
3. `GET /simple/price?ids=solana` — position value in SOL.
4. With a key: `GET /onchain/networks/solana/tokens/{mint}/pools` (official
   CoinGecko onchain endpoint, `include=dex,base_token,quote_token`).
   Auth follows docs.coingecko.com: Demo = `api.coingecko.com` + `x-cg-demo-api-key`;
   Analyst/Pro = `pro-api.coingecko.com` + `x-cg-pro-api-key`.
5. **The credible-pool screen is CoinGecko-powered:** a pool only counts as an exit
   if its counter-asset carries a CoinGecko coin id and its price is within 25% of
   the CoinGecko reference. That single rule kills the billion-dollar mirages above.

Keyless fallback for pools only: GeckoTerminal public API (CoinGecko's onchain
product), attributed separately in the UI. “Data by CoinGecko” appears in the header,
valuation card, sources card, footer and exports.

## How Solana is used

Direct mainnet JSON-RPC reads (configurable `SOLANA_RPC_URL`), finalized commitment:

- `getAccountInfo` (jsonParsed) — proves the address is really an SPL mint;
  decimals, supply, **mint authority, freeze authority**, token program, slot.
- `getTokenLargestAccounts` — supply concentration (top 1 / top 10), with the
  caveat that accounts ≠ people and LP/exchange accounts may be included. The public
  endpoint disables this method; ExitDoor shows that honestly instead of faking it.
- `getTokenAccountsByOwner` — optional public wallet's balance of this mint.
- Base58 + 32-byte address validation before any network call.

Non-mints and non-existent accounts get explicit errors, not empty dashboards.

## Methodology & assumptions (printed on every report)

Constant-product approximation from the deepest credible pool's `reserve_in_usd`:
token side `T` and quote side `Q` are each half the reserve at spot. Selling mark
value `V` with fee `f` returns `Q·V(1−f)/(T+V(1−f))`; ex-fee price impact is
`V/(T+V)`; the largest sale at impact `p` is `T·p/(1−p)` (unit-tested, including
hand-checked values and formula inversion).

Limits, stated out loud: CLMM/concentrated-liquidity tick ranges are not visible in
reserve totals (real depth near spot may be better, beyond the range far worse);
aggregator routing across pools, MEV/sandwiching, priority fees, transfer
hooks/taxes and price moves are excluded; clip plans assume liquidity replenishes,
which is never guaranteed; pool pages are capped at 2 API pages. This is a reality
check, not a quote, and not financial advice.

An offline synthetic sample exists for UI testing only — banner-labelled
“SYNTHETIC … invented numbers”, never presented as live.

## Architecture

```
server.mjs          zero-dep Node HTTP server, .env loader, JSON API
api/*.mjs           Vercel Function entry points reusing the same handler
vercel.json         static public/ output + function duration
lib/core.mjs        pure math, pool screen, risk flags, verdicts (unit-tested)
lib/providers.mjs   CoinGecko / GeckoTerminal / Solana RPC, cache + backoff
lib/analyze.mjs     report assembly, examples, synthetic sample
public/             no-CDN responsive UI, SVG impact curve, exports
test/core.test.mjs  node:test suite (15 tests)
scripts/smoke.mjs   live smoke test, real mints
docs/               screenshots, demo video, dated smoke log
```

API: `GET /api/analyze?mint=&amount=&mode=usd|tokens&feeBps=&targetImpactPct=&wallet=`
· `GET /api/health` · `GET /api/examples` · `GET /api/sample` (synthetic).

## Safety

Read-only by design. Keys stay server-side and are never logged; `.env` is
gitignored. The only wallet input is a public address. Nothing here can sign,
approve, swap or transfer.

MIT licensed.

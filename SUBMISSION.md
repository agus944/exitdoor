# Superteam Earn submission — Long Tail (Trading & Financial Markets)

> Field-by-field, siap copy. Listing HUMAN_ONLY — Agusti yang submit sendiri.
> Satu-satunya yang masih kosong: link video. Jangan submit sebelum link video diisi.

## Track

Trading & Financial Markets

## Project name

ExitDoor — can you actually sell it?

## One-line pitch

Paste a Solana mint and a position size; ExitDoor values it with CoinGecko, screens out billion-dollar mirage pools, reads the mint on Solana mainnet, and tells you what a sale would actually return.

## Description / problem

Long-tail holders see price × balance and a market cap. Neither is money waiting to buy. Live on 11 Dec 2026: BONK had a $164M CoinGecko market cap but a $188k deepest credible pool — a $25,000 position (0.015% of market cap) models to $19,711 one-shot, 78.8% of mark. Worse, the "deepest" USDC pools by reported reserve included a $9.8B GRAM/USDC pool with 27 transactions in 24h, priced by a worthless counter-token. ExitDoor rejects those mirages (39 of 40 in that check), then models proceeds, price impact, max sale at 1/2/5% impact, days-to-exit, a clip plan and risk flags — with every assumption printed on the report. Read-only: no wallet connect, no signing, no transactions.

## How CoinGecko API is used (API role)

CoinGecko is the valuation and identity core. `/simple/token_price/solana` (price, market cap, 24h volume/change) drives mark value, token amount, impact dollars and pool-price sanity; `/coins/solana/contract/{mint}` gives listing identity/rank/FDV and detects unlisted mints; `/simple/price?ids=solana` values the position in SOL. With a key, pools come from the official CoinGecko onchain endpoint `/onchain/networks/solana/tokens/{mint}/pools` (Demo and Analyst/Pro auth both supported, key server-side only); keyless, pool data falls back to GeckoTerminal public API (CoinGecko's onchain product), attributed separately. Crucially, the credible-pool screen requires the counter-asset to be CoinGecko-identified and the pool price within 25% of the CoinGecko reference — that is what kills self-priced fake liquidity. "Data by CoinGecko" attribution appears wherever CoinGecko data is shown.

## How Solana is used

Direct mainnet JSON-RPC, finalized: `getAccountInfo` jsonParsed (proves SPL mint; decimals, supply, mint/freeze authority, token program, slot), `getTokenLargestAccounts` concentration with accounts≠people caveat (honestly shown as unavailable on the public endpoint, which disables it; provider RPC enables it), optional `getTokenAccountsByOwner` for a public wallet's balance, base58/32-byte validation.

## Built during the hackathon

New project, built December 2026 for Long Tail. Zero dependencies, Node ≥18, `npm start`, 15 unit tests, live smoke log in repo.

## Live app / demo link

https://exitdoor.vercel.app

## Public GitHub repository

https://github.com/agus944/exitdoor

## Demo video (≤3 min, YouTube/Loom/X)

[KOSONG — isi setelah video diunggah. File lokal: docs/exitdoor-demo.mp4, 91 detik]

## Team

Agusti Randa — Superteam `white-awkward-21` · X @Jonhold22 · GitHub Agus944

## X handles (required field)

@Jonhold22

## Feedback for CoinGecko / Superteam

The onchain pool data is excellent, but `reserve_in_usd` for pools with self-priced counter-tokens can be billions of dollars of fiction (e.g. a $9.8B "GRAM/USDC" pool with 27 tx/24h on 11 Dec). A credibility/verified-counter-asset flag, or reserve split per side, would make every downstream tool safer. Also: keyless access made it possible to start building before Analyst keys arrived — please keep it.

## Honest limitations

Constant-product approximation from reserve totals; CLMM tick ranges, routing, MEV, taxes/hooks excluded and stated in-app. A reality check, not a quote; not financial advice.

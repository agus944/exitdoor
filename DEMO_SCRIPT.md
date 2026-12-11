# Demo script & storyboard — ExitDoor (≤3 minutes)

Local captioned cut already rendered: `docs/exitdoor-demo.mp4` — **91 seconds**, 1280×720,
burned-in captions, no voiceover (safe to upload as-is; voiceover below is optional).
Frames are real renders of the live app on 11 Dec 2026, not mockups.

| Time | On screen | Caption / voiceover |
|---|---|---|
| 0:00–0:08 | Title card, door mark | "Can you actually sell it? ExitDoor — position exit & liquidity reality checker for long-tail Solana tokens. Your balance says one number. The pool will pay another." |
| 0:08–0:18 | Live app, BONK example loaded | "Live example, 11 Dec 2026: paste a Solana mint and a position size. No wallet connect, no signing — read-only." |
| 0:18–0:30 | Verdict + valuation | "BONK: $164M CoinGecko market cap. A $25,000 one-shot sale models to $19,711 — 78.8% of mark, 21% impact." |
| 0:30–0:42 | Exit capacity + impact curve | "CoinGecko drives valuation; capacity shows max sale at 1/2/5% impact, days-to-exit and the impact curve." |
| 0:42–0:53 | Clip plan + risk flags | "A clip plan with honest caveats, plus risk flags from the mint account read directly on Solana mainnet." |
| 0:53–1:06 | USDC pool table, rejected mirages | "The screen: 39 of 40 USDC pools rejected — including a $9.8B 'reserve' priced by a worthless counter-token." |
| 1:06–1:17 | Methodology card | "Constant-product model, assumptions printed on every report. CLMM ranges, routing and MEV excluded — said out loud. Zero dependencies: npm start. 15 unit tests." |
| 1:17–1:31 | Close card | "Market cap is not money waiting to buy. Check the door before you need it. ExitDoor — data by CoinGecko." |

## If re-recording live (optional, better)
1. `npm start`, open localhost:4173, click **BONK — long-tail meme** (values will differ from 11 Dec — say the live numbers you see, never the script's).
2. Scroll: verdict → capacity/curve → clip plan → flags.
3. Click **USDC — pool-screen stress test**, scroll to Pools, linger on rejected rows.
4. Show `npm test` passing, end on methodology. Keep under 3:00. Do not show any .env, key, seed or wallet balance you do not want public.

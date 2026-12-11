// Live smoke test: real mints, real APIs, no keys printed. `npm run smoke`
import { analyze, EXAMPLES } from '../lib/analyze.mjs';
for (const ex of EXAMPLES) {
  const { status, body: r } = await analyze({ mint: ex.mint, amount: ex.amount, mode: 'usd', feeBps: 25, targetImpactPct: 2 });
  console.log(`\n== ${ex.label}  HTTP ${status}  ${new Date().toISOString()}`);
  if (status !== 200) { console.log(r); continue; }
  console.log(`CoinGecko: ${r.coingecko.mode} listed=${r.token.listed} price=${r.token.priceUsd} mcap=${r.coingecko.marketCapUsd} vol24=${r.coingecko.volume24hUsd} SOL=${r.coingecko.solPriceUsd}`);
  console.log(`Pools: ${r.pools.source} found=${r.pools.found} credibleShown=${r.pools.credible.length} error=${r.pools.error||'-'} rejected=${r.pools.rejectedCount}`);
  console.log(`Deepest: ${r.deepestPool?.name} on ${r.deepestPool?.dex} reserve=$${Math.round(r.deepestPool?.reserveUsd||0)} vol24=$${Math.round(r.deepestPool?.volume24hUsd||0)}`);
  console.log(`Solana: mint=${r.solana.isMint} decimals=${r.solana.decimals} supply=${r.solana.supplyUi} mintAuth=${!!r.solana.mintAuthority} freezeAuth=${!!r.solana.freezeAuthority} slot=${r.solana.slot} largest=${r.solana.largest?'ok':'unavailable (public RPC)'}`);
  console.log(`Exit $${ex.amount}: ${r.verdict.grade} proceeds=$${r.estimate?.proceedsUsd.toFixed(2)} (${r.estimate?.proceedsPctOfMark.toFixed(2)}% of mark) impact=${r.estimate?.priceImpactPct.toFixed(2)}% clips=${r.plan?.clips}`);
}

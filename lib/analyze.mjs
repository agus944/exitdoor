import { estimateSell, maxSellForImpact, daysToExit, exitPlan, impactCurve, screenPool, riskFlags, verdict, isSolanaAddress, clamp, num } from './core.mjs';
import { coingeckoToken, poolsFor, solanaMint, walletBalance } from './providers.mjs';

export const EXAMPLES = [ // mints verified from CoinGecko platforms.solana, 2026-12-11
  { label: 'BONK — long-tail meme', mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263', amount: 25000 },
  { label: 'JUP — liquid Solana DeFi', mint: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN', amount: 25000 },
  { label: 'USDC — pool-screen stress test', mint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', amount: 250000 },
];

export function buildReport({ mint, cg, poolsRes, mintInfo, wallet, amount, mode, feeBps, targetImpactPct, synthetic = false }) {
  const pools = (poolsRes.pools || []).map(p => ({ ...p, ...screenPool(p, { referencePriceUsd: cg?.priceUsd }) }));
  const credible = pools.filter(p => p.credible).sort((a,b) => b.reserveUsd - a.reserveUsd);
  const rejected = pools.filter(p => !p.credible).sort((a,b) => (b.reserveUsd||0) - (a.reserveUsd||0));
  const pool = credible[0] || null;
  const mostActive = [...credible].sort((a,b) => (b.volume24hUsd||0) - (a.volume24hUsd||0))[0] || null;
  // CoinGecko drives valuation when listed; screened pool price only as labelled fallback.
  const priceUsd = cg?.priceUsd > 0 ? cg.priceUsd : (pool?.tokenPriceUsd > 0 ? pool.tokenPriceUsd : null);
  const priceSource = cg?.priceUsd > 0 ? 'CoinGecko' : pool ? 'screened pool (not CoinGecko-listed)' : null;
  let markUsd = null, tokenAmount = null;
  if (mode === 'tokens') { tokenAmount = amount; markUsd = priceUsd ? amount * priceUsd : null; }
  else { markUsd = amount; tokenAmount = priceUsd ? amount / priceUsd : null; }
  const screenedVolume24h = credible.reduce((s,p)=>s+(p.volume24hUsd||0),0) || null;
  const screenedReserve = credible.reduce((s,p)=>s+(p.reserveUsd||0),0) || null;
  const est = pool && markUsd ? estimateSell({ markUsd, reserveUsd: pool.reserveUsd, feeBps }) : null;
  const report = {
    tool: 'ExitDoor', synthetic, generatedAt: new Date().toISOString(), mint,
    inputs: { amount, mode, feeBps, targetImpactPct, wallet: wallet?.wallet || null },
    token: { name: cg?.name || pool?.[pool.base.address===mint?'base':'quote']?.name || null,
      symbol: cg?.symbol || null, coingeckoId: cg?.id || null, listed: !!cg?.listed,
      priceUsd, priceSource, image: cg?.image || null, marketCapRank: cg?.marketCapRank ?? null,
      categories: cg?.categories || [] },
    coingecko: cg, solana: mintInfo, wallet: wallet || null,
    position: { markUsd, tokenAmount,
      markInSol: markUsd && cg?.solPriceUsd ? markUsd / cg.solPriceUsd : null,
      pctOfOnChainSupply: tokenAmount && mintInfo?.supplyUi ? tokenAmount / mintInfo.supplyUi * 100 : null,
      pctOfMarketCap: markUsd && cg?.marketCapUsd ? markUsd / cg.marketCapUsd * 100 : null },
    pools: { source: poolsRes.source || null, endpoint: poolsRes.endpoint || null, at: poolsRes.at,
      error: poolsRes.ok ? null : poolsRes.error, found: pools.length,
      credible: credible.slice(0, 10), rejected: rejected.slice(0, 8),
      rejectedCount: rejected.length, screenedReserveUsd: screenedReserve, screenedVolume24hUsd: screenedVolume24h },
    deepestPool: pool, mostActivePool: mostActive,
    estimate: est,
    capacity: pool ? {
      maxSell1PctUsd: maxSellForImpact(pool.reserveUsd, .01),
      maxSell2PctUsd: maxSellForImpact(pool.reserveUsd, .02),
      maxSell5PctUsd: maxSellForImpact(pool.reserveUsd, .05),
      liquidityToVolume: screenedVolume24h ? pool.reserveUsd / screenedVolume24h : null,
      marketCapToLiquidity: cg?.marketCapUsd ? cg.marketCapUsd / pool.reserveUsd : null,
      daysAt5PctVolume: markUsd ? daysToExit(markUsd, screenedVolume24h, .05) : null,
      daysAt10PctVolume: markUsd ? daysToExit(markUsd, screenedVolume24h, .10) : null,
      volumeBasis: 'sum of 24h volume across screened credible pools returned by the API (up to 2 pages)',
    } : null,
    plan: pool && markUsd ? exitPlan({ markUsd, reserveUsd: pool.reserveUsd, feeBps, targetImpactPct, volume24hUsd: screenedVolume24h }) : null,
    curve: pool ? impactCurve(pool.reserveUsd, feeBps) : [],
    methodology: [
      'Constant-product approximation: token side = quote side = reserve_in_usd / 2 at spot. Proceeds = Q·V(1−fee)/(T+V(1−fee)).',
      'CLMM / concentrated-liquidity pools can be deeper near spot and far thinner beyond the active range — this model does not see tick ranges.',
      'Routing across pools, aggregator splits, MEV/sandwiching, priority fees, taxes/transfer hooks and price moves between quote and trade are NOT included.',
      'Pools are screened: the counter-asset must be CoinGecko-identified and the pool price within 25% of the CoinGecko reference (when listed). Rejected pools are shown, never silently dropped.',
      'Read-only. ExitDoor never connects a wallet, signs, or sends a transaction. Not financial advice.',
    ],
  };
  report.flags = riskFlags({ cg, mint: mintInfo?.isMint ? mintInfo : null, largest: mintInfo?.largest, pool, est, screenedVolume24h });
  report.verdict = verdict(est, pool);
  return report;
}

export async function analyze(q) {
  const mint = String(q.mint || '').trim();
  if (!isSolanaAddress(mint)) return { status: 400, body: { error: 'That is not a valid Solana address (base58, 32 bytes). Check the mint, not the token account.' } };
  const amount = num(q.amount);
  if (!(amount > 0) || amount > 1e15) return { status: 400, body: { error: 'Enter a position size greater than zero.' } };
  const mode = q.mode === 'tokens' ? 'tokens' : 'usd';
  const feeBps = clamp(num(q.feeBps) ?? 25, 0, 5000);
  const targetImpactPct = [1,2,5].includes(num(q.targetImpactPct)) ? num(q.targetImpactPct) : 2;
  const walletAddr = String(q.wallet || '').trim();
  if (walletAddr && !isSolanaAddress(walletAddr)) return { status: 400, body: { error: 'Optional wallet is not a valid Solana public address.' } };
  const [cg, poolsRes, mintInfo, wallet] = await Promise.all([
    coingeckoToken(mint), poolsFor(mint), solanaMint(mint),
    walletAddr ? walletBalance(walletAddr, mint) : Promise.resolve(null),
  ]);
  if (mintInfo?.ok && mintInfo.exists === false)
    return { status: 404, body: { error: 'No account exists for this address on Solana mainnet.', sources: { coingecko: cg, solana: mintInfo } } };
  if (mintInfo?.ok && mintInfo.isMint === false)
    return { status: 422, body: { error: `This account exists but is not an SPL mint (owner ${mintInfo.ownerProgram}). Paste the token mint address.`, sources: { solana: mintInfo } } };
  return { status: 200, body: buildReport({ mint, cg, poolsRes, mintInfo, wallet, amount, mode, feeBps, targetImpactPct }) };
}

/** Clearly-labelled synthetic scenario for UI testing when offline. */
export function sampleReport() {
  const mint = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
  const mk = (name, dex, reserveUsd, volume24hUsd, cgId, days) => ({ address: 'SAMPLE'+name.replace(/\W/g,''), name, dex,
    base: { address: mint, symbol: 'SAMPLE', coingeckoId: null }, quote: { address: 'x', symbol: 'SOL', coingeckoId: cgId },
    counterparty: { symbol: 'SOL', coingeckoId: cgId }, reserveUsd, volume24hUsd, tokenPriceUsd: 0.004,
    createdAt: new Date(Date.now()-days*864e5).toISOString(), tx24h: { buys: 412, sells: 388, buyers: 190, sellers: 171 }, priceChange24hPct: -3.2 });
  return buildReport({ mint, synthetic: true, amount: 8000, mode: 'usd', feeBps: 25, targetImpactPct: 2,
    cg: { ok: true, listed: true, name: 'Sample Long-Tail Token', symbol: 'SAMPLE', id: 'sample', priceUsd: 0.004,
      marketCapUsd: 2400000, volume24hUsd: 61000, change24hPct: -3.2, solPriceUsd: 150, mode: 'SYNTHETIC SAMPLE — not live data', at: new Date().toISOString(), endpoints: [] },
    poolsRes: { ok: true, source: 'SYNTHETIC SAMPLE', at: new Date().toISOString(),
      pools: [mk('SAMPLE / SOL','Raydium',84000,46000,'wrapped-solana',90), mk('SAMPLE / USDC','Orca',31000,15000,'usd-coin',60), mk('SAMPLE / FAKE','Unknown',900000000,2000,null,2)] },
    mintInfo: { ok: true, exists: true, isMint: true, decimals: 6, supplyUi: 600000000, mintAuthority: null, freezeAuthority: null,
      largest: { top1Pct: 18.4, top10Pct: 57.2, accounts: [], caveat: 'Sample only.' }, at: new Date().toISOString() }, wallet: null });
}

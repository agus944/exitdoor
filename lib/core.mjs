// ExitDoor core math & validation — pure, dependency-free, unit-tested.
// Model: constant-product (x*y=k) approximation built from a pool's total
// reserve_in_usd. We assume the two sides are worth roughly half each at spot
// (true by construction for a balanced CP pool at its own price; only an
// approximation for CLMM / concentrated-liquidity pools — see README).

const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
export function decodeBase58(s) {
  if (typeof s !== 'string' || !s.length) return null;
  let n = 0n;
  for (const c of s) {
    const i = B58.indexOf(c);
    if (i < 0) return null;
    n = n * 58n + BigInt(i);
  }
  let zeros = 0; while (zeros < s.length && s[zeros] === '1') zeros++;
  const bytes = [];
  while (n > 0n) { bytes.unshift(Number(n & 255n)); n >>= 8n; }
  return [...Array(zeros).fill(0), ...bytes];
}
export const isSolanaAddress = s => { const b = decodeBase58(String(s||'').trim()); return !!b && b.length === 32; };
export const num = v => { const n = Number(v); return Number.isFinite(n) ? n : null; };
export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** Sell `markUsd` of token into a pool with total reserve `reserveUsd`.
 *  Token side T = reserve/2 (USD at spot), quote side Q = reserve/2.
 *  Fee is taken on input. Returns proceeds, impacts and shortfall. */
export function estimateSell({ markUsd, reserveUsd, feeBps = 25 }) {
  if (!(markUsd > 0) || !(reserveUsd > 0)) return null;
  const fee = clamp(feeBps, 0, 5000) / 10000;
  const T = reserveUsd / 2, Q = reserveUsd / 2;
  const eff = markUsd * (1 - fee);
  const proceedsUsd = Q * eff / (T + eff);
  const priceImpact = markUsd / (T + markUsd);           // ex-fee, avg vs spot
  const shortfall = 1 - proceedsUsd / markUsd;           // fee + impact
  return {
    markUsd, reserveUsd, feeBps: clamp(feeBps,0,5000),
    tokenSideUsd: T, quoteSideUsd: Q,
    proceedsUsd, slippageCostUsd: markUsd - proceedsUsd,
    feeCostApproxUsd: markUsd * fee * (proceedsUsd / Math.max(eff, 1e-12)),
    priceImpactPct: priceImpact * 100,
    shortfallPct: shortfall * 100,
    proceedsPctOfMark: (proceedsUsd / markUsd) * 100,
    avgPriceVsSpotPct: (proceedsUsd / markUsd) * 100,
    poolSharePct: (markUsd / T) * 100, // position vs token side of pool
  };
}
/** Largest mark-value sell whose ex-fee price impact is <= p (0..1). */
export function maxSellForImpact(reserveUsd, p) {
  if (!(reserveUsd > 0) || !(p > 0 && p < 1)) return null;
  const T = reserveUsd / 2;
  return T * p / (1 - p);
}
export function daysToExit(markUsd, volume24hUsd, share) {
  if (!(markUsd > 0) || !(volume24hUsd > 0) || !(share > 0)) return null;
  return markUsd / (volume24hUsd * share);
}
/** Split a position into clips that each stay under target impact,
 *  ASSUMING liquidity fully replenishes between clips (not guaranteed). */
export function exitPlan({ markUsd, reserveUsd, feeBps = 25, targetImpactPct = 2, volume24hUsd = null }) {
  const clipMax = maxSellForImpact(reserveUsd, targetImpactPct / 100);
  if (!clipMax || !(markUsd > 0)) return null;
  const clips = Math.max(1, Math.ceil(markUsd / clipMax));
  const clipUsd = markUsd / clips;
  const one = estimateSell({ markUsd: clipUsd, reserveUsd, feeBps });
  const all = estimateSell({ markUsd, reserveUsd, feeBps });
  return {
    targetImpactPct, clipMaxUsd: clipMax, clips, clipUsd,
    perClipImpactPct: one.priceImpactPct,
    modelledProceedsUsd: one.proceedsUsd * clips,
    modelledSavingVsOneShotUsd: one.proceedsUsd * clips - all.proceedsUsd,
    // Pacing hint: one clip per period where clip <= 10% of that period's volume
    hoursPerClipAt10PctVolume: volume24hUsd > 0 ? (clipUsd / (volume24hUsd * 0.10)) * 24 : null,
    caveat: 'Assumes liquidity and price fully replenish between clips. In a falling or abandoned pool they may not — treat as an upper bound, not a promise.',
  };
}
export function impactCurve(reserveUsd, feeBps = 25, points = 25) {
  if (!(reserveUsd > 0)) return [];
  const T = reserveUsd / 2, out = [];
  for (let i = 0; i < points; i++) {
    const frac = Math.pow(10, -3 + (3.3 * i) / (points - 1)); // 0.1% .. ~200% of token side
    const v = T * frac, e = estimateSell({ markUsd: v, reserveUsd, feeBps });
    out.push({ markUsd: v, priceImpactPct: e.priceImpactPct, proceedsPctOfMark: e.proceedsPctOfMark });
  }
  return out;
}

/** Credible-pool screen. The long tail is full of pools whose reserve_in_usd
 *  is inflated by a worthless counter-token priced by the pool itself
 *  (observed live 2026-12-11: multi-billion-USD "MONERO/USDC" pools).
 *  A pool counts as an exit only if the OTHER side is a CoinGecko-identified
 *  asset and the pool price is sane vs the reference price. */
export function screenPool(pool, { referencePriceUsd = null } = {}) {
  const reasons = [];
  if (!(pool.reserveUsd > 0)) reasons.push('no reserve reported');
  if (!pool.counterparty?.coingeckoId) reasons.push('counter-token not identified by CoinGecko (reserve may be self-priced)');
  if (referencePriceUsd > 0 && pool.tokenPriceUsd > 0) {
    const dev = Math.abs(pool.tokenPriceUsd / referencePriceUsd - 1);
    if (dev > 0.25) reasons.push(`pool price ${(dev*100).toFixed(0)}% away from reference price`);
  }
  return { credible: reasons.length === 0, screenReasons: reasons };
}

export function riskFlags({ cg, mint, largest, pool, est, screenedVolume24h, now = Date.now() }) {
  const f = [];
  const add = (level, title, detail) => f.push({ level, title, detail });
  if (!cg?.listed) add('warn', 'Not listed on CoinGecko', 'No CoinGecko coin page/price for this mint. Valuation falls back to the screened pool price — verify the mint character by character.');
  if (mint?.mintAuthority) add('warn', 'Mint authority still active', `A key (${mint.mintAuthority}) can create new supply. Legitimate for some assets (e.g. stablecoins), fatal for others.`);
  if (mint?.freezeAuthority) add('warn', 'Freeze authority still active', `A key (${mint.freezeAuthority}) can freeze token accounts, which can block a sale entirely.`);
  if (mint && !mint.mintAuthority && !mint.freezeAuthority) add('ok', 'Mint & freeze authorities revoked', 'Read directly from the mint account on Solana mainnet.');
  if (largest?.top1Pct != null) {
    if (largest.top1Pct >= 25) add('bad', 'One account holds a large share', `Largest token account = ${largest.top1Pct.toFixed(1)}% of supply; top 10 = ${largest.top10Pct?.toFixed(1)}%. Accounts are not people — an LP or exchange account may be included.`);
    else if (largest.top10Pct >= 50) add('warn', 'Supply is concentrated', `Top 10 token accounts = ${largest.top10Pct.toFixed(1)}% of supply (accounts ≠ people; LP may be included).`);
  }
  if (!pool) { add('bad', 'No credible exit pool found', 'No screened pool with a CoinGecko-identified counter-asset. There may be no realistic on-chain exit at any size.'); return f; }
  if (pool.reserveUsd < 10000) add('bad', 'Very thin liquidity', `Deepest credible pool reserve is under $10k.`);
  else if (pool.reserveUsd < 100000) add('warn', 'Thin liquidity', `Deepest credible pool reserve is under $100k.`);
  if (pool.volume24hUsd > pool.reserveUsd * 3) add('warn', 'Volume far exceeds liquidity', '24h volume is >3× the pool reserve — churn, incentives or wash trading can make volume a poor guide to exit capacity.');
  if (pool.volume24hUsd != null && pool.volume24hUsd < 1000) add('warn', 'Almost no trading', 'Under $1k traded in 24h in the deepest credible pool; price may be stale.');
  const ageDays = pool.createdAt ? (now - Date.parse(pool.createdAt)) / 864e5 : null;
  if (ageDays != null && ageDays < 7) add('warn', 'Brand-new pool', `Deepest credible pool is ${ageDays.toFixed(1)} days old. New liquidity can leave as fast as it arrived.`);
  if (est?.priceImpactPct >= 10) add('bad', 'Your size moves the price hard', `Modelled price impact ${est.priceImpactPct.toFixed(1)}% for a one-shot sale.`);
  else if (est?.priceImpactPct >= 2) add('warn', 'Noticeable price impact', `Modelled price impact ${est.priceImpactPct.toFixed(1)}% for a one-shot sale.`);
  else if (est) add('ok', 'Size fits the pool', `Modelled price impact ${est.priceImpactPct.toFixed(2)}% for a one-shot sale.`);
  if (cg?.marketCapUsd > 0 && pool.reserveUsd > 0 && cg.marketCapUsd / pool.reserveUsd > 500)
    add('warn', 'Market cap dwarfs on-chain liquidity', `CoinGecko market cap is ${Math.round(cg.marketCapUsd/pool.reserveUsd)}× the deepest credible pool. Market cap is not money waiting to buy.`);
  return f;
}
export function verdict(est, pool) {
  if (!pool || !est) return { grade: 'NO DOOR', tone: 'bad', line: 'No credible on-chain exit was found for this mint.' };
  const p = est.proceedsPctOfMark;
  if (p >= 98) return { grade: 'WIDE DOOR', tone: 'ok', line: 'This size should exit close to mark value in the deepest credible pool.' };
  if (p >= 92) return { grade: 'NARROW DOOR', tone: 'warn', line: 'You can probably sell, but a one-shot sale gives up real money. Consider clips.' };
  if (p >= 75) return { grade: 'TIGHT SQUEEZE', tone: 'warn', line: 'Mark value is optimistic. A one-shot sale loses a large slice to impact.' };
  return { grade: 'PAINTED DOOR', tone: 'bad', line: 'The balance looks like money, but this pool cannot pay anything close to it at once.' };
}

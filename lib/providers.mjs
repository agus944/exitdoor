// Data providers: CoinGecko (core), GeckoTerminal public pools (fallback when
// no CoinGecko key), Solana mainnet JSON-RPC (read-only). No keys are ever
// sent to the browser; everything runs server-side.
import { num } from './core.mjs';

const cache = new Map();
export async function cached(key, ttlMs, fn) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return { ...hit.value, cached: true };
  try {
    const value = await fn();
    if (value?.ok) cache.set(key, { at: Date.now(), value });
    else if (hit) return { ...hit.value, cached: true, stale: true, note: `live refresh failed (${value?.error||'error'}); showing cached copy` };
    return value;
  } catch (e) {
    if (hit) return { ...hit.value, cached: true, stale: true, note: `live refresh failed (${e.message}); showing cached copy` };
    return { ok: false, error: e.message };
  }
}
async function getJson(url, headers = {}, timeoutMs = 12000, attempt = 0) {
  const r = await fetch(url, { headers: { accept: 'application/json', 'user-agent': 'ExitDoor/0.1 (Superteam Long Tail hackathon)', ...headers }, signal: AbortSignal.timeout(timeoutMs) });
  if ((r.status === 429 || r.status >= 500) && attempt < 2) { // polite backoff, then honest failure
    const wait = Math.min(6000, (Number(r.headers.get('retry-after')) || 0) * 1000 || 1200 * (attempt + 1));
    await new Promise(x => setTimeout(x, wait)); return getJson(url, headers, timeoutMs, attempt + 1);
  }
  const text = await r.text();
  let body = null; try { body = JSON.parse(text); } catch {}
  return { status: r.status, body, retryAfter: r.headers.get('retry-after') };
}

// ---- CoinGecko -------------------------------------------------------------
// Official auth (docs.coingecko.com): Demo = api.coingecko.com + x-cg-demo-api-key,
// Pro/Analyst = pro-api.coingecko.com + x-cg-pro-api-key. Keyless public calls
// also work on api.coingecko.com with IP rate limits (verified 2026-12-11).
export function cgConfig(env = process.env) {
  const key = env.COINGECKO_API_KEY || '';
  const plan = (env.COINGECKO_PLAN || '').toLowerCase();
  if (key && ['pro','analyst','basic','paid'].includes(plan))
    return { base: 'https://pro-api.coingecko.com/api/v3', headers: { 'x-cg-pro-api-key': key }, mode: `CoinGecko ${plan} key`, hasKey: true };
  if (key) return { base: 'https://api.coingecko.com/api/v3', headers: { 'x-cg-demo-api-key': key }, mode: 'CoinGecko Demo key', hasKey: true };
  return { base: 'https://api.coingecko.com/api/v3', headers: {}, mode: 'CoinGecko keyless public', hasKey: false };
}
export async function coingeckoToken(mint) {
  return cached(`cg:${mint}`, 60_000, async () => {
    const c = cgConfig();
    const at = new Date().toISOString();
    const priceUrl = `${c.base}/simple/token_price/solana?contract_addresses=${mint}&vs_currencies=usd&include_market_cap=true&include_24hr_vol=true&include_24hr_change=true&include_last_updated_at=true`;
    const p = await getJson(priceUrl, c.headers);
    if (p.status === 429) return { ok: false, error: 'CoinGecko rate limit (429). Add COINGECKO_API_KEY or retry shortly.', status: 429, at, mode: c.mode };
    const row = p.body?.[mint] || Object.values(p.body || {})[0] || null;
    // Identity / listing check (also catches listed coins with no price row)
    let coin = null, coinStatus = null;
    const k = await cached(`cgcoin:${mint}`, 600_000, async () => {
      const r = await getJson(`${c.base}/coins/solana/contract/${mint}`, c.headers);
      return r.status === 200 && r.body?.id ? { ok: true, coin: r.body, status: 200 } : { ok: r.status === 404, coin: null, status: r.status };
    });
    coin = k.coin || null; coinStatus = k.status;
    const sol = await cached('cg:sol', 60_000, async () => {
      const r = await getJson(`${c.base}/simple/price?ids=solana&vs_currencies=usd&include_24hr_change=true&include_last_updated_at=true`, c.headers);
      return r.body?.solana ? { ok: true, solana: r.body.solana } : { ok: false, error: `SOL price HTTP ${r.status}` };
    });
    if (p.status !== 200 && !coin) return { ok: false, error: `CoinGecko HTTP ${p.status}`, status: p.status, at, mode: c.mode };
    return {
      ok: true, at, mode: c.mode, listed: !!(coin || row),
      endpoints: ['/simple/token_price/solana', '/coins/solana/contract/{mint}', '/simple/price?ids=solana'],
      id: coin?.id || null, name: coin?.name || null, symbol: (coin?.symbol || '').toUpperCase() || null,
      image: coin?.image?.small || null, marketCapRank: coin?.market_cap_rank ?? null,
      categories: (coin?.categories || []).filter(Boolean).slice(0, 4),
      priceUsd: num(row?.usd) ?? num(coin?.market_data?.current_price?.usd),
      marketCapUsd: num(row?.usd_market_cap) ?? num(coin?.market_data?.market_cap?.usd),
      volume24hUsd: num(row?.usd_24h_vol) ?? num(coin?.market_data?.total_volume?.usd),
      change24hPct: num(row?.usd_24h_change) ?? num(coin?.market_data?.price_change_percentage_24h),
      fdvUsd: num(coin?.market_data?.fully_diluted_valuation?.usd),
      circulatingSupply: num(coin?.market_data?.circulating_supply),
      lastUpdatedAt: row?.last_updated_at ? new Date(row.last_updated_at * 1000).toISOString() : (coin?.last_updated || null),
      contractStatus: coinStatus,
      solPriceUsd: num(sol.solana?.usd), solChange24hPct: num(sol.solana?.usd_24h_change),
    };
  });
}

// ---- Pools: CoinGecko onchain (with key) -> GeckoTerminal public ----------
export function parsePools(body, mint) {
  const inc = new Map((body?.included || []).map(x => [x.id, x]));
  return (body?.data || []).map(p => {
    const a = p.attributes || {}, rel = p.relationships || {};
    const tok = side => { const id = rel[side]?.data?.id; const t = inc.get(id)?.attributes;
      return { address: t?.address || String(id||'').replace(/^solana_/, ''), symbol: t?.symbol || null, name: t?.name || null, coingeckoId: t?.coingecko_coin_id || null }; };
    const base = tok('base_token'), quote = tok('quote_token');
    const counterparty = base.address === mint ? quote : base;
    return {
      address: a.address, name: a.name, dex: inc.get(rel.dex?.data?.id)?.attributes?.name || rel.dex?.data?.id || null,
      base, quote, counterparty, createdAt: a.pool_created_at || null,
      reserveUsd: num(a.reserve_in_usd), volume24hUsd: num(a.volume_usd?.h24),
      volume1hUsd: num(a.volume_usd?.h1), tokenPriceUsd: num(a.token_price_usd),
      priceChange24hPct: num(a.price_change_percentage?.h24),
      tx24h: a.transactions?.h24 ? { buys: a.transactions.h24.buys, sells: a.transactions.h24.sells, buyers: a.transactions.h24.buyers, sellers: a.transactions.h24.sellers } : null,
      fdvUsd: num(a.fdv_usd),
    };
  }).filter(p => p.address);
}
export async function poolsFor(mint) {
  return cached(`pools:${mint}`, 60_000, async () => {
    const c = cgConfig(), at = new Date().toISOString(), seen = new Map();
    let source = null, endpoint = null, lastError = null;
    const pages = [1, 2];
    if (c.hasKey) { // Official CoinGecko onchain endpoint (docs.coingecko.com)
      for (const page of pages) {
        const u = `${c.base}/onchain/networks/solana/tokens/${mint}/pools?include=dex,base_token,quote_token&page=${page}`;
        const r = await getJson(u, c.headers);
        if (r.status === 200) { source = 'CoinGecko onchain API'; endpoint = '/onchain/networks/solana/tokens/{mint}/pools';
          for (const p of parsePools(r.body, mint)) seen.set(p.address, p); }
        else { lastError = `CoinGecko onchain HTTP ${r.status}`; break; }
      }
    }
    if (!source) { // GeckoTerminal is CoinGecko's onchain product; public API, attributed separately
      for (const page of pages) {
        const r = await getJson(`https://api.geckoterminal.com/api/v2/networks/solana/tokens/${mint}/pools?include=dex,base_token,quote_token&page=${page}`);
        if (r.status === 200) { source = 'GeckoTerminal public API (CoinGecko onchain product)'; endpoint = '/networks/solana/tokens/{mint}/pools';
          const rows = parsePools(r.body, mint); for (const p of rows) seen.set(p.address, p); if (!rows.length) break; }
        else { lastError = `GeckoTerminal HTTP ${r.status}`; break; }
      }
    }
    if (!source) return { ok: false, error: lastError || 'pool data unavailable', at, pools: [] };
    return { ok: true, at, source, endpoint, pools: [...seen.values()], note: c.hasKey && lastError ? lastError : null };
  });
}

// ---- Solana JSON-RPC (read-only) -------------------------------------------
export const rpcUrl = (env = process.env) => env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com';
export async function rpc(method, params) {
  const r = await fetch(rpcUrl(), { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(12000) });
  const body = await r.json().catch(() => null);
  if (body?.error) return { ok: false, error: `${method}: ${body.error.message || body.error.code} (HTTP ${r.status})`, status: r.status };
  if (!r.ok || !body) return { ok: false, error: `${method}: HTTP ${r.status}`, status: r.status };
  return { ok: true, result: body.result };
}
export async function solanaMint(mint) {
  return cached(`mint:${mint}`, 30_000, async () => {
    const at = new Date().toISOString();
    const info = await rpc('getAccountInfo', [mint, { encoding: 'jsonParsed', commitment: 'finalized' }]);
    if (!info.ok) return { ok: false, error: info.error, at };
    const v = info.result?.value;
    if (!v) return { ok: true, at, exists: false, slot: info.result?.context?.slot };
    const parsed = v.data?.parsed;
    if (parsed?.type !== 'mint') return { ok: true, at, exists: true, isMint: false, ownerProgram: v.owner, slot: info.result?.context?.slot };
    const i = parsed.info;
    const supplyRaw = i.supply, decimals = i.decimals;
    let largest = null, largestError = null;
    const lg = await rpc('getTokenLargestAccounts', [mint, { commitment: 'finalized' }]);
    if (lg.ok && lg.result?.value?.length) {
      const total = BigInt(supplyRaw || '0');
      const rows = lg.result.value.map(x => ({ address: x.address, uiAmount: num(x.uiAmountString ?? x.uiAmount),
        pct: total > 0n ? Number((BigInt(x.amount) * 100000n) / total) / 1000 : null }));
      largest = { accounts: rows, top1Pct: rows[0]?.pct ?? null,
        top10Pct: rows.slice(0,10).reduce((s,r)=>s+(r.pct||0),0),
        caveat: 'Token accounts are not people: LP, exchange and program accounts may be included, and one person can hold many accounts.' };
    } else largestError = (lg.error || 'no accounts returned') + ' — getTokenLargestAccounts is disabled/throttled on the public mainnet endpoint; set SOLANA_RPC_URL to a provider RPC to enable concentration.';
    return { ok: true, at, exists: true, isMint: true, slot: info.result?.context?.slot,
      ownerProgram: v.owner, program: v.data?.program, decimals, supplyRaw,
      supplyUi: supplyRaw != null ? Number(BigInt(supplyRaw)) / 10 ** decimals : null,
      mintAuthority: i.mintAuthority || null, freezeAuthority: i.freezeAuthority || null,
      isInitialized: i.isInitialized, largest, largestError };
  });
}
export async function walletBalance(wallet, mint) {
  const r = await rpc('getTokenAccountsByOwner', [wallet, { mint }, { encoding: 'jsonParsed', commitment: 'finalized' }]);
  if (!r.ok) return { ok: false, error: r.error };
  const rows = (r.result?.value || []).map(x => ({ account: x.pubkey,
    uiAmount: num(x.account?.data?.parsed?.info?.tokenAmount?.uiAmountString),
    decimals: x.account?.data?.parsed?.info?.tokenAmount?.decimals }));
  return { ok: true, wallet, accounts: rows, totalUi: rows.reduce((s,x)=>s+(x.uiAmount||0),0), slot: r.result?.context?.slot };
}

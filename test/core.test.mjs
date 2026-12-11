import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estimateSell, maxSellForImpact, daysToExit, exitPlan, screenPool, isSolanaAddress, verdict, impactCurve } from '../lib/core.mjs';
import { parsePools, cgConfig } from '../lib/providers.mjs';
import { buildReport, sampleReport } from '../lib/analyze.mjs';

const near=(a,b,t=1e-6)=>assert.ok(Math.abs(a-b)<t,`${a} !~= ${b}`);
test('constant-product proceeds, hand-checked',()=>{
  // Reserve $100k => T=Q=$50k. Sell $10k, no fee: 50000*10000/60000 = 8333.33
  const e=estimateSell({markUsd:10000,reserveUsd:100000,feeBps:0});
  near(e.proceedsUsd,8333.333333,1e-4); near(e.priceImpactPct,16.666667,1e-4); near(e.slippageCostUsd,1666.666667,1e-4);
});
test('fee reduces proceeds, impact stays ex-fee',()=>{
  const a=estimateSell({markUsd:10000,reserveUsd:100000,feeBps:0});
  const b=estimateSell({markUsd:10000,reserveUsd:100000,feeBps:100});
  assert.ok(b.proceedsUsd<a.proceedsUsd); near(a.priceImpactPct,b.priceImpactPct);
});
test('proceeds can never exceed the quote side',()=>{
  const e=estimateSell({markUsd:1e12,reserveUsd:100000,feeBps:25});
  assert.ok(e.proceedsUsd<=50000 && e.proceedsUsd>49999);
});
test('tiny sale ≈ mark value',()=>{ const e=estimateSell({markUsd:1,reserveUsd:1000000,feeBps:0}); assert.ok(e.proceedsUsd>0.99999); });
test('max sell for impact inverts the impact formula',()=>{
  for(const p of[.01,.02,.05,.2]){ const v=maxSellForImpact(250000,p);
    near(estimateSell({markUsd:v,reserveUsd:250000,feeBps:0}).priceImpactPct,p*100,1e-9); }
});
test('days to exit',()=>{ near(daysToExit(50000,100000,.05),10); assert.equal(daysToExit(1,0,.05),null); });
test('clip plan respects target and beats one-shot (modelled)',()=>{
  const p=exitPlan({markUsd:40000,reserveUsd:100000,feeBps:25,targetImpactPct:2,volume24hUsd:60000});
  assert.ok(p.clips>1 && p.perClipImpactPct<=2.000001 && p.modelledSavingVsOneShotUsd>0);
  assert.match(p.caveat,/not a promise|upper bound/);
});
test('invalid inputs return null, never NaN money',()=>{
  assert.equal(estimateSell({markUsd:0,reserveUsd:1}),null);
  assert.equal(estimateSell({markUsd:1,reserveUsd:NaN}),null);
  assert.equal(maxSellForImpact(100,1),null);
});
test('Solana address validation is base58 + 32 bytes',()=>{
  assert.ok(isSolanaAddress('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'));
  assert.ok(isSolanaAddress('11111111111111111111111111111111'));
  assert.ok(!isSolanaAddress('0OIl-not-base58'));
  assert.ok(!isSolanaAddress('abc')); assert.ok(!isSolanaAddress(''));
});
test('screen rejects self-priced counter-tokens and crazy prices',()=>{
  const fake={reserveUsd:9.8e9,tokenPriceUsd:1,counterparty:{coingeckoId:null}};
  assert.equal(screenPool(fake,{referencePriceUsd:1}).credible,false);
  const ok={reserveUsd:1.4e7,tokenPriceUsd:1.001,counterparty:{coingeckoId:'wrapped-solana'}};
  assert.equal(screenPool(ok,{referencePriceUsd:1}).credible,true);
  assert.equal(screenPool({...ok,tokenPriceUsd:2},{referencePriceUsd:1}).credible,false);
});
test('pool parsing finds the counter-asset and its CoinGecko id',()=>{
  const mint='EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
  const body={data:[{attributes:{address:'P1',name:'SOL / USDC',reserve_in_usd:'14000000',volume_usd:{h24:'64000000'},token_price_usd:'1.0',transactions:{h24:{buys:1,sells:2}}},
    relationships:{base_token:{data:{id:'solana_SOL'}},quote_token:{data:{id:'solana_'+mint}},dex:{data:{id:'orca'}}}}],
    included:[{id:'solana_SOL',attributes:{address:'SOL',symbol:'SOL',coingecko_coin_id:'wrapped-solana'}},
      {id:'solana_'+mint,attributes:{address:mint,symbol:'USDC',coingecko_coin_id:'usd-coin'}},
      {id:'orca',attributes:{name:'Orca'}}]};
  const [p]=parsePools(body,mint);
  assert.equal(p.counterparty.coingeckoId,'wrapped-solana'); assert.equal(p.dex,'Orca'); assert.equal(p.reserveUsd,14000000);
});
test('CoinGecko auth: keyless / demo / analyst-pro hosts and headers',()=>{
  assert.equal(cgConfig({}).hasKey,false);
  assert.ok(cgConfig({COINGECKO_API_KEY:'k'}).headers['x-cg-demo-api-key']);
  const pro=cgConfig({COINGECKO_API_KEY:'k',COINGECKO_PLAN:'analyst'});
  assert.match(pro.base,/pro-api/); assert.ok(pro.headers['x-cg-pro-api-key']);
});
test('report: CoinGecko price drives valuation; fake pool cannot be deepest',()=>{
  const r=sampleReport();
  assert.equal(r.synthetic,true); assert.equal(r.token.priceSource,'CoinGecko');
  assert.equal(r.deepestPool.reserveUsd,84000); assert.equal(r.pools.rejectedCount,1);
  assert.ok(r.estimate.proceedsUsd<r.position.markUsd);
});
test('unlisted token falls back to labelled pool price, with a flag',()=>{
  const r=sampleReport(); const rep=buildReport({mint:r.mint,amount:1000,mode:'usd',feeBps:25,targetImpactPct:2,
    cg:{ok:true,listed:false,priceUsd:null},poolsRes:{ok:true,pools:[r.deepestPool]},mintInfo:r.solana,wallet:null});
  assert.match(rep.token.priceSource,/not CoinGecko-listed/);
  assert.ok(rep.flags.some(f=>/Not listed/.test(f.title)));
});
test('verdicts and curve monotonicity',()=>{
  assert.equal(verdict(null,null).grade,'NO DOOR');
  assert.equal(verdict(estimateSell({markUsd:10,reserveUsd:1e7,feeBps:25}),{}).grade,'WIDE DOOR');
  assert.equal(verdict(estimateSell({markUsd:1e6,reserveUsd:1e5,feeBps:25}),{}).grade,'PAINTED DOOR');
  const c=impactCurve(100000); for(let i=1;i<c.length;i++) assert.ok(c[i].priceImpactPct>c[i-1].priceImpactPct);
});

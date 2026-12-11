'use strict';
const $=s=>document.querySelector(s), out=$('#out');
let last=null;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const usd=(v,d)=>v==null||!isFinite(v)?'—':'$'+Number(v).toLocaleString('en-US',{maximumFractionDigits:d??(Math.abs(v)>=1000?0:2),minimumFractionDigits:0});
const price=v=>v==null?'—':'$'+(Math.abs(v)>=1?v.toFixed(4):Math.abs(v)>=.01?v.toFixed(5):v.toPrecision(3));
const pc=(v,d=2)=>v==null||!isFinite(v)?'—':Number(v).toFixed(d)+'%';
const nf=v=>v==null||!isFinite(v)?'—':Number(v).toLocaleString('en-US',{maximumFractionDigits:2});
const stat=(k,v,s='')=>`<div class="stat"><span>${k}</span><b>${v}</b>${s?`<small>${s}</small>`:''}</div>`;
const when=s=>s?new Date(s).toUTCString().replace('GMT','UTC'):'—';

fetch('/api/health').then(r=>r.json()).then(h=>{$('#health').textContent=`Server: ${h.coingeckoMode} · Solana RPC ${h.solanaRpc} · read-only`}).catch(()=>{});
fetch('/api/examples').then(r=>r.json()).then(({examples})=>{
  $('#examples').innerHTML=examples.map((e,i)=>`<button type="button" data-i="${i}">${esc(e.label)}</button>`).join('');
  $('#examples').addEventListener('click',ev=>{const b=ev.target.closest('button');if(!b)return;
    const e=examples[+b.dataset.i];$('#mint').value=e.mint;$('#amount').value=e.amount;$('#mode').value='usd';
    $('#form').requestSubmit();});
}).catch(()=>{});

function curveSvg(r){
  if(!r.curve?.length||!r.estimate)return'';
  const W=680,H=240,P=38,pts=r.curve;
  const xs=pts.map(p=>Math.log10(p.markUsd)),x0=Math.min(...xs),x1=Math.max(...xs);
  const X=v=>P+(Math.log10(v)-x0)/(x1-x0)*(W-P-14), Y=v=>H-30-(Math.min(v,70)/70)*(H-58);
  const line=pts.map((p,i)=>(i?'L':'M')+X(p.markUsd).toFixed(1)+' '+Y(p.priceImpactPct).toFixed(1)).join(' ');
  const mx=Math.max(P,Math.min(W-14,X(r.estimate.markUsd))),my=Y(r.estimate.priceImpactPct);
  const grid=[0,10,25,50,70].map(v=>`<line x1="${P}" x2="${W-14}" y1="${Y(v)}" y2="${Y(v)}" stroke="#38321f"/><text x="2" y="${Y(v)+4}" fill="#b7ad8f" font-size="11">${v}%</text>`).join('');
  const ticks=[pts[0],pts[8],pts[16],pts[24]].filter(Boolean).map(p=>`<text x="${X(p.markUsd)}" y="${H-8}" fill="#b7ad8f" font-size="11" text-anchor="middle">${usd(p.markUsd)}</text>`).join('');
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Price impact curve. Your size: ${pc(r.estimate.priceImpactPct)} impact.">${grid}
  <path d="${line}" fill="none" stroke="#f2b63d" stroke-width="3" stroke-linejoin="round"/>
  <line x1="${mx}" x2="${mx}" y1="${my}" y2="${H-30}" stroke="#59d6c9" stroke-dasharray="4 4"/>
  <circle cx="${mx}" cy="${my}" r="6" fill="#59d6c9" stroke="#131109" stroke-width="2"/>
  <text x="${Math.min(mx+10,W-190)}" y="${Math.max(my-10,16)}" fill="#59d6c9" font-size="13" font-weight="700">you: ${usd(r.estimate.markUsd)} · ${pc(r.estimate.priceImpactPct)}</text>${ticks}</svg>
  <p class="fine">Modelled ex-fee price impact vs one-shot sale size (log scale), deepest credible pool.</p>`;
}

function render(r){
  last=r; const e=r.estimate,p=r.deepestPool,cg=r.coingecko||{},s=r.solana||{},c=r.capacity,pl=r.plan;
  const sym=esc(r.token.symbol||'token');
  let h=r.synthetic?'<div class="synthetic">SYNTHETIC OFFLINE SAMPLE — invented numbers for UI testing. Not live data, not a real token report.</div>':'';
  h+=`<div class="card">
    <div class="tok"><b>${esc(r.token.name||'Unlisted mint')}</b> ${r.token.symbol?'· '+sym:''} ${cg.marketCapRank?'· CoinGecko #'+cg.marketCapRank:''}<br><span class="mono">${esc(r.mint)}</span></div>
    <div class="verdict"><div><div class="grade ${r.verdict.tone}">${esc(r.verdict.grade)}</div><p class="vs">${esc(r.verdict.line)}</p></div>
    ${e?`<div style="text-align:right"><div class="vs">modelled one-shot proceeds</div><div class="big">${usd(e.proceedsUsd)}</div><div class="vs">of ${usd(e.markUsd)} mark · <b class="${r.verdict.tone}">${pc(e.proceedsPctOfMark,1)}</b></div></div>`:''}</div>
    ${e?`<div class="bar" role="img" aria-label="${pc(e.proceedsPctOfMark,1)} of mark value"><i style="width:${Math.max(1,Math.min(100,e.proceedsPctOfMark))}%"></i></div>
    <div class="vs">Shortfall ${usd(e.slippageCostUsd)} (${pc(e.shortfallPct)}) = price impact ${pc(e.priceImpactPct)} + ${e.feeBps} bps fee. Your position is ${pc(e.poolSharePct,1)} of the pool's token side.</div>`:''}
  </div>`;
  h+=`<div class="card"><h2>Valuation <span class="vs">· data by CoinGecko</span></h2><div class="grid">
    ${stat('Price',price(r.token.priceUsd),esc(r.token.priceSource||'unavailable'))}
    ${stat('Market cap',usd(cg.marketCapUsd),cg.listed?'CoinGecko':'not listed')}
    ${stat('24h volume (all venues)',usd(cg.volume24hUsd),cg.change24hPct!=null?pc(cg.change24hPct)+' in 24h':'')}
    ${stat('Position',usd(r.position.markUsd),r.position.tokenAmount?nf(r.position.tokenAmount)+' '+sym:'')}
    ${stat('Position in SOL',r.position.markInSol?nf(r.position.markInSol)+' SOL':'—',cg.solPriceUsd?'SOL '+price(cg.solPriceUsd)+' · CoinGecko':'')}
    ${stat('Share of market cap',pc(r.position.pctOfMarketCap,3),r.position.pctOfOnChainSupply!=null?pc(r.position.pctOfOnChainSupply,3)+' of on-chain supply':'')}
  </div>${cg.ok?'':`<p class="fine bad">CoinGecko unavailable: ${esc(cg.error||'error')} — no numbers were invented to fill the gap.</p>`}</div>`;
  if(p&&c) h+=`<div class="card"><h2>Exit capacity</h2><div class="grid">
    ${stat('Deepest credible pool',usd(p.reserveUsd),esc(p.name)+' · '+esc(p.dex||''))}
    ${stat('Pool 24h volume',usd(p.volume24hUsd),p.tx24h?`${nf(p.tx24h.buys)} buys / ${nf(p.tx24h.sells)} sells`:'')}
    ${stat('Max sale @ 1% impact',usd(c.maxSell1PctUsd))}
    ${stat('Max sale @ 2% impact',usd(c.maxSell2PctUsd))}
    ${stat('Max sale @ 5% impact',usd(c.maxSell5PctUsd))}
    ${stat('Market cap ÷ liquidity',c.marketCapToLiquidity?nf(c.marketCapToLiquidity)+'×':'—','deepest credible pool')}
    ${stat('Days to exit @ 5% of volume',c.daysAt5PctVolume?nf(c.daysAt5PctVolume):'—','screened pool volume')}
    ${stat('Days to exit @ 10% of volume',c.daysAt10PctVolume?nf(c.daysAt10PctVolume):'—','screened pool volume')}
  </div>${curveSvg(r)}</div>`;
  if(pl) h+=`<div class="card"><h2>Clip plan <span class="vs">· target ≤ ${pl.targetImpactPct}% impact each</span></h2>
    <div class="grid">${stat('Clips',pl.clips,usd(pl.clipUsd)+' each')}
    ${stat('Per-clip impact',pc(pl.perClipImpactPct))}
    ${stat('Modelled proceeds',usd(pl.modelledProceedsUsd),'if liquidity replenishes')}
    ${stat('Vs one-shot','+'+usd(pl.modelledSavingVsOneShotUsd))}
    ${stat('Pacing hint',pl.hoursPerClipAt10PctVolume?nf(pl.hoursPerClipAt10PctVolume)+' h / clip':'—','clip ≤ 10% of volume')}</div>
    <p class="fine">⚠ ${esc(pl.caveat)}</p></div>`;
  h+=`<div class="card"><h2>Risk flags</h2>${r.flags.map(f=>`<div class="flag"><span class="dot ${f.level}"></span><div><b>${esc(f.title)}</b><p>${esc(f.detail)}</p></div></div>`).join('')}</div>`;
  const poolRow=(x,rej)=>`<tr class="${rej?'rej':''}"><td><b>${esc(x.name)}</b><br><small>${esc(x.dex||'')} · vs ${esc(x.counterparty?.symbol||'?')}${x.counterparty?.coingeckoId?' ('+esc(x.counterparty.coingeckoId)+')':''}</small>${rej?`<br><span class="why">rejected: ${esc((x.screenReasons||[]).join('; '))}</span>`:''}</td>
    <td class="num">${usd(x.reserveUsd)}</td><td class="num">${usd(x.volume24hUsd)}</td><td class="num">${x.tx24h?nf((x.tx24h.buys||0)+(x.tx24h.sells||0)):'—'}</td><td class="num">${x.createdAt?x.createdAt.slice(0,10):'—'}</td></tr>`;
  h+=`<div class="card"><h2>Pools <span class="vs">· ${r.pools.credible.length} credible shown · ${r.pools.rejectedCount} rejected by the screen · ${esc(r.pools.source||'unavailable')}</span></h2>
    ${r.pools.error?`<p class="bad">Pool data unavailable: ${esc(r.pools.error)}</p>`:''}
    <div style="overflow-x:auto"><table><thead><tr><th>Pool</th><th class="num">Reserve</th><th class="num">24h volume</th><th class="num">24h tx</th><th class="num">Created</th></tr></thead>
    <tbody>${r.pools.credible.map(x=>poolRow(x)).join('')}${r.pools.rejected.map(x=>poolRow(x,1)).join('')}</tbody></table></div>
    <p class="fine">Rejected ≠ hidden. A reserve is only believed when the other side is a CoinGecko-identified asset and the pool price is sane.</p></div>`;
  h+=`<div class="card"><h2>On-chain mint <span class="vs">· Solana mainnet RPC${s.slot?' · slot '+nf(s.slot):''}</span></h2>
    ${s.isMint?`<div class="grid">
      ${stat('Supply',nf(s.supplyUi),s.decimals+' decimals')}
      ${stat('Mint authority',s.mintAuthority?'ACTIVE':'revoked',s.mintAuthority?esc(s.mintAuthority.slice(0,12))+'…':'')}
      ${stat('Freeze authority',s.freezeAuthority?'ACTIVE':'revoked',s.freezeAuthority?esc(s.freezeAuthority.slice(0,12))+'…':'')}
      ${stat('Token program',esc(s.program||'—'))}
      ${s.largest?stat('Largest account',pc(s.largest.top1Pct,1),'top 10: '+pc(s.largest.top10Pct,1)):stat('Concentration','unavailable','see note below')}
      ${r.wallet?stat('Your wallet balance',r.wallet.ok?nf(r.wallet.totalUi)+' '+sym:'—',r.wallet.ok?r.wallet.accounts.length+' token account(s)':esc(r.wallet.error||'')):''}
    </div>${s.largest?`<p class="fine">${esc(s.largest.caveat)}</p>`:''}${s.largestError?`<p class="fine">${esc(s.largestError)}</p>`:''}`
    :`<p class="bad">${esc(s.error||'Mint read unavailable.')}</p>`}</div>`;
  h+=`<div class="card"><h2>Sources &amp; export</h2><div class="src">
    <span><b>CoinGecko</b> ${esc(cg.mode||'')} · ${when(cg.at)}${cg.cached?' · cached':''}</span>
    <span><b>Pools</b> ${esc(r.pools.source||'—')} · ${when(r.pools.at)}</span>
    <span><b>Solana</b> mainnet RPC · ${when(s.at)}</span>
    <span>Data by <b>CoinGecko</b></span></div>
    <ul class="fine">${r.methodology.map(m=>`<li>${esc(m)}</li>`).join('')}</ul>
    <div class="actions" style="margin-top:14px">
      <button id="cpmd" type="button">Copy Markdown report</button>
      <button id="dljson" type="button">Download JSON</button>
      <button id="cplink" type="button">Copy shareable link</button></div>
    <p class="fine" id="copied"></p></div>`;
  out.innerHTML=h;
  $('#dljson').onclick=()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(last,null,2)],{type:'application/json'}));a.download='exitdoor-'+(last.token.symbol||'mint')+'.json';a.click();};
  $('#cpmd').onclick=async()=>{await navigator.clipboard.writeText(markdown(last));$('#copied').textContent='Markdown copied.';};
  $('#cplink').onclick=async()=>{await navigator.clipboard.writeText(location.href);$('#copied').textContent='Link copied — inputs are in the URL.';};
}
function markdown(r){const e=r.estimate,p=r.deepestPool;
  return `# ExitDoor — ${r.token.name||r.mint} (${r.token.symbol||''})\n${r.synthetic?'**SYNTHETIC SAMPLE — not live data**\n':''}
- Mint: \`${r.mint}\`\n- Generated: ${r.generatedAt}\n- Verdict: **${r.verdict.grade}** — ${r.verdict.line}
- Price: ${price(r.token.priceUsd)} (${r.token.priceSource||'—'}) · market cap ${usd(r.coingecko?.marketCapUsd)} · data by CoinGecko
- Position mark: ${usd(r.position.markUsd)}${e?`\n- Modelled one-shot proceeds: ${usd(e.proceedsUsd)} (${pc(e.proceedsPctOfMark,1)} of mark, impact ${pc(e.priceImpactPct)}, fee ${e.feeBps} bps)`:''}
${p?`- Deepest credible pool: ${p.name} on ${p.dex}, reserve ${usd(p.reserveUsd)}, 24h volume ${usd(p.volume24hUsd)}\n- Max sale @1/2/5% impact: ${usd(r.capacity.maxSell1PctUsd)} / ${usd(r.capacity.maxSell2PctUsd)} / ${usd(r.capacity.maxSell5PctUsd)}`:''}
${r.plan?`- Clip plan: ${r.plan.clips} × ${usd(r.plan.clipUsd)} (≤${r.plan.targetImpactPct}% each; replenishment not guaranteed)`:''}
\n## Flags\n${r.flags.map(f=>`- [${f.level}] **${f.title}** — ${f.detail}`).join('\n')}
\n## Methodology\n${r.methodology.map(m=>'- '+m).join('\n')}\n`;}

async function run(params){
  $('#go').disabled=true;$('#go').textContent='Reading CoinGecko + pools + Solana…';
  out.innerHTML='<div class="card loading"><span class="door"><i></i></span><p>Valuing on CoinGecko, screening pools, reading the mint on mainnet…</p></div>';
  try{
    const r=await fetch('/api/analyze?'+new URLSearchParams(params));
    const b=await r.json();
    if(!r.ok) out.innerHTML=`<div class="err"><b>Could not check that exit.</b><p>${esc(b.error||r.status)}</p><p class="fine">Nothing was guessed to fill the gap. Check the mint and try again.</p></div>`;
    else render(b);
  }catch(e){out.innerHTML=`<div class="err"><b>Network error.</b><p>${esc(e.message)}</p></div>`;}
  $('#go').disabled=false;$('#go').textContent='Open the door →';
}
$('#form').addEventListener('submit',ev=>{ev.preventDefault();
  const p={mint:$('#mint').value.trim(),amount:$('#amount').value,mode:$('#mode').value,feeBps:$('#feeBps').value,targetImpactPct:$('#targetImpactPct').value};
  if($('#wallet').value.trim())p.wallet=$('#wallet').value.trim();
  history.replaceState(null,'','?'+new URLSearchParams(p)); run(p);});
$('#sample').onclick=async()=>{const b=await (await fetch('/api/sample')).json();render(b);};
// Shareable URLs
const q=new URLSearchParams(location.search);
if(q.get('mint')){for(const k of['mint','amount','mode','feeBps','targetImpactPct','wallet'])if(q.get(k)&&$('#'+k))$('#'+k).value=q.get(k);
  run(Object.fromEntries(q));}

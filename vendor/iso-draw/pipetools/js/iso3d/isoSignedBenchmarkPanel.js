import {makeSignedBenchmark,makeReferenceTemplate,compareSignedBenchmark} from './signedBenchmark.js';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=v=>v.map(x=>x===null?'—':Number(x).toPrecision(6)).join(' / ');
const byReceipt=new WeakMap();
function entry(receipt){
 if(!receipt)return null;
 if(!byReceipt.has(receipt)){
  try{byReceipt.set(receipt,{candidate:makeSignedBenchmark(receipt)});}
  catch(e){byReceipt.set(receipt,{error:e.message});}
 }
 return byReceipt.get(receipt);
}
export function renderIsoSignedBenchmark(receipt){
 const e=entry(receipt);if(!e)return '';
 if(!e.candidate)return '<p role="status">Signed benchmark unavailable: '+esc(e.error)+'</p>';
 const r=e.report,c=e.candidate;
 return `<details data-rust-signed-benchmark ${e.open?'open':''}><summary>Compare signed original W / W+H results</summary>
 <p>${c.rows.length} candidate rows in native Y-up SI axes. Member ends are nodal actions, not section-cut signs. Explicit source records, signs, units and proper rotation required. No code approval.</p>
 <p>Fill sourceRef, referenceFrame, frameReviewed, each sourceRecord, unit, values and sense (+1 same action, −1 opposite action). rotationToNative maps original XYZ to native XYZ. Use N/kN, Nm/Nmm/kNm, m/mm, rad/deg, MPa/Pa. Blank rows remain unverified.</p>
 <button type="button" class="iso-mini-btn" data-rust-original-candidate>Export candidate rows</button>
 <button type="button" class="iso-mini-btn" data-rust-original-template>Export blank reference template</button>
 <label>Import filled original reference JSON <input type="file" accept=".json" data-rust-original-reference></label>
 ${e.error?'<p role="alert">'+esc(e.error)+'</p>':''}
 ${r?`<div data-rust-original-report><p>${r.comparedRows}/${r.candidateRows} rows compared · ${r.missingRows} missing · ${r.signReversalComponents} sign reversals · diagnostic only.</p>
 <button type="button" class="iso-mini-btn" data-rust-original-comparison>Export full signed comparison</button>
 ${r.warnings.length?`<p>Warnings (${r.warnings.length}): ${esc(r.warnings.slice(0,3).join(' · '))}</p>`:''}
 <div style="overflow:auto"><table><thead><tr><th>Row</th><th>Candidate</th><th>Original</th><th>Difference</th></tr></thead><tbody>${r.rows.slice(0,12).map(x=>`<tr><td>${esc(x.targetKey)} (${esc(x.unit)})</td><td>${esc(fmt(x.candidate))}</td><td>${esc(fmt(x.reference))}</td><td>${esc(fmt(x.delta))}</td></tr>`).join('')}</tbody></table></div></div>`:''}</details>`;
}
export function bindIsoSignedBenchmark(host,state,rerender,downloadText){
 const current=()=>state.iso3d.job?.status==='DONE'?state.iso3d.job.raw?.rustReference?.receipt:null;
 const receipt=current(),e=entry(receipt);if(!e?.candidate)return;
 const save=(name,obj)=>downloadText(name,JSON.stringify(obj,null,2)+'\n','application/json');
 host.querySelector('[data-rust-signed-benchmark]')?.addEventListener('toggle',ev=>{e.open=ev.currentTarget.open;});
 host.querySelector('[data-rust-original-candidate]')?.addEventListener('click',()=>{if(current()===receipt)save('signed-candidate.json',e.candidate);});
 host.querySelector('[data-rust-original-template]')?.addEventListener('click',()=>{if(current()===receipt)save('signed-original-reference-template.json',makeReferenceTemplate(e.candidate));});
 host.querySelector('[data-rust-original-comparison]')?.addEventListener('click',()=>{if(current()===receipt&&e.report)save('signed-comparison.json',e.report);});
 host.querySelector('[data-rust-original-reference]')?.addEventListener('change',async ev=>{
  const file=ev.currentTarget.files?.[0];if(!file)return;const ticket={};e.ticket=ticket;e.error='';e.report=null;
  try{const report=compareSignedBenchmark(e.candidate,JSON.parse(await file.text()));if(e.ticket===ticket)e.report=report;}
  catch(err){if(e.ticket===ticket)e.error=err.message;}
  if(current()===receipt&&e.ticket===ticket){e.open=true;rerender();}
 });
}

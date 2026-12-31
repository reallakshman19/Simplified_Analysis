import {previewCii14ContactLawReview,applyCii14ContactLawReview} from '../../../src/iso3d/cii14/ciiContactLawReview.js';
import {nativeRestraintWitness,nativeRestraintAuthority} from '../../../src/iso3d/cii14/cii14RestraintWitness.js';
import {verifyCii14NativeReview} from '../../../src/iso3d/cii14/cii14NativeReview.js';
import {parseIsoUxmlGraph} from '../../../src/iso3d/isoUxmlCodec.js';
import {nativeLawDecisionWorksheet} from '../../../src/iso3d/cii14/cii14SourceResolution.js';
import {createPortableLawWorksheet,verifyPortableLawWorksheet} from '../../../src/iso3d/cii14/cii14LawWorksheetPortable.js';
import {isoSupportLinkEsc as esc} from './isoSupportFocus.js';
const current=iso=>iso.ciiContactPreview?.doc===iso.doc?iso.ciiContactPreview:{doc:iso.doc,confirmed:false,line:'',choiceRevision:0,transferGeneration:0};
const downloadJson=(name,value)=>{const blob=new Blob([JSON.stringify(value,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
const ownerWitness=(native,graph,id)=>({supportId:id,...nativeRestraintWitness(native,graph,id),authorityPlan:nativeRestraintAuthority(native,graph,id)});
const selectedIds=s=>(s.witnesses??[]).filter(w=>w.authorityPlan?.ok).map(w=>w.supportId);
function lawWorksheets(s){return (s.witnesses??[]).filter(w=>w.authorityPlan?.ok).map(w=>nativeLawDecisionWorksheet(w.authorityPlan,s.choices?.[w.supportId]??{}));}
function renderLawWorksheets(s){
 const sheets=lawWorksheets(s);if(s.native?.status!=='VERIFIED_ORIGINAL_BYTES')return '';
 return `<section data-cii-source-law-decisions><p>Original configuration unavailable. Record optional working normal-law assumptions; none are assigned. Raw rigid markers remain source evidence.</p>${sheets.map(w=>w.rows.map(d=>{const c=s.choices?.[w.supportId]?.[d.key]??{},key=esc(w.supportId),k=esc(d.key),m=c.mode??'UNRESOLVED';return `<div><label>Block ${d.original.record} slot ${d.original.slot} — working stiffness <select data-cii-law-mode data-owner="${key}" data-slot="${k}"><option value="UNRESOLVED" ${m==='UNRESOLVED'?'selected':''}>Unverified (no selection)</option><option value="IDEAL_NORMAL" ${m==='IDEAL_NORMAL'?'selected':''}>Ideal normal contact (assumption)</option><option value="FINITE_NORMAL" ${m==='FINITE_NORMAL'?'selected':''}>Finite normal spring (assumption)</option></select></label>${m==='FINITE_NORMAL'?`<label> Explicit K (N/mm) <input type="number" step="any" data-cii-law-k data-owner="${key}" data-slot="${k}" value="${esc(c.stiffnessNPerMm??'')}"></label>`:''}${d.status==='INVALID_EXPLICIT_DECISION'?'<p role="status">Positive finite K required; remains unresolved.</p>':''}</div>`;}).join('')).join('')}<p>${sheets.reduce((n,w)=>n+w.recorded,0)}/${sheets.reduce((n,w)=>n+w.rows.length,0)} explicit working assumptions recorded; not applied.</p><button type="button" class="iso-mini-btn" data-cii-contact-export-decisions>Export portable stiffness decision worksheet</button>
 <label>Import worksheet for current original <input type="file" accept=".json,application/json" data-cii-law-import></label>
 ${s.transferMessage?`<p role="status" data-cii-law-import-status>${esc(s.transferMessage)}</p>`:''}
 ${s.imported?`<div data-cii-law-import-preview><p>Original SHA-256 ${esc(s.imported.sourceSha256)} · ${esc(s.imported.integrity)} · ${s.imported.recorded} explicit assumptions / ${s.imported.unresolved} unresolved. Checksum is not a signature. Restore only listed owners; current solver and original laws remain unchanged.</p>${s.imported.owners.flatMap(o=>o.rows.map(r=>`<p>${esc(o.supportId)} · block ${r.original.record} slot ${r.original.slot} line ${r.original.line}: ${esc(r.decision?.mode??'UNRESOLVED')}${r.decision?.mode==='FINITE_NORMAL'?' · K '+esc(r.decision.stiffnessNPerMm)+' N/mm':''}</p>`)).join('')}<button type="button" class="iso-mini-btn" data-cii-law-import-restore>Restore reviewed worksheet choices</button><button type="button" class="iso-mini-btn" data-cii-law-import-cancel>Cancel worksheet import</button></div>`:''}</section>`;
}
export function renderCiiContactLaw(iso){
 if(!iso.doc.cii14SourceReview)return '';
 const s=current(iso),saved=iso.doc.cii14SourceReview.contactLawReview,r=saved??s.preview?.receipt,row=r?.rows.find(x=>String(x.line)===s.line);
 return `<details class="iso-warn-box" data-cii-contact-law ${s.open||s.confirmed||saved?'open':''}><summary>Review actual native REST, guide and line-stop laws</summary><p>Signed global REST; exact carrier-local guide and line-stop. Original gap, friction, stiffness and native rigid-sentinel comparison. Other native restraint laws remain HOLD.</p>
 <button type="button" class="iso-mini-btn" data-cii-contact-inspect>${iso.doc.exchangeRestraintIssues?.length?'Inspect unresolved source support evidence':'Verify current original source for portable worksheet'}</button>
 ${s.witnesses?`<section data-cii-support-witness>${s.witnesses.map(w=>`<p>${esc(w.supportId)} · ${w.ok?`Native station ${w.station} / carrier E${w.carrierElement}. Source evidence only; original working gap/assignment warnings retained.`:esc(w.reason)}</p>${(w.authorityPlan?.ok?w.authorityPlan.rows:w.rows??[]).map(q=>`<small>Line ${q.line} · ${esc(q.role)} · ${esc(q.sense)} · source axis ${q.axis.map(x=>x.toFixed(8)).join(' / ')} · gap ${q.gapMm} mm · μ ${q.frictionCoefficient} · native K ${q.stiffnessNPerMm} N/mm · ${esc(q.stiffnessBasis)} · ${esc(q.gapBasis)}${q.record?` · RESTRANT block ${q.record}/slot ${q.slot}; exact pointer line ${q.pointerLine}; negative gap ${q.negativeGapMm} mm / positive ${q.positiveFree?'free':q.positiveGapMm+' mm'}. No effective spring selected.`:''}</small>`).join('')}${w.authorityPlan&&!w.authorityPlan.ok?`<p>Pointer-owned law plan not established: ${esc(w.authorityPlan.reason)}</p>`:''}`).join('')}${s.witnesses.some(w=>w.authorityPlan?.ok)?'<button type="button" class="iso-mini-btn" data-cii-contact-export-owners>Export verified native source-law plan</button>':''}</section>`:''}
 ${renderLawWorksheets(s)}
 ${saved?'':`<label><input type="checkbox" data-cii-contact-confirm ${s.confirmed?'checked':''}> Confirm native contact law evidence only</label><button type="button" class="iso-mini-btn" data-cii-contact-preview ${iso.editMode&&s.confirmed?'':'disabled'}>Preview actual native contact laws</button>`}
 ${s.error?`<p role="alert">${esc(s.error)}</p>`:''}
 ${r?`<section data-cii-contact-receipt><p>${r.totals.rows} original source rows · ${r.totals.positiveFriction} positive-friction rests · ${r.totals.guides} guides · ${r.totals.lineStops} line stops · ${r.totals.unresolved} other native rows held.</p>
 <label>Original native contact row <select data-cii-contact-row><option value="">Select native contact row</option>${r.rows.map(x=>`<option value="${x.line}" ${String(x.line)===s.line?'selected':''}>${x.station} · ${esc(x.role)} · μ ${x.frictionCoefficient} · E${x.carrierElement}</option>`).join('')}</select></label>
 ${row?`<p>Station ${row.station} · native line ${row.line} · ${esc(row.basis)} · axis ${row.axis.map(x=>x.toFixed(8)).join(' / ')} · gap ${row.gapMm} mm · μ ${row.frictionCoefficient} · original K ${row.normalStiffnessNPerMm} N/mm · ${esc(row.stiffnessBasis)}</p>`:''}
 ${saved?'':'<button type="button" class="iso-apply-btn" data-cii-contact-apply>Accept native contact law evidence</button><button type="button" class="iso-mini-btn" data-cii-contact-cancel>Cancel</button>'}<p>${saved?'Saved native contact evidence.':'Preview only.'} Production remains HOLD.</p></section>`:''}</details>`;
}
export function bindCiiContactLaw(root,state,commit,rerender){
 const panel=root.querySelector('[data-cii-contact-law]');if(!panel)return;const s=current(state.iso3d);state.iso3d.ciiContactPreview=s;panel.ontoggle=()=>{if(panel.isConnected)s.open=panel.open;};
 const live=()=>state.iso3d.doc===s.doc&&state.iso3d.ciiContactPreview===s;
 const bind=(k,fn)=>{const el=panel.querySelector('[data-cii-contact-'+k+']');if(el)el.onclick=fn;};
 const c=panel.querySelector('[data-cii-contact-confirm]');if(c)c.onchange=()=>{s.confirmed=c.checked;s.preview=null;rerender();};
 const select=panel.querySelector('[data-cii-contact-row]');if(select)select.onchange=()=>{s.line=select.value;rerender();};
 bind('inspect',async()=>{const sequence=++s.transferGeneration,raw=s.doc.cii14SourceReview.rawText,native=await verifyCii14NativeReview(raw);if(!live()||sequence!==s.transferGeneration)return;
  if(native.status!=='VERIFIED_ORIGINAL_BYTES'){s.error='Current original source verification was not established.';rerender();return;}
  const graph=parseIsoUxmlGraph(raw),ids=new Set([...graph.supports.filter(r=>(s.doc.exchangeRestraintIssues??[]).some(w=>w.startsWith(r.id+':'))).map(r=>r.id),...selectedIds(s)]);
  s.native=native;s.graph=graph;s.witnesses=[...ids].map(id=>ownerWitness(native,graph,id));s.imported=null;s.transferMessage='';rerender();});
 for(const el of panel.querySelectorAll('[data-cii-law-mode],[data-cii-law-k]'))el.onchange=()=>{if(!live())return;const {owner,slot}=el.dataset;s.choices??={};s.choices[owner]??={};const existing=s.choices[owner][slot]??{};s.choices[owner][slot]=el.hasAttribute('data-cii-law-mode')?{mode:el.value}:{mode:existing.mode,...(el.value===''?{}:{stiffnessNPerMm:Number(el.value)})};s.choiceRevision++;s.imported=null;s.transferMessage='';rerender();};
 bind('export-decisions',async()=>{if(!live())return;const revision=s.choiceRevision,result=await createPortableLawWorksheet(s.native,s.graph,selectedIds(s),s.choices??{});if(!live()||revision!==s.choiceRevision)return;
  if(!result.ok){s.transferMessage=result.reason;rerender();return;}downloadJson('cii14-source-law-decisions.json',result.worksheet);});
 const file=panel.querySelector('[data-cii-law-import]');if(file)file.onchange=async()=>{
  const f=file.files?.[0];if(!f||!live())return;const sequence=++s.transferGeneration,revision=s.choiceRevision;let result;
  try{result=await verifyPortableLawWorksheet(JSON.parse(await f.text()),s.native,s.graph);}catch{result={ok:false,reason:'Invalid worksheet JSON.'};}
  if(!live()||sequence!==s.transferGeneration||revision!==s.choiceRevision)return;
  s.imported=result.ok?result:null;s.transferMessage=result.ok?'Verified worksheet preview only. Restore requires explicit action.':result.reason;rerender();
 };
 const restore=panel.querySelector('[data-cii-law-import-restore]');if(restore)restore.onclick=()=>{if(!live()||!s.imported?.ok)return;const q=s.imported,ids=new Set([...selectedIds(s),...q.ownerIds]);
  // Restore only explicitly listed owners; no working-model or solver commit.
  const existing=(s.witnesses??[]).filter(w=>!ids.has(w.supportId));s.witnesses=[...existing,...[...ids].map(id=>ownerWitness(s.native,s.graph,id))];
  s.choices={...(s.choices??{}),...q.choices};s.imported=null;s.choiceRevision++;s.transferGeneration++;s.transferMessage='Worksheet choices restored for review only; no effective restraints assigned.';rerender();};
 const cancelImport=panel.querySelector('[data-cii-law-import-cancel]');if(cancelImport)cancelImport.onclick=()=>{s.imported=null;s.transferGeneration++;s.transferMessage='Worksheet import canceled; prior choices unchanged.';rerender();};
 bind('export-owners',()=>{if(!live())return;const owners=(s.witnesses??[]).filter(w=>w.authorityPlan?.ok).map(w=>w.authorityPlan);if(!owners.length)return;
  const blob=new Blob([JSON.stringify({schema:'cii14-source-law-owner-plan/v1',owners,unresolved:(s.witnesses??[]).filter(w=>!w.authorityPlan?.ok).map(w=>({supportId:w.supportId,reason:w.authorityPlan?.reason??w.reason})),analysisRelease:'BLOCKED'},null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='cii14-native-source-law-plan.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});
 bind('preview',async()=>{if(!state.iso3d.editMode)return;const p=await previewCii14ContactLawReview(s.doc,s.confirmed);if(!live())return;s.preview=p.ok?p:null;s.error=p.ok?null:p.reason;rerender();});
 bind('apply',()=>{if(!live()||!state.iso3d.editMode)return;const d=applyCii14ContactLawReview(s.doc,s.preview);if(d)commit(d,'Reviewed actual native contact laws');});
 bind('cancel',()=>{s.preview=null;rerender();});
}

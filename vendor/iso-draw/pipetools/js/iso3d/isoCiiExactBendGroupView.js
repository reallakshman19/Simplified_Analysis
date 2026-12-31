import {planNativeBendChain} from '../../../src/iso3d/cii14/ciiNativeBendChain.js';
import {verifyCii14NativeReview} from '../../../src/iso3d/cii14/cii14NativeReview.js';
import {previewCii14ExactBendGroup,applyCii14ExactBendGroup} from '../../../src/iso3d/cii14/ciiExactBendGroup.js';
import {isoSupportLinkEsc as esc} from './isoSupportFocus.js';
const current=iso=>iso.ciiExactGroupPreview?.doc===iso.doc?iso.ciiExactGroupPreview:{doc:iso.doc,selected:[],rounding:false,nativeStations:false,chainRequests:[],chainElement:'',chainSide:'OUTGOING',chainTol:''};
export function renderCiiExactBendGroup(iso){
 const review=iso.doc.cii14SourceReview;if(!review)return '';
 const s=current(iso),saved=review.exactBendGroup,p=saved??s.preview?.review,bends=iso.doc.sourceMap.graph.components.filter(c=>c.rawAttributes?.['CII-ELEMENT-TYPE']==='BEND');
 if(!bends.length)return '';
 return `<details class="iso-warn-box" data-cii-exact-group ${s.open||s.selected.length||saved?'open':''}><summary>Rebuild exact native circular bend group</summary>
 <p>Explicit alternative to sequential import fitting. Rebuild from original point topology, retain native radius and actual turn angle, and report unresolved or micro-scale straight spans. Original analysis stays HOLD.</p>
 ${saved?'':`<button type="button" class="iso-mini-btn" data-cii-exact-group-all>Select all original bends</button>
 ${bends.map(c=>`<label><input type="checkbox" data-cii-exact-group-row="${esc(c.id)}" ${s.selected.includes(c.id)?'checked':''}> ${esc(c.id)} · ${esc(c.rawAttributes.ANGLE)}° · R ${esc(c.rawAttributes['BEND-RADIUS-MM'])} mm</label>`).join('')}
 <label><input type="checkbox" data-cii-exact-group-rounding ${s.rounding?'checked':''}> Include explicitly reviewed tangent station roundoff corrections (≤ 0.002 mm; protected stations require native corroboration)</label>
 <label><input type="checkbox" data-cii-exact-group-native ${s.nativeStations?'checked':''}> Retain verified native bend-end force/restraint station evidence at physical far tangent (no load transfer)</label>
 <details data-cii-chain-options ${s.chainElement||s.chainRequests.length||s.chainCandidate?'open':''}><summary>Exact native radius short-carrier alternatives</summary><p>Preserve all rigid lengths, transfer signed discrepancy into next straight pipe, fixed far endpoint unchanged. No production release.</p>
 <label>Native bend element <input type="number" data-cii-chain-element value="${esc(s.chainElement)}"></label><label>Short carrier side <select data-cii-chain-side><option ${s.chainSide==='OUTGOING'?'selected':''}>OUTGOING</option><option ${s.chainSide==='INCOMING'?'selected':''}>INCOMING</option></select></label><label>Explicit maximum correction (mm) <input type="number" data-cii-chain-tol value="${esc(s.chainTol)}"></label>
 <button type="button" class="iso-mini-btn" data-cii-chain-preview ${s.chainElement&&s.chainTol&&iso.editMode?'':'disabled'}>Preview native bend carrier alternative</button>
 ${s.chainCandidate?`<div data-cii-chain-result>${s.chainCandidate.ok?`<p>E${s.chainCandidate.element} · exact R ${s.chainCandidate.radiusMm} mm · move Δ ${esc(s.chainCandidate.movementMm.join(' / '))} mm; preserve rigid E${s.chainCandidate.rigids.map(x=>x.element).join(', E')}; straight E${s.chainCandidate.tail.element} ${s.chainCandidate.tail.oldLengthMm.toFixed(6)} → ${s.chainCandidate.tail.newLengthMm.toFixed(6)} mm · signed Δ ${esc(s.chainCandidate.tail.newVectorMm.join(' / '))}.</p><button type="button" class="iso-apply-btn" data-cii-chain-pick>Select reviewed carrier alternative</button>`:`<p role="alert">${esc(s.chainCandidate.reason)}</p>`}</div>`:''}
 ${s.chainRequests.map(x=>`<p data-cii-chain-picked>E${x.element} ${x.side} ≤ ${x.toleranceMm} mm <button type="button" class="iso-mini-btn" data-cii-chain-remove="${x.element}">Remove</button></p>`).join('')}</details>
 <button type="button" class="iso-mini-btn" data-cii-exact-group-preview ${iso.editMode&&s.selected.length?'':'disabled'}>Preview exact native bend group</button>`}
 ${s.error?`<p role="alert">${esc(s.error)}</p>`:''}
 ${p?`<section data-cii-exact-group-receipt><p>${p.receipts.length} exact circular bends · ${saved?iso.doc.nodes.length:s.preview.nodes.length} nodes · ${saved?iso.doc.segments.length:s.preview.segments.length} members · ${p.roundingMoves.length} reviewed station roundoff corrections.</p>
 ${p.chainPlans?.map(x=>`<p>Native bend E${x.element} exact R ${x.radiusMm} mm; ${x.rigids.length} rigid members translated unchanged; carrier E${x.tail.element} ${x.tail.oldLengthMm.toFixed(6)} → ${x.tail.newLengthMm.toFixed(6)} mm.</p>`).join('')??''}
 ${p.nativeStations?.map(x=>`<p>Original native station ${x.station}: ${x.records.length} force/restraint records · ${x.aliasOnly?'coincident station alias only':'station identity retained'} · mechanics HOLD.</p>`).join('')??''}
 ${p.roundingMoves.map(x=>`<p>Station ${esc(x.station)} · correction ${x.correctionMm.toFixed(6)} mm.</p>`).join('')}
 ${p.shortSpans.map(x=>`<p>HOLD · ${esc(x.sourceComponentId)} · original ${x.lengthMm.toFixed(9)} mm micro-span; ${review.microSpanReviews?.some(r=>r.pipeId===x.memberId)?'explicit shared tangent repair saved':'retained pending review'}.</p>`).join('')}
 ${saved?'<p>Saved exact-radius group. Production remains HOLD.</p>':'<button type="button" class="iso-apply-btn" data-cii-exact-group-apply>Apply reviewed exact bend group</button><button type="button" class="iso-mini-btn" data-cii-exact-group-cancel>Cancel</button>'}</section>`:''}</details>`;
}
export function bindCiiExactBendGroup(root,state,commit,rerender){
 const panel=root.querySelector('[data-cii-exact-group]');if(!panel)return;const s=current(state.iso3d);state.iso3d.ciiExactGroupPreview=s;panel.ontoggle=()=>{if(panel.isConnected)s.open=panel.open;};
 const live=()=>state.iso3d.doc===s.doc&&state.iso3d.ciiExactGroupPreview===s;
 const bind=(k,fn)=>{const el=panel.querySelector('[data-cii-exact-group-'+k+']');if(el)el.onclick=fn;};
 bind('all',()=>{s.selected=[...panel.querySelectorAll('[data-cii-exact-group-row]')].map(e=>e.dataset.ciiExactGroupRow);s.preview=null;rerender();});
 for(const e of panel.querySelectorAll('[data-cii-exact-group-row]'))e.onchange=()=>{s.selected=e.checked?[...s.selected,e.dataset.ciiExactGroupRow]:s.selected.filter(x=>x!==e.dataset.ciiExactGroupRow);s.preview=null;rerender();};
 const c=panel.querySelector('[data-cii-exact-group-rounding]');if(c)c.onchange=()=>{s.rounding=c.checked;s.preview=null;rerender();};
 const n=panel.querySelector('[data-cii-exact-group-native]');if(n)n.onchange=()=>{s.nativeStations=n.checked;s.preview=null;rerender();};
 for(const [key,field] of [['element','chainElement'],['side','chainSide'],['tol','chainTol']]){const el=panel.querySelector('[data-cii-chain-'+key+']');if(el)el.onchange=e=>{s[field]=e.target.value;s.chainCandidate=null;s.preview=null;rerender();};}
 const chain=panel.querySelector('[data-cii-chain-preview]');if(chain)chain.onclick=async()=>{const native=await verifyCii14NativeReview(s.doc.cii14SourceReview.rawText);if(!live())return;const m=new Map();for(const a of s.doc.sourceMap.graph.anchors){if(!/^\d+$/.test(String(a.meta?.ciiStationId??'')))continue;const station=Number(a.meta.ciiStationId),point=a.point,mapping=s.doc.sourceMap.nodes.find(n=>Number(n.meta?.ciiStationId)===station);const v=Array.isArray(point)?point:[point.x,point.y,point.z];if(!m.has(station))m.set(station,{station,point:v,protected:!!(mapping?.restraint&&mapping.restraint!=='FREE')||!!mapping?.meta?.isoSupport});}s.chainCandidate=planNativeBendChain(native,[...m.values()],Number(s.chainElement),s.chainSide,Number(s.chainTol));rerender();};
 const pick=panel.querySelector('[data-cii-chain-pick]');if(pick)pick.onclick=()=>{const p=s.chainCandidate;if(p?.ok){s.chainRequests=[...s.chainRequests.filter(x=>x.element!==p.element),{element:p.element,side:p.side,toleranceMm:p.toleranceMm}];s.chainCandidate=null;s.preview=null;rerender();}};
 for(const b of panel.querySelectorAll('[data-cii-chain-remove]'))b.onclick=()=>{s.chainRequests=s.chainRequests.filter(x=>x.element!==Number(b.dataset.ciiChainRemove));s.preview=null;rerender();};
 bind('preview',async()=>{if(!state.iso3d.editMode)return;const p=await previewCii14ExactBendGroup(s.doc,s.selected,{rounding:s.rounding,retainNativeStations:s.nativeStations,chainRequests:s.chainRequests});if(!live())return;s.preview=p.ok?p:null;s.error=p.ok?null:p.error;rerender();});
 bind('apply',()=>{if(!live()||!state.iso3d.editMode)return;const d=applyCii14ExactBendGroup(s.doc,s.preview);if(d)commit(d,'Rebuilt exact reviewed native bend group');});
 bind('cancel',()=>{s.preview=null;s.error=null;rerender();});
}

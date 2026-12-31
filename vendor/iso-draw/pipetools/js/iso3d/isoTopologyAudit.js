import {renderCiiExternalObservation,bindCiiExternalObservation} from './isoCiiExternalObservationView.js';
import {renderCiiConsumedCarrier,bindCiiConsumedCarrier} from './isoCiiConsumedCarrierView.js';
import {renderCiiAnchorGroup,bindCiiAnchorGroup} from './isoCiiAnchorGroupView.js';
import {renderCiiMicroSpan,bindCiiMicroSpan} from './isoCiiMicroSpanView.js';
import {renderCiiContactLaw,bindCiiContactLaw} from './isoCiiContactLawView.js';
import {renderCiiReducerReview,bindCiiReducerReview} from './isoCiiReducerReviewView.js';
import {renderCiiExactBendGroup,bindCiiExactBendGroup} from './isoCiiExactBendGroupView.js';
import {renderCiiRigidSpan,bindCiiRigidSpan} from './isoCiiRigidSpanView.js';
import {renderCiiDisplayClosure,bindCiiDisplayClosure} from './isoCiiDisplayClosureView.js';
import {renderCiiMaterialReview,bindCiiMaterialReview} from './isoCiiMaterialReviewView.js';
import { autoConnectIsoNodes } from '../../../src/iso3d/isoTopology.js';
import { ISO_REVIEW_TOLERANCE_MM,planIsoSourceElbowRepairs } from '../../../src/iso3d/isoSourceElbowRepair.js';
import { verifyCii14NativeReview } from '../../../src/iso3d/cii14/cii14NativeReview.js';
import { planCii14ExactElbows } from '../../../src/iso3d/cii14/ciiExactElbowReview.js';
import { planCii14RigidReview,nativeRigidFallbackIds } from '../../../src/iso3d/cii14/ciiRigidReview.js';
import { CII_REVIEW_HOLD } from '../../../src/iso3d/cii14/ciiReviewCustody.js';
import { assertIsoEditMode } from '../../../src/iso3d/isoEditGuard.js';

const esc = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const planners={elbows:planIsoSourceElbowRepairs,ends:autoConnectIsoNodes};
const label={elbows:'Repair imported elbows',ends:'Connect nearby ends'};

export function renderIsoTopologyAudit(iso,topo) {
  const {doc,editMode} = iso;
  const preview=iso.topologyPreview?.doc===doc?iso.topologyPreview:null;
  const fields = [...(doc.sourceMap?['elbows']:[]),'ends'];
  const values={elbows:doc.cii14SourceReview?.analysisRelease==='BLOCKED' ? .01 : ISO_REVIEW_TOLERANCE_MM,...doc.topologyTolerances,...preview?.values};
  return `<div class="iso-edit-sec" data-iso-topology-audit><div class="iso-head-actions"><strong>Topology Audit</strong>
    <button type="button" class="iso-mini-btn" data-iso-bulk-open="topology">Preview bulk fixes</button></div>
    ${topo.issues.length ? `<div class="iso-warn-box">${topo.issues.map(i=>`<div>• [${esc(i.code)}] ${esc(i.message)}
      ${i.code==='MISSING_ELBOW'?`<button type="button" class="iso-mini-btn" data-iso-bulk-table="fittings" data-record="${esc(i.nodeId)}">Review ${esc(i.nodeId)}</button>`:''}</div>`).join('')}</div>`
      : '<div class="iso-pill is-ok">Clean connected topology (0 issues)</div>'}
    ${topo.keptCorners?.map(row=>`<div>${esc(row.nodeId)} · Kept as drawn <button type="button" class="iso-mini-btn"
       data-iso-bulk-table="fittings" data-record="${esc(row.nodeId)}">Review ${esc(row.nodeId)}</button></div>`).join('')??''}
    ${fields.map(key=>`<div class="iso-form-grid">
      <label>${key==='elbows'?'Elbow':'Connection'} tolerance (mm)<input type="number" min="0" max="500" step="any" inputmode="decimal" value="${esc(values[key])}" data-iso-topology-tolerance="${key}" ${editMode?'':'disabled'}></label>
      <button type="button" class="iso-mini-btn" data-iso-topology-preview="${key}" ${editMode?'':'disabled'}>${label[key]}</button></div>`).join('')}
    ${doc.cii14SourceReview ? `<div data-iso-cii-review class="iso-warn-box"><strong>Original CII14 Source Review · HOLD</strong><p>${esc(CII_REVIEW_HOLD)}</p>
      <label><input type="checkbox" data-iso-cii-far-tangent ${iso.ciiFarTangentRequested?'checked':''} ${editMode?'':'disabled'}> Include only verified native far-tangent support relocation</label>
      <button type="button" class="iso-mini-btn" data-iso-topology-preview="rigids" ${editMode?'':'disabled'}>Preview native rigid weights</button>
      ${nativeRigidFallbackIds(doc).length?`<button type="button" class="iso-mini-btn" data-iso-topology-preview="rigids-fallback" ${editMode?'':'disabled'}>Preview ${nativeRigidFallbackIds(doc).length} unresolved rigid axes</button>`:''}
      <button type="button" class="iso-mini-btn" data-iso-topology-preview="exact-elbows" ${editMode?'':'disabled'}>Preview exact source elbow ports</button>
      <small>${doc.cii14SourceReview.farTangentReviews.length} reviewed far-tangent placements · ${doc.cii14SourceReview.rigidReviews.length} reviewed dry rigid weights · ${doc.cii14SourceReview.exactElbowReviews?.length??0} exact elbow port reviews. No automatic support, fluid or stiffness assignment.</small>
      </div>`:''}
    ${renderCiiMaterialReview(iso)}
    ${renderCiiDisplayClosure(iso)}
    ${renderCiiRigidSpan(iso)}
    ${renderCiiExternalObservation(iso)}
    ${renderCiiExactBendGroup(iso)}
    ${renderCiiMicroSpan(iso)}
    ${renderCiiReducerReview(iso)}
    ${renderCiiContactLaw(iso)}
    ${renderCiiAnchorGroup(iso)}
    ${renderCiiConsumedCarrier(iso)}
    ${preview ? `<div data-iso-topology-plan>
      ${preview.result.error?`<small role="alert">${esc(preview.result.error)}</small>`:''}
      ${(preview.result.results ?? []).map(r=>`<label>${r.error?'':`<input type="checkbox" checked data-iso-topology-elbow="${esc(r.id)}"> `}
        ${esc(r.id)} · ${esc(r.error ?? r.detail)}</label>`).join('')}
      ${(preview.result.pairs ?? []).map(pair=>`<small>${esc(pair.from)} → ${esc(pair.to)} · ${Number(pair.distance.toFixed(3))} mm</small>`).join('')}

      ${['rigids','exact-elbows'].includes(preview.key)&&preview.result.results?.some(r=>!r.error)&&!preview.result.ok?'<button type="button" class="iso-mini-btn" data-iso-topology-selected>Preview selected source rows</button>':''}
      ${preview.result.ok?'<button type="button" class="iso-apply-btn" data-iso-topology-apply>Apply repairs</button>':''}
      <button type="button" class="iso-mini-btn" data-iso-topology-cancel>Cancel preview</button>
    </div>`:''}</div>`;
}

export function bindIsoTopologyAudit(root,state,commit,rerender) {
  const audit=root.querySelector('[data-iso-topology-audit]');
  if (!audit) return;
  bindCiiMaterialReview(audit,state,commit,rerender);
  bindCiiDisplayClosure(audit,state,commit,rerender);
  bindCiiRigidSpan(audit,state,commit,rerender);
  bindCiiExternalObservation(audit,state,rerender);
  bindCiiExactBendGroup(audit,state,commit,rerender);
  bindCiiMicroSpan(audit,state,commit,rerender);
  bindCiiReducerReview(audit,state,commit,rerender);
  bindCiiContactLaw(audit,state,commit,rerender);
  bindCiiAnchorGroup(audit,state,commit,rerender);
  bindCiiConsumedCarrier(audit,state,commit,rerender);
  const inputs=[...audit.querySelectorAll('[data-iso-topology-tolerance]')];
  const values=()=>Object.fromEntries(inputs.map(el=>[el.dataset.isoTopologyTolerance,el.value]));
  for (const input of inputs) input.oninput=()=>{
    const iso=state.iso3d;
    if (!iso.topologyPreview) return;
    state.iso3d={...iso,topologyPreview:{doc:iso.doc,values:values(),result:{}}};
    audit.querySelector('[data-iso-topology-plan]')?.remove();
  };
  const farInput=audit.querySelector('[data-iso-cii-far-tangent]');
  if(farInput)farInput.onchange=()=>{state.iso3d={...state.iso3d,ciiFarTangentRequested:farInput.checked,topologyPreview:null};rerender();};
  const cancellation=audit.querySelector('[data-iso-topology-cancel]');if(cancellation)cancellation.onclick=()=>{state.iso3d={...state.iso3d,topologyPreview:null};rerender();};
  const plan=(doc,key,current,selection,native,relocateFarTangent)=>key==='rigids'?planCii14RigidReview(doc,native,selection):key==='exact-elbows'?planCii14ExactElbows(doc,native,selection):planners[key](doc,current[key],selection,{native,relocateFarTangent});
  for (const button of audit.querySelectorAll('[data-iso-topology-preview]')) button.onclick=async()=>{
    const iso=state.iso3d,requested=button.dataset.isoTopologyPreview,key=requested==='rigids-fallback'?'rigids':requested,doc=iso.doc;
    if (!assertIsoEditMode(iso,label[key]??'preview native rigid weights').ok) return;
    const current=values(),relocateFarTangent=!!farInput?.checked;
    let native=null,result;
    if(doc.cii14SourceReview&&['rigids','elbows','exact-elbows'].includes(key)){
      native=await verifyCii14NativeReview(doc.cii14SourceReview.rawText);
      if(state.iso3d.doc!==doc||!!state.iso3d.ciiFarTangentRequested!==relocateFarTangent)return;
      if(native.status!=='VERIFIED_ORIGINAL_BYTES')result={ok:false,error:'Original embedded CII verification failed: '+(native.message??native.status)};
    }
    result??=plan(doc,key,current,requested==='rigids-fallback'?nativeRigidFallbackIds(doc):null,native,relocateFarTangent);
    state.iso3d={...state.iso3d,topologyPreview:{doc,key,values:current,result,native,relocateFarTangent}};
    rerender();
  };
  const selectedButton=audit.querySelector('[data-iso-topology-selected]');
  if(selectedButton)selectedButton.onclick=()=>{const iso=state.iso3d,p=iso.topologyPreview;if(!p||p.doc!==iso.doc)return;const selected=[...audit.querySelectorAll('[data-iso-topology-elbow]:checked')].map(x=>x.dataset.isoTopologyElbow);const result=plan(iso.doc,p.key,p.values,selected,p.native,p.relocateFarTangent);state.iso3d={...iso,topologyPreview:{...p,result}};rerender();};
  const apply=audit.querySelector('[data-iso-topology-apply]');
  if (!apply) return;
  apply.onclick=()=>{
    const iso=state.iso3d,preview=iso.topologyPreview;
    if (preview?.doc!==iso.doc || !preview.result.ok || !assertIsoEditMode(iso,'apply topology repair').ok) return;
    const key=preview.key;
    const selected=[...audit.querySelectorAll('[data-iso-topology-elbow]:checked')].map(input=>input.dataset.isoTopologyElbow);
    const result=plan(iso.doc,key,values(),selected,preview.native,preview.relocateFarTangent);
    if (!result.ok) {
      state.iso3d={...iso,topologyPreview:{...preview,result}};
      rerender();
      return;
    }
    const count=key!=='ends'?result.results.filter(row=>!row.error).length:result.pairs.length;
    state.iso3d={...iso,topologyPreview:null};
    const topologyTolerances=['rigids','exact-elbows'].includes(key)?iso.doc.topologyTolerances:{...iso.doc.topologyTolerances,[key]:Number(values()[key])};
    commit({...result.doc,topologyTolerances},key==='rigids'?'Reviewed '+count+' native rigid dry weights':key==='exact-elbows'?'Reviewed '+count+' exact source elbow ports':key==='elbows'?`Repaired ${count} source elbow(s)`:`Connected ${count} pair(s) of pipe ends`);
  };
}

/** Source-only corroboration. Does not change coordinates, restraints or solver data. */
const fail=reason=>({ok:false,reason});
const mag=v=>Math.hypot(...v);
const add=(a,b)=>a.map((v,i)=>v+b[i]);
const scale=(a,s)=>a.map(v=>v*s||0);
const finite=Number.isFinite;
export function nativeRigidSourceAuthority(native,graph,element){
 if(native?.status!=='VERIFIED_ORIGINAL_BYTES'||native.rigids?.status!=='NATIVE_FIELDS_REVIEWED'||native.forceUnit!=='N'||native.lengthUnit!=='mm')return fail('Original native rigid records and units not verified.');
 const rows=native.rigids.rows.filter(r=>r.element===element),r=rows[0];
 if(rows.length!==1||native.rigids.rows.filter(x=>x.record===r.record).length!==1)return fail('Unique native rigid pointer required.');
 const owners=(graph?.components??[]).filter(c=>Number(c.rawAttributes?.['CII-ELEMENT'])===element&&c.rawAttributes?.['CII-ELEMENT-TYPE']==='RIGID'),owner=owners[0],a=owner?.rawAttributes;
 if(owners.length!==1||a.SOURCE!=='cii-to-uxml'||!['RIGID','FLANGE','VALVE','UNKNOWN'].includes(owner.type))return fail('Exact original rigid source owner not unique.');
 const segments=(graph.segments??[]).filter(s=>s.componentId===owner.id),s=segments[0],w=a['CII-RIGID-WEIGHT-N'];
 const anchors=[s?.startAnchorId,s?.endAnchorId].map(id=>(graph.anchors??[]).filter(q=>q.id===id&&q.componentId===owner.id));
 if(segments.length!==1||!['RIGID_AXIS','FLANGE_AXIS','VALVE_AXIS'].includes(s.type)||anchors.some(x=>x.length!==1)||s.startAnchorId===s.endAnchorId)return fail('Unique original rigid span and endpoint anchors required.');
 const rounding=r.weightN===0?0:.5000001*10**(Math.floor(Math.log10(r.weightN))-5);
 if(!finite(w)||Math.abs(w-r.weightN)>rounding||Number(a['CII-RIGID-TYPE'])!==r.typeCode||Number(a['CII-FROM-NODE'])!==r.from||Number(a['CII-TO-NODE'])!==r.to)return fail('Native pointer and converter dry weight, type or station disagree.');
 return {ok:true,schema:'cii14-native-rigid-source-evidence/v1',sourceSha256:native.sourceSha256,componentId:owner.id,segmentId:s.id,element,record:r.record,sourceLine:r.sourceLine,from:r.from,to:r.to,typeCode:r.typeCode,sourceLengthMm:r.lengthMm,weightN:r.weightN,converterWeightN:w,dryBodyMassKg:r.dryBodyMassKg,authority:'CORROBORATED_SOURCE_DRY_BODY_WEIGHT_ONLY',workingAssignment:false};
}

/** Test signed cycle equations for a hypothetical change to one native vector.
 * All cycles in this connected component must close, not just the displayed loop.
 * Even a unique mathematical alternative is not an original dimensional witness.
 * Tolerance is an explicit caller-supplied evidence comparison, not solver setting. */
export function nativeCycleCorrectionCandidates(native,element,toleranceMm){
 if(native?.status!=='VERIFIED_ORIGINAL_BYTES'||native.geometry?.status!=='NATIVE_FIELDS_REVIEWED'||!finite(toleranceMm)||toleranceMm<=0)return fail('Verified geometry and positive evidence tolerance required.');
 const g=native.geometry,selected=g.elements.filter(e=>e.element===element);
 if(selected.length!==1)return fail('Unique native element required.');
 const byNode=new Map();
 for(const e of g.elements)for(const n of [e.from,e.to]){if(!byNode.has(n))byNode.set(n,[]);byNode.get(n).push(e);}
 const nodes=new Set([selected[0].from]),queue=[selected[0].from],members=new Set();
 for(let i=0;i<queue.length;i++)for(const e of byNode.get(queue[i])??[]){members.add(e.element);for(const n of [e.from,e.to])if(!nodes.has(n)){nodes.add(n);queue.push(n);}}
 const cycles=g.cycles.filter(c=>c.walk.some(w=>members.has(w.element)));
 const anchors=(g.anchors??[]).filter(a=>nodes.has(a.node)).map(a=>({node:a.node,line:a.line}));
 const failed=cycles.filter(c=>mag(c.residualMm)>toleranceMm);
 const candidates=[];
 if(failed.length)for(const e of members){
  const coeff=c=>c.walk.reduce((v,w)=>v+(w.element===e?w.sign:0),0);
  const first=failed.find(c=>coeff(c)!==0);if(!first)continue;
  const delta=scale(first.residualMm,-1/coeff(first));
  const maxResidualMm=Math.max(...cycles.map(c=>mag(add(c.residualMm,scale(delta,coeff(c))))));
  if(maxResidualMm<=toleranceMm)candidates.push({element:e,sourceDeltaCorrectionMm:delta,maxResidualMm});
 }
 return {ok:true,schema:'cii14-native-cycle-correction-evidence/v1',sourceSha256:native.sourceSha256,element,toleranceMm,componentElementCount:members.size,anchors,cycles:cycles.map(c=>({id:c.id,residualMm:c.residualMm,magnitudeMm:mag(c.residualMm),containsSelected:c.walk.some(w=>w.element===element)})),singleVectorCandidates:candidates,status:failed.length?'DIMENSION_AUTHORITY_UNRESOLVED':'NO_CYCLE_RESIDUAL_ABOVE_TOLERANCE',authority:'MATHEMATICAL_CYCLE_CHECK_NOT_DIMENSION_SELECTION',workingAssignment:false};
}

export const nativeLawDecisionKey=r=>[r.record,r.slot,r.line].join(':');
/** Explicit, source-keyed working assumptions. A raw rigid marker is not an
 * effective spring. This export is a decision worksheet, never a solver input. */
export function nativeLawDecisionWorksheet(plan,choices={}){
 if(!plan?.ok||plan.schema!=='cii14-pointer-owned-restraint-law-review/v1')return fail('Verified pointer-owned original law plan required.');
 const keys=plan.rows.map(nativeLawDecisionKey);
 if(new Set(keys).size!==keys.length||Object.keys(choices).some(k=>!keys.includes(k)))return fail('Choice does not uniquely identify an original native slot.');
 const rows=plan.rows.map((row,i)=>{
  const c=choices[keys[i]]??{},mode=c.mode??'UNRESOLVED',k=c.stiffnessNPerMm;
  const allowed=['UNRESOLVED','IDEAL_NORMAL','FINITE_NORMAL'].includes(mode);
  const valid=allowed&&(mode!=='FINITE_NORMAL'||Number.isFinite(k)&&k>0)&&(mode==='FINITE_NORMAL'||k==null);
  const decision=valid&&mode!=='UNRESOLVED'?{mode,...(mode==='FINITE_NORMAL'?{stiffnessNPerMm:k}:{}),basis:'EXPLICIT_WORKING_ASSUMPTION_NOT_ORIGINAL_CONFIGURATION'}:null;
  return {key:keys[i],original:row,decision,status:!valid?'INVALID_EXPLICIT_DECISION':decision?'WORKING_ASSUMPTION_NOT_APPLIED':'EFFECTIVE_STIFFNESS_UNVERIFIED'};
 });
 return {ok:true,schema:'cii14-source-law-decision-worksheet/v1',sourceSha256:plan.sourceSha256,supportId:plan.supportId,componentId:plan.componentId,station:plan.station,carrierElement:plan.carrierElement,rows,recorded:rows.filter(r=>r.decision).length,unresolved:rows.filter(r=>!r.decision).length,authority:'SOURCE_WITNESS_AND_EXPLICIT_WORKING_ASSUMPTIONS_ONLY',workingAssignment:false};
}

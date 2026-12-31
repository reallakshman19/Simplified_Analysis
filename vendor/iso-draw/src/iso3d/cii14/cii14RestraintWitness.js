/** Native source intelligence only. No active restraint or stiffness override. */
const fail=reason=>({ok:false,reason,analysisRelease:'BLOCKED'});
const finite=Number.isFinite, map=v=>Array.isArray(v)&&v.length===3&&v.every(finite)?[v[0],-v[2]||0,v[1]]:null, unit=v=>{if(!Array.isArray(v)||v.length!==3||!v.every(finite))return null;const l=Math.hypot(...v);return l>0?v.map(x=>x/l||0):null;};
const sentinels=new Set([1751200000000,1751270000000]);
const signedAxis=v=>{const i=v.map(Math.abs).indexOf(Math.max(...v.map(Math.abs)));return v.every((x,j)=>Math.abs(x-(j===i?Math.sign(v[i]):0))<=1e-9)?'XYZ'[i]+(v[i]<0?'-':'+'):null;};
const sameNumber=(a,b)=>finite(a)&&finite(b)&&Math.abs(a-b)<=1e-9*Math.max(1,Math.abs(a),Math.abs(b));
const scalar=(value,actual)=>value==null?actual===0:sameNumber(value,actual);
const shape=r=>[r.kind,r.frame,r.direction,!!r.unilateral];
const sameShape=(a,b)=>JSON.stringify(a)===JSON.stringify(b);

/** Cross-check a whole support against original native slots and exact source
 * carrier identity. The signed axes are source evidence, not applied laws. */
export function nativeRestraintWitness(native,graph,supportId){
 if(native?.status!=='VERIFIED_ORIGINAL_BYTES'||native.upAxis!=='Y'||native.stiffnessUnits?.label!=='N/cm'||native.stiffnessUnits.toNPerMm!==.1)return fail('Verify original native Y-up bytes and N/cm stiffness units.');
 const matches=(graph?.supports??[]).filter(r=>r.id===supportId);
 if(matches.length!==1)return fail('Original support identity not unique.');
 const support=matches[0],components=graph.components??[],owners=components.filter(c=>c.id===support.componentId),owner=owners[0],a=owner?.rawAttributes;
 if(owners.length!==1||a?.SOURCE!=='cii-to-uxml'||owner.type!=='SUPPORT')return fail('Original source support owner unavailable.');
 const station=Number(a['CII-NODE']),element=Number(a['CII-ELEMENT']);
 const stationOwners=components.filter(c=>c.type==='SUPPORT'&&Number(c.rawAttributes?.['CII-NODE'])===station);
 const carriers=(support.hostCandidates??[]).filter(h=>h.confidence==='EXPLICIT_ENGINEERING'||h.confidence==='EXACT_SOURCE');
 const host=carriers[0],carrier=components.filter(c=>c.id===host?.componentId),span=(graph.segments??[]).filter(s=>s.id===host?.segmentId&&s.componentId===host.componentId);
 const rows=(native.rows??[]).filter(r=>r.node===station),nativeCarriers=(native.geometry?.elements??[]).filter(r=>r.element===element),e=nativeCarriers[0];
 if(!Number.isInteger(station)||station<=0||!Number.isInteger(element)||element<=0||stationOwners.length!==1||carriers.length!==1||carrier.length!==1||span.length!==1||carrier[0].rawAttributes?.SOURCE!=='cii-to-uxml'||Number(carrier[0].rawAttributes?.['CII-ELEMENT'])!==element||nativeCarriers.length!==1||![e.from,e.to].includes(station)||Number(carrier[0].rawAttributes?.['CII-FROM-NODE'])!==e.from||Number(carrier[0].rawAttributes?.['CII-TO-NODE'])!==e.to)return fail('Native station, support and exact carrier ownership do not agree.');
 if(!support.restraint||support.restraint.additionalRestraints!==undefined&&!Array.isArray(support.restraint.additionalRestraints))return fail('Original restraint law rows missing or invalid.');
 const declared=[support.restraint,...support.restraint.additionalRestraints??[]],tangent=unit(map(e.deltaMm));
 if(!tangent||rows.length!==declared.length||new Set(rows.map(r=>r.type)).size!==rows.length||new Set(declared.map(r=>r?.ciiRestraintCode)).size!==declared.length)return fail('Original native/source restraint slots are not one-to-one.');
 const evidence=[];
 for(const r of rows){
  const law=declared.find(l=>l?.ciiRestraintCode===r.type);
  if(!law||r.cnode||r.bilinear||!finite(r.field3)||r.field3<=0||!finite(r.field4)||r.field4<0||!finite(r.field5)||r.field5<0||r.field5>1||!scalar(law.gap,r.field4)||!scalar(law.frictionCoefficient,r.field5))return fail('Native source code, gap, friction or history does not agree at line '+r.line+'.');
  const sourceK=law.ciiRigidStiffnessNPerCm??(finite(law.stiffness)?law.stiffness/native.stiffnessUnits.toNPerMm:null),sentinel=sentinels.has(sourceK)&&sentinels.has(r.field3);
  if(sourceK!==r.field3&&!sentinel||law.stiffness!=null&&(!finite(law.stiffness)||law.stiffness!==r.field3*native.stiffnessUnits.toNPerMm))return fail('Native/converter stiffness evidence differs at line '+r.line+'.');
  let normal,basis,expected,sense;
  if([8,9].includes(r.type)){
   normal=r.type===8?unit([-tangent[1],tangent[0],0]):tangent;basis=r.type===8?'NATIVE_CARRIER_HORIZONTAL_LATERAL':'NATIVE_CARRIER_AXIAL';sense='DOUBLE_ACTING';expected=[r.type===8?'GUIDE':'LINESTOP','PIPE',r.type===8?'LATERAL':'AXIAL',false];
  }else if(r.translation?.status==='DECLARED_LAW_REVIEW_ONLY'){
   const tr=r.translation;normal=unit(map(tr.sourceCosines));sense=tr.direction;
   if(sense==='NEGATIVE_FREE')normal=normal?.map(x=>-x||0);
   if(!normal||!['DOUBLE_ACTING','POSITIVE_FREE','NEGATIVE_FREE'].includes(sense))return fail('Native translation direction unavailable.');
   const axis=signedAxis(normal);if(!axis)return fail('Native global translation is not Cartesian.');
   const unilateral=sense!=='DOUBLE_ACTING';basis='NATIVE_SIGNED_GLOBAL_TRANSLATION';
   expected=r.type===14?['REST','GLOBAL','Z',true]:['RESTRAINT','GLOBAL',unilateral?axis:axis[0],unilateral];
   if(r.type===14&&axis!=='Z+')return fail('Native positive REST is not project +Z.');
  }else return fail('Separate native law review required at line '+r.line+'.');
  if(!normal||!sameShape(shape(law),expected))return fail('Native signed direction or restraint frame differs at line '+r.line+'.');
  evidence.push({line:r.line,type:r.type,role:law.kind,frame:law.frame,direction:law.direction,sense,basis,axis:normal,carrierDirection:tangent,gapMm:r.field4,frictionCoefficient:r.field5,stiffnessNPerMm:r.field3*native.stiffnessUnits.toNPerMm,originalStiffnessNPerCm:r.field3,converterStiffnessNPerCm:sourceK,stiffnessBasis:sentinel?'NATIVE_RIGID_SENTINEL_EVIDENCE_ONLY':'EXACT_NATIVE_STIFFNESS',gapBasis:r.field4>0&&sense==='DOUBLE_ACTING'?'NATIVE_SCALAR_GAP_SIDE_REVIEW_REQUIRED':'NATIVE_EXPLICIT_GAP',authority:'SOURCE_WITNESS_NOT_ASSIGNED'});
 }
 return {ok:true,sourceSha256:native.sourceSha256,supportId: support.id,componentId:owner.id,station,carrierElement:element,rows:evidence,analysisRelease:'BLOCKED',status:'CORROBORATED_NATIVE_SOURCE_LAWS_NOT_ASSIGNED'};
}

// CAESAR original CII14 reader: ELEMENTS row 13 / field 4 points into
// RESTRANT, not into a UXML host. Vendor Type / Single-Directional Restraints
// and the pinned original converter source-clearances.js establish LIM and
// GUIDE double action (equal scalar gaps), and signed-axis free direction.
// No source-side receipt selects an ideal vs finite spring or activates DOFs.
export function nativeRestraintAuthority(native,graph,supportId){
 const w=nativeRestraintWitness(native,graph,supportId);
 if(!w.ok)return w;
 const own=native.restraintOwnership;
 if(own?.status!=='NATIVE_FIELDS_REVIEWED'||own.recordCount!==native.restraintBlocks||!Array.isArray(own.rows))return fail('Original RESTRANT block pointer ownership not verified.');
 const rows=[];
 for(const q of w.rows){
  const raw=native.rows.filter(r=>r.line===q.line&&r.node===w.station&&r.type===q.type);
  if(raw.length!==1)return fail('Native restraint slot identity not unique.');
  const r=raw[0],owners=own.rows.filter(x=>x.record===r.record);
  if(!Number.isInteger(r.record)||r.record<1||r.record>own.recordCount||!Number.isInteger(r.slot)||r.slot<1||r.slot>6||
    owners.length!==1||owners[0].element!==w.carrierElement)return fail('Original RESTRANT block pointer does not uniquely bind this slot to the explicit source carrier.');
  const bilateral=q.sense==='DOUBLE_ACTING',free=bilateral?null:q.axis;
  if(!['DOUBLE_ACTING','POSITIVE_FREE','NEGATIVE_FREE'].includes(q.sense))return fail('Original signed face semantics unavailable.');
  rows.push({...q,record:r.record,slot:r.slot,pointerLine:owners[0].pointerLine,
    negativeGapMm:q.gapMm,positiveGapMm:bilateral?q.gapMm:null,positiveFree:!bilateral,positiveFreeAxis:free,
    gapBasis:bilateral?'NATIVE_EQUAL_SIDE_GAPS':'NATIVE_GAP_OPPOSES_FREE_AXIS',
    stiffnessMode:null,stiffnessAuthority:q.stiffnessBasis==='NATIVE_RIGID_SENTINEL_EVIDENCE_ONLY'?'RAW_NATIVE_RIGID_MARKER_NOT_EFFECTIVE_SPRING':'EXACT_DECLARED_NATIVE_STIFFNESS',
    authority:'VERIFIED_NATIVE_SOURCE_LAW_NOT_ASSIGNED'});
 }
 return {...w,schema:'cii14-pointer-owned-restraint-law-review/v1',rows,status:'VERIFIED_NATIVE_SOURCE_FACE_LAWS_NOT_ASSIGNED',
  sourceGrammar:'CII14_ELEMENT_ROW13_FIELD4_RESTRANT',analysisRelease:'BLOCKED'};
}

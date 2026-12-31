// Explicit authored kinematic-hardening restraint in a real quasi-static frame.
// K1 and K2 are force/displacement backbone slopes (N/mm), Fy is yield force N.
// This is a separate reviewed constitutive assumption, not a CII law inference.
export const CYCLIC_BILINEAR_BASIS='EXPLICIT_KINEMATIC_HARDENING';
export const UNILATERAL_SEPARATION_BASIS='Reverse yield integrated to zero support force before opening; no tensile reaction or post-separation plastic flow.';
const finite=Number.isFinite,dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
const vec3=v=>Array.isArray(v)&&v.length===3&&v.every(finite);
const near=(a,b,abs=1e-7,rel=1e-8)=>finite(a)&&finite(b)&&Math.abs(a-b)<=Math.max(abs,rel*Math.max(Math.abs(a),Math.abs(b)));
const canonical=x=>JSON.stringify(x,(_k,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
const sha=async x=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(canonical(x)))),b=>b.toString(16).padStart(2,'0')).join('');
const activeAction=v=>v==null||v===false||v===0?false:typeof v==='object'?Object.values(v).some(activeAction):true;
const hasActions=(obj,keys)=>keys.some(k=>activeAction(obj?.[k]));
const memberActions=['pressure','pressureMPa','pressureAxialBasis','wind','thermalStrain'];
function normalLaw(row){
 const {direction,sourceCosines,k1NPerMm:k1,k2NPerMm:k2,fyN:fy}=row;
 if(row.cyclicBasis!==CYCLIC_BILINEAR_BASIS||!['DOUBLE_ACTING','POSITIVE_FREE','NEGATIVE_FREE'].includes(direction)||!vec3(sourceCosines)||!near(Math.hypot(...sourceCosines),1)||![k1,k2,fy].every(finite)||k1<=0||k2<=0||k2>k1||fy<=0)throw Error('Explicit kinematic law requires unit direction, K1 ≥ K2 > 0 N/mm and Fy > 0 N. Perfect plastic zero tangent is not representable by this finite-contact frame route.');
 const hardening=k1===k2?null:k1*k2/(k1-k2);
 if(hardening!==null&&!finite(hardening))throw Error('Nonfinite hardening modulus.');
 return {...row,k1,k2,fy,hardening,normal:sourceCosines.map(x=>x*(direction==='NEGATIVE_FREE'?-1:1)),bilateral:direction==='DOUBLE_ACTING'};
}
function returnMap(law,committed,q){
 const {k1,k2,fy,hardening:H,bilateral}=law,p=committed.plasticDisplacementMm;
 const trial=k1*(q-p);
 // At zero stress the kinematic yield surface requires |H p| <= Fy.
 // Deep compressive plasticity (p < -Fy/H) reverses on unloading before
 // zero force. Follow that branch to p_open=-Fy/H, then freeze at opening.
 // A separated unilateral support cannot transfer tension or continue flow.
 const opening=H===null?p:Math.max(p,-fy/H);
 if(!bilateral&&q>=opening)return {branch:'OPEN',reactionN:0,tangentNPerMm:0,settlementMm:opening,plasticDisplacementMm:opening,backstressN:H===null?0:H*opening,yieldResidualN:0,plasticIncrementMm:opening-p};
 if(H===null)return {branch:'LINEAR_EQUAL_SLOPES',reactionN:-trial,tangentNPerMm:k1,settlementMm:p,plasticDisplacementMm:p,backstressN:0,yieldResidualN:0,plasticIncrementMm:0};
 const shifted=trial-H*p,excess=Math.abs(shifted)-fy;
 // A stationary state exactly on the yield surface is elastic for this
 // no-flow trial. Allow only floating-point roundoff in the force check.
 const yieldRoundoff=64*Number.EPSILON*Math.max(1,Math.abs(trial),Math.abs(H*p),fy);
 if(excess<=yieldRoundoff)return {branch:'ELASTIC',reactionN:-trial,tangentNPerMm:k1,settlementMm:p,plasticDisplacementMm:p,backstressN:H*p,yieldResidualN:Math.max(0,excess),plasticIncrementMm:0};
 const dp=Math.sign(shifted)*excess/(k1+H),next=p+dp,s=k1*(q-next),backstress=H*next;
 return {branch:dp>0?'YIELD_POSITIVE':'YIELD_NEGATIVE',reactionN:-s,tangentNPerMm:k2,settlementMm:q-s/k2,plasticDisplacementMm:next,backstressN:backstress,yieldResidualN:Math.abs(Math.abs(s-backstress)-fy),plasticIncrementMm:dp};
}
// The frame contact representation needs a positive trial stiffness even
// when open; its active set enforces zero force. That trial is not the
// physical tangent of the separated law, reported as zero in the receipt.
const frameTrialTangent=(law,branch)=>branch.branch==='OPEN'?law.k1:branch.tangentNPerMm;
function tangentContact(law,branch){return {id:law.id,nodeId:law.nodeId,normal:law.normal,bilateral:law.bilateral,gapMm:0,settlementMm:branch.settlementMm,normalStiffnessNPerMm:frameTrialTangent(law,branch),frictionCoefficient:0};}
export function cyclicWrenchOK(w){
 return [['forceResidualN','forceScaleN',1e-4],['momentResidualNmm','momentScaleNmm',1e-2]].every(([r,s,abs])=>vec3(w?.[r])&&vec3(w?.[s])&&w[r].every((v,i)=>w[s][i]>=0&&Math.abs(v)<=Math.max(abs,1e-6*w[s][i])));
}
export function validateCyclicInput(input){
 const {geometry,settings,laws,loadFactors,iterationLimit}=input;
 if(!geometry||geometry.unit!=='mm'||!Array.isArray(geometry.nodes)||!geometry.nodes.length||!Array.isArray(geometry.segments)||!geometry.segments.length||!settings||!vec3(settings.accelerationMmS2)||!Array.isArray(settings.contacts)||!Array.isArray(laws)||!laws.length||!Array.isArray(loadFactors)||!loadFactors.length||!loadFactors.every(finite)||!Number.isInteger(iterationLimit)||iterationLimit<=0)throw Error('Provide canonical mm frame, explicit gravity vector, contact array, reviewed law rows, signed gravity factors, and a positive iteration limit.');
 if(settings.thermalEnabled!==false||settings.pressureMPa!==0||settings.includeNodeLoads!==false||settings.includeMovements!==false)throw Error('This diagnostic uses authored gravity-only factors; explicitly disable pressure, thermal, nodal loads and imposed movements.');
 // Explicit top-level flags are not enough for this frame engine: pressure,
 // wind, node load terms and imposed values can also exist on members or overrides.
 if(hasActions(settings,['pressure','pressureAxialBasis','pressureOverrides','casePressure','pressureThrusts','pressureSurfaces','pressureGeometry','wind','nodeLoadTerms','rackCompatibilityMovements','thermalStrain','profileExecution'])||
 geometry.segments.some(s=>hasActions(s.meta,memberActions))||
 geometry.nodes.some(n=>hasActions(n.meta,['loads','movement']))||
 Object.values(settings.memberCaseOverrides??{}).some(r=>hasActions(r,memberActions))||
 Object.values(settings.nodeOverrides??{}).some(r=>hasActions(r,['loads','movement']))||
 (settings.constraints??[]).some(c=>activeAction(c.value)))throw Error('Non-gravity action still present: use the separate explicit gravity-only projection and its omission ledger.');
 if(settings.contactLoadPath||settings.contactLoadStages||settings.frozenContactStates||settings.caseMechanicalFactor!==undefined||settings.caseThermalFactor!==undefined)throw Error('Use only the explicit authored signed gravity sequence, with no simultaneous path settings.');
 const ids=new Set(settings.contacts.map(c=>c.id)),nodes=new Set(geometry.nodes.map(n=>n.id));
 if(ids.has(undefined)||ids.size!==settings.contacts.length||settings.contacts.some(c=>typeof c.id!=='string'||!c.id||!nodes.has(c.nodeId)||c.frictionCoefficient===undefined))throw Error('Existing contacts require unique authored identities, node IDs and explicit coefficients.');
 return laws.map(row=>{if(typeof row.id!=='string'||!row.id||ids.has(row.id)||!nodes.has(row.nodeId))throw Error('Bilinear restraint identities must be unique on an existing node.');ids.add(row.id);return normalLaw(row);});
}

// solveTrial must invoke the actual spatial-frame engine and return {status,result}.
// Existing friction history is updated using the engine's existing reference
// projection, supplied by the application, only from accepted full-frame steps.
export async function runCyclicBilinearFrame(input,{solveTrial,nextContactReference}={}){
 const body={schema:'authored-cyclic-bilinear-frame/v2',method:'EXISTING_PRECISION_FRAME',lawBasis:CYCLIC_BILINEAR_BASIS,unilateralSeparationBasis:UNILATERAL_SEPARATION_BASIS,surroundingContactBasis:'Existing full spatial-frame contact active set; incremental references updated only from accepted steps.',engineeringQualified:false,sourceRelease:'BLOCKED',inputSha256:await sha(input),loadFactors:input.loadFactors,history:[],status:'REFERENCE_REJECTED'};
 const finish=async(reason=null)=>{const result={...body,reason,acceptedSteps:body.history.length};return {...result,resultSha256:await sha(result)};};
 let laws;
 try{laws=validateCyclicInput(input);}catch(e){return finish(e.message);}
 if(typeof solveTrial!=='function'||(input.settings.contacts.some(c=>c.frictionCoefficient>0)&&typeof nextContactReference!=='function'))return finish('Actual frame trial and existing friction-reference projector required.');
 const {geometry,settings,loadFactors,iterationLimit}=input;
 let committed=laws.map(()=>({plasticDisplacementMm:0,backstressN:0,dissipationNmm:0})),references=new Map();
 for(const [stepIndex,factor] of loadFactors.entries()){
  // Every trial in the increment starts from the same accepted history.
  let tangents=laws.map((l,i)=>({tangentNPerMm:l.k1,settlementMm:committed[i].plasticDisplacementMm}));
  let stepAccepted=false;
  for(let iteration=1;iteration<=iterationLimit;iteration++){
   const contacts=[...settings.contacts.map(c=>({...c,...(references.has(c.id)?{referenceDisplacementMm:references.get(c.id)}:{})})),...laws.map((l,i)=>tangentContact(l,tangents[i]))];
   const req={methodId:'spatial-frame-3d',input:{geometry,settings:{...settings,contacts,incrementalContact:true,modalAnalysis:false,caseMechanicalFactor:1,caseThermalFactor:0,accelerationMmS2:settings.accelerationMmS2.map(v=>v*factor)}}};
   let out;
   try{out=await solveTrial(req);}catch(e){return finish('Step '+(stepIndex+1)+': frame trial failed: '+e.message);}
   const frame=out?.result,r=frame?.results,loadScale=frame?.loadScale;
   if(out?.status!=='CALCULATED'||r?.contactConverged!==true||!Array.isArray(r.contact?.records)||!finite(loadScale)||!finite(r.freeResidualMax)||Math.abs(r.freeResidualMax)>1e-6*Math.max(1,loadScale)||!cyclicWrenchOK(r.equilibriumWrench))return finish('Step '+(stepIndex+1)+': actual frame/contact or dimensioned equilibrium trial not accepted.');
   const rows=[],records=new Map(r.contact.records.map(v=>[v.id,v]));
   for(const [i,law] of laws.entries()){
    const n=r.nodeResults?.[law.nodeId],c=records.get(law.id);
    if(!vec3(n?.displacement?.slice(0,3))||!finite(c?.normalReactionN))return finish('Step '+(stepIndex+1)+': missing signed law force/displacement.');
    const q=dot(law.normal,n.displacement.slice(0,3)),m=returnMap(law,committed[i],q);
    rows.push({id:law.id,nodeId:law.nodeId,normal:law.normal,qMm:q,...m,frameTrialTangentNPerMm:frameTrialTangent(law,m),actualReactionN:c.normalReactionN,active:c.active,forceResidualN:c.normalReactionN-m.reactionN,dissipationNmm:committed[i].dissipationNmm+law.fy*Math.abs(m.plasticIncrementMm)});
   }
   const consistent=rows.every((row,i)=>near(row.actualReactionN,row.reactionN,1e-5,1e-8)&&row.yieldResidualN<=1e-5&&(laws[i].bilateral||row.actualReactionN>=-1e-5)&&near(row.frameTrialTangentNPerMm,frameTrialTangent(laws[i],tangents[i]))&&near(row.settlementMm,tangents[i].settlementMm,1e-8,1e-8));
   if(!consistent){tangents=rows;continue;}
   const nextRefs=new Map();
   for(const c of settings.contacts.filter(c=>c.frictionCoefficient>0)){
    const record=records.get(c.id),u=r.nodeResults?.[c.nodeId]?.displacement?.slice(0,3);
    if(!record||!vec3(u))return finish('Step '+(stepIndex+1)+': missing existing accepted friction state.');
    const ref=nextContactReference(record,u);
    if(!vec3(ref))return finish('Step '+(stepIndex+1)+': invalid existing accepted friction reference.');
    nextRefs.set(c.id,ref);
   }
   committed=rows.map(row=>({plasticDisplacementMm:row.plasticDisplacementMm,backstressN:row.backstressN,dissipationNmm:row.dissipationNmm}));
   references=nextRefs;
   body.history.push({step:stepIndex+1,loadFactor:factor,iterations:iteration,lawChecks:rows,equilibrium:r.equilibriumWrench,frame});
   stepAccepted=true;break;
  }
  if(!stepAccepted)return finish('Step '+(stepIndex+1)+': consistent tangent iteration budget exhausted; previous accepted states retained, last trial not committed.');
 }
 body.status='REFERENCE_CALCULATED';return finish();
}

// Signed comparison, not a code check. Source-side identities and conventions must be explicit.
export const SIGNED_FRAME='RUST_NATIVE_GLOBAL_Y_UP';
const vec=(v,n=3)=>Array.isArray(v)&&v.length===n&&v.every(Number.isFinite);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
const normalize=a=>{const d=Math.hypot(...a);return d>0?a.map(x=>x/d):null;};
const matVec=(m,v)=>m.map(r=>dot(r,v));
const I=[[1,0,0],[0,1,0],[0,0,1]];
const sha=x=>typeof x==='string'&&/^[0-9a-f]{64}$/i.test(x);
const id=x=>(typeof x==='string'&&x.trim()!=='')||Number.isFinite(x);
const proper=m=>Array.isArray(m)&&m.length===3&&m.every(r=>vec(r))&&
 m.every((r,i)=>m.every((s,j)=>Math.abs(dot(r,s)-(i===j?1:0))<1e-8))&&Math.abs(dot(m[0],cross(m[1],m[2]))-1)<1e-8;
function axes(a,b){
 if(!vec(a)||!vec(b))return null;
 const ex=normalize(b.map((x,i)=>x-a[i]));
 if(!ex)return null;
 const ez=normalize(cross(ex,Math.abs(ex[1])<.92?[0,1,0]:[1,0,0]));
 return [ex,cross(ez,ex),ez];
}
const global=(basis,v)=>[0,1,2].map(i=>basis.reduce((sum,r,j)=>sum+r[i]*v[j],0));
export function makeSignedBenchmark(receipt){
 if(receipt?.schema!=='cfdei-accepted-cold-mechanical-reference/1'||!sha(receipt.receiptSha256))throw Error('An accepted named mechanical receipt is required.');
 const {spec,result}=receipt,c=result?.caseResults?.[0];
 if(!c||c.caseId!==spec?.referenceCase?.id||!['W','W+H'].includes(spec.referenceCase.formula))throw Error('Exact W or W+H case identity required.');
 const nodeIds=spec.reviewedSource?.nodeIds??[],supportIds=spec.reviewedSource?.supportRecordIds??[];
 const rows=[],warnings=[],keys=new Set();
 function add(scope,sourceId,end,quantity,unit,basis,values,metadata={}){
  if(!id(sourceId)||!vec(values,quantity==='nominalStress'?1:3)){warnings.push('Unavailable '+scope+' '+String(sourceId)+' '+quantity);return;}
  const key=JSON.stringify([scope,sourceId,end,quantity]);
  if(keys.has(key)){warnings.push('Duplicate candidate identity '+key);return;}
  keys.add(key);rows.push({key,scope,id:sourceId,end,quantity,unit,basis,values:[...values],...metadata});
 }
 const nodeRows=new Map();
 for(const [i,n] of (c.nodeDofs??[]).entries()){
  const positionM=spec.nodesM[i];const metadata=vec(positionM)?{positionM:[...positionM]}:{};
  add('node',nodeIds[i],null,'displacement','m','DISPLACEMENT_OF_PIPE',n?.slice(0,3),metadata);
  add('node',nodeIds[i],null,'rotation','rad','ROTATION_OF_PIPE',n?.slice(3,6),metadata);
 }
 for(const r of c.supportReactions??[]){
  const s=spec.supports[r.supportIndex];
  if(!s||s.nodeIndex!==r.nodeIndex||!id(nodeIds[r.nodeIndex])||!vec(r.forceN)||!vec(r.momentNm)){warnings.push('Unbound support index '+r.supportIndex);continue;}
  const h=s.kind==='spring_hanger'&&s.springRateNm===0,pre=h?'appliedH':'reaction';
  const b=h?'APPLIED_H_LOAD':'REACTION_ON_PIPE',metadata={nodeId:nodeIds[r.nodeIndex],positionM:spec.nodesM[r.nodeIndex]};
  add('support',supportIds[r.supportIndex],null,pre+'Force','N',b,r.forceN,metadata);
  add('support',supportIds[r.supportIndex],null,pre+'Moment','Nm',b,r.momentNm,metadata);
  const k=JSON.stringify([nodeIds[r.nodeIndex],pre]);
  const a=nodeRows.get(k)??{nodeId:nodeIds[r.nodeIndex],pre,b,force:[0,0,0],moment:[0,0,0],metadata};
  a.force=a.force.map((x,i)=>x+r.forceN[i]);a.moment=a.moment.map((x,i)=>x+r.momentNm[i]);nodeRows.set(k,a);
 }
 for(const a of nodeRows.values()){
  add('node',a.nodeId,null,a.pre+'Force','N',a.b,a.force,a.metadata);
  add('node',a.nodeId,null,a.pre+'Moment','Nm',a.b,a.moment,a.metadata);
 }
 const elements=new Map((spec.elements??[]).map(e=>[e.id,e]));
 for(const e of c.memberEndForces??[]){
  const s=elements.get(e.elementId),f=e.localEndForces;
  const b=s&&axes(spec.nodesM[s.startNode],spec.nodesM[s.endNode]);
  if(!b||!vec(f,12)){warnings.push('Unavailable member-end wrench '+e.elementId);continue;}
  for(const [i,end] of ['start','end'].entries()){
   const metadata={nodeId:nodeIds[i?s.endNode:s.startNode],parentMemberId:s.sourceChord?.sourceMemberId??s.id};
   if(s.sourceChord)metadata.stationM=i?s.sourceChord.endStationM:s.sourceChord.startStationM;
   add('member',s.id,end,'endForce','N','MEMBER_END_NODAL_ACTION',global(b,f.slice(i*6,i*6+3)),metadata);
   add('member',s.id,end,'endMoment','Nm','MEMBER_END_NODAL_ACTION',global(b,f.slice(i*6+3,i*6+6)),metadata);
  }
 }
 for(const r of c.rigidBodyPortLoads??[]){
  for(const end of ['start','end']){
   const p=r[end],metadata={nodeId:nodeIds[end==='start'?r.startNode:r.endNode]};
   add('rigid',r.bodyId,end,'portForce','N','NATIVE_RIGID_PORT_WRENCH',p?.forceN,metadata);
   add('rigid',r.bodyId,end,'portMoment','Nm','NATIVE_RIGID_PORT_WRENCH',p?.momentNm,metadata);
  }
 }
 for(const e of result.elementStresses??[]){
  if(elements.has(e.elementId))add('member',e.elementId,null,'nominalStress','MPa',e.stressRecoveryBasis??'NOMINAL_MECHANICAL_ONLY',[e.susStressMpa]);
 }
 return {schema:'signed-candidate/1',candidateReceiptSha256:receipt.receiptSha256,caseFormula:spec.referenceCase.formula,frame:SIGNED_FRAME,rows,warnings};
}
export function makeReferenceTemplate(candidate){
 return {schema:'signed-original-reference/1',candidateReceiptSha256:candidate.candidateReceiptSha256,caseFormula:candidate.caseFormula,
 sourceRef:'',referenceFrame:'',frameReviewed:false,rotationToNative:I.map(r=>[...r]),
 rows:candidate.rows.map(r=>({targetKey:r.key,sourceRecord:'',basis:r.basis,unit:r.unit,sense:null,values:r.values.map(()=>null)}))};
}
const units={N:{N:1,kN:1000},Nm:{Nm:1,Nmm:.001,kNm:1000},m:{m:1,mm:.001},rad:{rad:1,deg:Math.PI/180},MPa:{MPa:1,Pa:1e-6}};
export function compareSignedBenchmark(candidate,reference){
 const report={status:'DIAGNOSTIC_ONLY',candidateReceiptSha256:candidate.candidateReceiptSha256,caseFormula:candidate.caseFormula,
 sourceRef:reference?.sourceRef??null,referenceFrame:reference?.referenceFrame??null,candidateRows:candidate.rows.length,comparedRows:0,signReversalComponents:0,rows:[],warnings:[...candidate.warnings]};
 const warn=(msg,key)=>report.warnings.push(key?msg+' '+key:msg);
 if(reference?.schema!=='signed-original-reference/1'||reference.candidateReceiptSha256!==candidate.candidateReceiptSha256||
    reference.caseFormula!==candidate.caseFormula||typeof reference.sourceRef!=='string'||!reference.sourceRef.trim()||
    typeof reference.referenceFrame!=='string'||!reference.referenceFrame.trim()||reference.frameReviewed!==true||
    !proper(reference.rotationToNative)||!Array.isArray(reference.rows)){
  warn('Reference identity, exact case/hash, original source, or proper reviewed frame missing/invalid. No rows compared.');
  return {...report,missingRows:candidate.rows.length};
 }
 const target=new Map(candidate.rows.map(r=>[r.key,r])),counts=new Map();
 for(const r of reference.rows)counts.set(r?.targetKey,(counts.get(r?.targetKey)??0)+1);
 for(const r of reference.rows){
  const key=r?.targetKey,c=target.get(key);
  if(!c){warn('Unmatched target:',String(key));continue;}
  if(counts.get(key)!==1){warn('Duplicate target:',key);continue;}
  const factor=units[c.unit]?.[r.unit];
  if(typeof r.sourceRecord!=='string'||!r.sourceRecord.trim()||r.basis!==c.basis||
   !Number.isFinite(factor)||!vec(r.values,c.values.length)||![1,-1].includes(r.sense)||
   (c.values.length===1&&r.sense!==1)){warn('Unverified record, basis, units, signs, or values:',key);continue;}
  const scaled=r.values.map(x=>x*factor*r.sense);
  const ref=c.values.length===3?matVec(reference.rotationToNative,scaled):scaled;
  if(!vec(ref,c.values.length)){warn('Non-finite transformed values:',key);continue;}
  const delta=c.values.map((v,i)=>v-ref[i]);
  const signReversal=c.values.map((v,i)=>Math.sign(v)*Math.sign(ref[i])===-1);
  report.signReversalComponents+=signReversal.filter(Boolean).length;
  report.rows.push({targetKey:key,sourceRecord:r.sourceRecord,unit:c.unit,basis:c.basis,candidate:[...c.values],reference:ref,delta,
   percentOfReference:delta.map((v,i)=>ref[i]===0?null:100*v/Math.abs(ref[i])),signReversal});
 }
 report.comparedRows=report.rows.length;report.missingRows=report.candidateRows-report.comparedRows;
 return report;
}

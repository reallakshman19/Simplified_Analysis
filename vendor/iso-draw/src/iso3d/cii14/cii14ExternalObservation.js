/** Source-bound comparison, not authorship authentication or a solver input. */
import {nativeRigidSourceAuthority,nativeCycleCorrectionCandidates,nativeLawDecisionKey} from './cii14SourceResolution.js';
import {nativeRestraintAuthority} from './cii14RestraintWitness.js';
const schema='cii14-external-observation/v1',finite=Number.isFinite;
const canonical=x=>JSON.stringify(x,(_k,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
const eq=(a,b)=>canonical(a)===canonical(b),keys=(o,k)=>o&&typeof o==='object'&&!Array.isArray(o)&&eq(Object.keys(o).sort(),[...k].sort());
const require=(ok,reason)=>{if(!ok)throw Error(reason);};
const vec=v=>Array.isArray(v)&&v.length===3&&v.every(finite),pos=v=>finite(v)&&v>0;
const mag=v=>Math.hypot(...v),diff=(a,b)=>a.map((x,i)=>x-b[i]||0),scale=(v,f)=>v.map(x=>x*f||0);
const lengths={mm:1,in:25.4},stiffness={'N/mm':1,'N/cm':.1,'N/in':1/25.4};
const factor=(t,k)=>Object.hasOwn(t,k)?t[k]:null;
const digest=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b))).map(v=>v.toString(16).padStart(2,'0')).join('');
const hash=x=>digest(new TextEncoder().encode(canonical(x)));
const bytesOf=b=>b instanceof ArrayBuffer?new Uint8Array(b):ArrayBuffer.isView(b)?new Uint8Array(b.buffer,b.byteOffset,b.byteLength):null;
const fail=reason=>({ok:false,reason,workingAssignment:false});
const checked=(n,g)=>n?.status==='VERIFIED_ORIGINAL_BYTES'&&/^[a-f0-9]{64}$/.test(n.sourceSha256)&&n.lengthUnit==='mm'&&Array.isArray(g?.components);
export function listExternalObservationTargets(n,g){
 if(!checked(n,g))return [];
 const out=[];
 for(const r of n.rigids?.rows??[])if(nativeRigidSourceAuthority(n,g,r.element).ok)
  for(const kind of ['RIGID_VECTOR','RIGID_LENGTH'])out.push({kind,element:r.element,from:r.from,to:r.to});
 for(const a of n.geometry?.anchors??[])if(vec(a.pointMm))out.push({kind:'ANCHOR_POINT',node:a.node,line:a.line,component:a.component});
 const unknown=new Set((n.rows??[]).filter(r=>[1751200000000,1751270000000].includes(r.field3)).map(r=>r.node));
 const owners=new Set(g.components.filter(c=>c.type==='SUPPORT'&&unknown.has(Number(c.rawAttributes?.['CII-NODE']))).map(c=>c.id));
 for(const s of g.supports??[])if(owners.has(s.componentId)){
  const p=nativeRestraintAuthority(n,g,s.id);if(!p.ok)continue;
  for(const r of p.rows)if(r.stiffnessMode===null)out.push({kind:'NORMAL_LAW',supportId:s.id,rowKey:nativeLawDecisionKey(r),station:p.station});
 }
 return out;
}
export function observationTargetLabel(t){
 return t.kind==='NORMAL_LAW'?'Restraint '+t.station+' · '+t.supportId+' · '+t.rowKey:t.kind==='ANCHOR_POINT'?'Anchor '+t.node+' · line '+t.line:'E'+t.element+' · '+t.from+' → '+t.to+' · '+(t.kind==='RIGID_VECTOR'?'signed vector':'length');
}
function sourceRecord(n,g,t){
 if(['RIGID_VECTOR','RIGID_LENGTH'].includes(t?.kind)){
  require(keys(t,['kind','element','from','to']),'Exact native rigid owner and endpoints required.');
  const w=nativeRigidSourceAuthority(n,g,t.element),e=n.geometry?.elements?.filter(e=>e.element===t.element)??[];
  require(w.ok&&w.from===t.from&&w.to===t.to&&e.length===1&&vec(e[0].deltaMm)&&e[0].from===t.from&&e[0].to===t.to,'Rigid native source owner or signed vector differs.');
  return {owner:w,vectorMm:e[0].deltaMm,sourceLine:e[0].line};
 }
 if(t?.kind==='ANCHOR_POINT'){
  require(keys(t,['kind','node','line','component']),'Explicit native anchor record required.');
  const a=n.geometry?.anchors?.filter(a=>a.node===t.node&&a.line===t.line&&a.component===t.component)??[];
  require(a.length===1&&vec(a[0].pointMm),'Unique verified native coordinate anchor required.');return {nativeAnchor:a[0]};
 }
 if(t?.kind==='NORMAL_LAW'){
  require(keys(t,['kind','supportId','rowKey','station']),'Explicit restraint owner, row and station required.');
  const p=nativeRestraintAuthority(n,g,t.supportId),r=p.ok?p.rows.filter(r=>nativeLawDecisionKey(r)===t.rowKey):[];
  require(p.ok&&p.station===t.station&&r.length===1,'Exact verified restraint owner/slot differs.');
  return {supportId:p.supportId,componentId:p.componentId,station:p.station,carrierElement:p.carrierElement,row:r[0]};
 }
 throw Error('Unsupported observation kind.');
}
function compare(n,t,r,m){
 if(t.kind==='NORMAL_LAW'){
  let observed;
  if(m?.mode==='IDEAL_NORMAL'){require(keys(m,['mode']),'Ideal law has no finite stiffness.');observed={mode:m.mode};}
  else{
   const f=factor(stiffness,m?.unit);require(keys(m,['mode','value','unit'])&&m.mode==='FINITE_NORMAL'&&pos(m.value)&&f,'Explicit positive finite stiffness and reported units required.');
   const k=m.value*f;require(pos(k),'Observed stiffness outside finite range.');observed={mode:m.mode,stiffnessNPerMm:k};
  }
  return {nativeStiffnessAuthority:r.row.stiffnessAuthority,nativeStiffnessMode:r.row.stiffnessMode,rawNativeStiffnessNPerCm:r.row.originalStiffnessNPerCm,observed,status:'ORIGINAL_CONFIGURATION_REQUIRES_INDEPENDENT_REVIEW'};
 }
 const f=factor(lengths,m?.unit);require(keys(m,['value','unit','tolerance'])&&f&&pos(m.tolerance),'Explicit dimensions, units and comparison tolerance required.');
 const toleranceMm=m.tolerance*f;require(pos(toleranceMm),'Invalid comparison tolerance.');
 if(t.kind==='RIGID_LENGTH'){
  require(pos(m.value),'Positive finite length required.');const measuredLengthMm=m.value*f;require(pos(measuredLengthMm),'Length outside finite range.');
  const sourceLengthMm=r.owner.sourceLengthMm,differenceMm=measuredLengthMm-sourceLengthMm;
  return {sourceLengthMm,measuredLengthMm,differenceMm,toleranceMm,withinTolerance:Math.abs(differenceMm)<=toleranceMm,cycleAssessment:'LENGTH_ONLY_DIRECTION_NOT_ESTABLISHED'};
 }
 require(vec(m.value),'Provide three finite signed native-axis values, including explicit zero.');const measuredMm=scale(m.value,f);require(vec(measuredMm),'Values outside finite range.');
 if(t.kind==='ANCHOR_POINT'){
  const sourcePointMm=r.nativeAnchor.pointMm,differenceMm=diff(measuredMm,sourcePointMm);return {sourcePointMm,measuredPointMm:measuredMm,differenceMm,magnitudeMm:mag(differenceMm),toleranceMm,withinTolerance:mag(differenceMm)<=toleranceMm,cycleAssessment:'ABSOLUTE_COORDINATE_COMPARISON_ONLY'};
 }
 require(mag(measuredMm)>0,'Nonzero reported rigid vector required.');
 const sourceVectorMm=r.vectorMm,differenceMm=diff(measuredMm,sourceVectorMm),closure=nativeCycleCorrectionCandidates(n,t.element,toleranceMm);
 require(closure.ok,'Verified connected-component cycle evidence required.');
 const cycles=closure.cycles.map(c=>{const q=n.geometry.cycles.find(q=>q.id===c.id);require(q,'Original signed cycle unavailable.');const coefficient=q.walk.reduce((s,w)=>s+(w.element===t.element?w.sign:0),0);const hypotheticalResidualMm=c.residualMm.map((x,i)=>x+differenceMm[i]*coefficient||0);return {id:c.id,coefficient,originalResidualMm:c.residualMm,hypotheticalResidualMm,magnitudeMm:mag(hypotheticalResidualMm)};});
 return {sourceVectorMm,measuredVectorMm:measuredMm,differenceMm,toleranceMm,withinTolerance:mag(differenceMm)<=toleranceMm,connectedAnchorCount:closure.anchors.length,cycles,allCyclesWithinTolerance:cycles.length?cycles.every(c=>c.magnitudeMm<=toleranceMm):null,cycleAssessment:'HYPOTHETICAL_SIGNED_SUBSTITUTION_NOT_GEOMETRY_APPLICATION'};
}
export async function createExternalObservation(n,g,claim,documentBytes){
 try{
  require(checked(n,g),'Verify current original native source.');
  require(keys(claim,['target','measurement','reference'])&&typeof claim.reference==='string'&&claim.reference.trim()===claim.reference&&claim.reference.length>0,'Explicit source document page/record reference required.');
  const b=bytesOf(documentBytes);require(b&&b.byteLength>0,'Attach actual nonempty source document bytes.');
  const r=sourceRecord(n,g,claim.target),comparison=compare(n,claim.target,r,claim.measurement),d=await digest(b);
  const body={schema,sourceSha256:n.sourceSha256,document:{sha256:d,byteLength:b.byteLength,basis:d===n.sourceSha256?'SAME_NATIVE_BYTES_NOT_INDEPENDENT':'ATTACHED_BYTES_TRANSCRIPTION_NOT_AUTHENTICATED'},claim,sourceRecord:r,comparison,authority:'UNVERIFIED_TRANSCRIBED_OBSERVATION_ONLY',workingAssignment:false};
  return {ok:true,receipt:{...body,receiptSha256:await hash(body)}};
 }catch(e){return fail(String(e.message??e));}
}
export async function verifyExternalObservation(payload,n,g,documentBytes){
 try{
  require(payload?.schema===schema&&payload.sourceSha256===n?.sourceSha256,'Observation does not identify this original native source.');
  const e=await createExternalObservation(n,g,payload.claim,documentBytes);require(e.ok,e.reason);
  require(eq(e.receipt,payload),'Attached bytes, observation checksum, exact source record or comparison differ.');return e;
 }catch(e){return fail(String(e.message??e));}
}
export function observationClaimFromForm(target,fields){
 const number=k=>{const v=String(fields[k]??'').trim();require(v!==''&&finite(Number(v)),'Enter explicit finite '+k+'.');return Number(v);};
 require(target,'Select a native record.');
 const reference=String(fields.reference??'').trim();
 let measurement;
 if(target.kind==='NORMAL_LAW'){
  require(['IDEAL_NORMAL','FINITE_NORMAL'].includes(fields.mode),'Select explicit reported law.');
  measurement=fields.mode==='IDEAL_NORMAL'?{mode:fields.mode}:{mode:fields.mode,value:number('x'),unit:fields.unit};
 }else measurement={value:target.kind==='RIGID_LENGTH'?number('x'):[number('x'),number('y'),number('z')],unit:fields.unit,tolerance:number('tolerance')};
 return {target,measurement,reference};
}

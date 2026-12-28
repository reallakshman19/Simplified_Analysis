/** Bounded single-increment, conservative bilinear backbone reference.
 * This does not implement CAESAR unloading/reloading or combined friction
 * history. It uses the unchanged pinned frame/contact solver for trial
 * equilibrium, and independently checks the declared backbone force.
 */
import {runPtsIsoDiagnostic,PTS_ISO_INPUT_SCHEMA} from './ptsIso3dApi.js';
const dot=(a,b)=>a.reduce((sum,x,i)=>sum+x*b[i],0),scale=(a,k)=>a.map(v=>v*k),norm=v=>Math.hypot(...v);
const finite=Number.isFinite,near=(a,b,t=1e-7)=>finite(a)&&Math.abs(a-b)<=t*Math.max(1,Math.abs(b));
const allowed=['DOUBLE_ACTING','POSITIVE_FREE','NEGATIVE_FREE'];
export function validateMonotonicBilinearLaw(law){
 if(!law||!allowed.includes(law.direction)||!Array.isArray(law.sourceCosines)||law.sourceCosines.length!==3||!law.sourceCosines.every(finite)||Math.abs(norm(law.sourceCosines)-1)>1e-5||![law.k1NPerMm,law.k2NPerMm,law.fyN].every(finite)||law.k1NPerMm<=0||law.k2NPerMm<=0||law.k2NPerMm>law.k1NPerMm||law.fyN<=0)throw Error('Require bounded positive, nonhardening translation-bilinear law and original unit direction.');
 const normal=scale(law.sourceCosines,(law.direction==='NEGATIVE_FREE'?-1:1)/norm(law.sourceCosines));
 return {direction:law.direction,normal, k1:law.k1NPerMm,k2:law.k2NPerMm,fy:law.fyN,uy:law.fyN/law.k1NPerMm};
}
export function monotonicBilinearForce(law,q){
 if(law.direction!=='DOUBLE_ACTING'&&q>=0)return {branch:'OPEN',reactionN:0};
 const sign=Math.sign(q),a=Math.abs(q),post=a>law.uy;
 return {branch:post?(sign>0?'YIELD_POSITIVE':'YIELD_NEGATIVE'):'ELASTIC',reactionN:-sign*(post?law.fy+law.k2*(a-law.uy):law.k1*a)};
}
function trialContact(law,branch){
 const post=branch.startsWith('YIELD'),plane=post?(branch==='YIELD_POSITIVE'?-1:1)*(law.fy-law.k2*law.uy)/law.k2:0;
 return {id:'BILINEAR',nodeId:'B',normal:law.normal,bilateral:law.direction==='DOUBLE_ACTING',gapMm:0,settlementMm:plane,normalStiffnessNPerMm:post?law.k2:law.k1,frictionCoefficient:0};
}
export async function runMonotonicBilinearReference(declared,{solveTrial=runPtsIsoDiagnostic}={}){
 let law;try{law=validateMonotonicBilinearLaw(declared);}catch(e){return {status:'NOT_QUALIFIED',message:e.message,rows:[]};}
 // A manufactured straight axial member aligned with the native restraint
 // tests all skewed vectors without importing private source geometry.
 const E=200000,D=100,t=5,L=1000,A=Math.PI/4*(D*D-(D-2*t)**2),beamK=E*A/L;
 const geometry={unit:'mm',nodes:[{id:'A',x:0,y:0,z:0,restraint:'ANCHOR'},{id:'B',x:L*law.normal[0],y:L*law.normal[1],z:L*law.normal[2],restraint:'FREE'}],segments:[{id:'P',startNodeId:'A',endNodeId:'B',type:'PIPE',diameter:D,thickness:t,material:'Explicit steel',meta:{densityKgM3:7850,fluidDensityKgM3:0,insulationMm:0}}]};
 const qValues=law.direction==='DOUBLE_ACTING'?[-2*law.uy,-.5*law.uy,.5*law.uy,2*law.uy]:[-2*law.uy,-.5*law.uy,.5*law.uy];
 const rows=[];
 for(let j=0;j<qValues.length;j++){
  const qExpected=qValues[j],expected=monotonicBilinearForce(law,qExpected),force=beamK*qExpected-expected.reactionN;
  let branch='ELASTIC',out=null,actual=null,qa=null,iterations=0,seen=new Set();
  for(let k=0;k<8;k++){
   if(seen.has(branch))break;seen.add(branch);iterations++;
   const c=trialContact(law,branch),f=scale(law.normal,force);
   out=await solveTrial({schema:PTS_ISO_INPUT_SCHEMA,methodId:'spatial-frame-3d',scope:{kind:'REFERENCE_FIXTURE',id:'bilinear-monotonic-'+j},input:{geometry,settings:{modulusMPa:E,poisson:.3,accelerationMmS2:[0,0,0],thermalEnabled:false,pressureMPa:0,contacts:[c],nodeOverrides:{B:{loads:{x:f[0],y:f[1],z:f[2]}}}}}});
   if(out.status!=='CALCULATED')break;
   const r=out.result.results,node=r.nodeResults.B,contact=r.contact.records.find(x=>x.id==='BILINEAR');
   if(!contact)break;qa=dot(node.displacement.slice(0,3),law.normal);actual={reactionN:contact.normalReactionN,rootReactionN:dot(r.nodeResults.A.reaction.slice(0,3),law.normal),residual:r.freeResidualMax,globalEquilibrium:r.globalEquilibrium};
   const next=monotonicBilinearForce(law,qa).branch,stable=next===branch||next==='OPEN'&&branch==='ELASTIC';
   if(stable&&near(qa,qExpected)&&near(actual.reactionN,expected.reactionN)&&near(actual.rootReactionN,-beamK*qExpected)&&near(actual.residual,0,1e-5)&&actual.globalEquilibrium.every(v=>Math.abs(v)<=1e-5*Math.max(1,Math.abs(force)*L))){
    rows.push({status:'REFERENCE_VERIFIED',qExpected,actualQ:qa,force,branch:next,expectedReactionN:expected.reactionN,actualReactionN:actual.reactionN,expectedRootReactionN:-beamK*qExpected,actualRootReactionN:actual.rootReactionN,iterations,inputSha256:out.receipt.inputSha256});break;
   }
   if(stable)break;branch=next;
  }
  if(rows.length!==j+1)return {status:'NOT_QUALIFIED',message:'A trial branch did not meet independent force/displacement/equilibrium checks; physical trial values withheld.',failedReference:j+1,rows:[]};
 }
 return {status:'REFERENCE_VERIFIED',authority:'FIXED_INDEPENDENT_MONOTONIC_BACKBONE_ONLY',engineeringQualified:false,law,rows};
}

/** Explicit canonical single-increment coupled trial law adapter.
 * Each equilibrium trial calls the exact original PTS engine, including
 * its own finite normal contact/Coulomb iteration. Not accepted history:
 * a changed bilinear branch is a rejected outer trial, never a new stage.
 * No actual source release, no unloading/reversal semantics.
 */
export async function runMonotonicBilinearCase({geometry,settings,laws},{solveTrial=runPtsIsoDiagnostic}={}){
 const fail=(message,trials=0)=>({status:'NOT_QUALIFIED',message,trials,result:null,engineeringQualified:false,authority:'DIAGNOSTIC_ONLY_NO_ENGINEERING_RELEASE'});
 if(!geometry||!Array.isArray(geometry.nodes)||geometry.nodes.length>500||!Array.isArray(geometry.segments)||geometry.segments.length>1000||!Array.isArray(laws)||laws.length<1||laws.length>128||!settings||!Array.isArray(settings.contacts??[])||(settings.contacts?.length??0)+laws.length>256)return fail('Explicit bounded canonical model and source-independent laws required.');
 if(Object.hasOwn(settings,'contactFriction')||Object.hasOwn(settings,'caseMechanicalFactor')||Object.hasOwn(settings,'contactLoadPath')||Object.hasOwn(settings,'contactLoadStages'))return fail('History, friction override or implicit case scaling is not qualified.');
 let rows;try{
  const ids=new Set((settings.contacts??[]).map(c=>c.id)),nodes=new Set(geometry.nodes.map(n=>n.id));
  rows=laws.map(r=>{if(typeof r.id!=='string'||!r.id||ids.has(r.id)||!nodes.has(r.nodeId))throw Error('Unknown or duplicate law identity.');ids.add(r.id);return {id:r.id,nodeId:r.nodeId,law:validateMonotonicBilinearLaw(r)};});
 }catch(e){return fail(e.message);}
 const initial=rows.map(()=> 'ELASTIC');let branches=initial,seen=new Set();
 for(let t=1;t<=32;t++){
  const key=branches.join('|');if(seen.has(key))return fail('Outer bilinear branch cycle; no accepted physical output.',t-1);seen.add(key);
  const contacts=[...(settings.contacts??[]),...rows.map((r,i)=>({...trialContact(r.law,branches[i]),id:r.id,nodeId:r.nodeId}))];
  const req={schema:PTS_ISO_INPUT_SCHEMA,methodId:'spatial-frame-3d',scope:{kind:'INDEPENDENT_DIAGNOSTIC',id:'coupled-bilinear-single-increment'},input:{geometry,settings:{...settings,contacts}}};
  const out=await solveTrial(req);
  if(out.status!=='CALCULATED')return fail('Pinned frame/contact trial not converged or not qualified; physical trial withheld.',t);
  const f=out.result.results;
  if(!f.contactConverged||!Array.isArray(f.contact.records))return fail('Pinned frame/contact result lacks accepted contact equilibrium.',t);
  const check=[];
  for(const r of rows){
   const n=f.nodeResults[r.nodeId],c=f.contact.records.find(v=>v.id===r.id);
   if(!n||!c||!Array.isArray(n.displacement)||!finite(c.normalReactionN))return fail('Missing signed bilinear displacement or reaction.',t);
   const q=dot(r.law.normal,n.displacement.slice(0,3)),p=monotonicBilinearForce(r.law,q);
   check.push({id:r.id,nodeId:r.nodeId,branch:p.branch,qMm:q,expectedReactionN:p.reactionN,actualReactionN:c.normalReactionN,normal:r.law.normal});
  }
  const next=check.map(x=>x.branch==='OPEN'?'ELASTIC':x.branch);
  if(next.every((b,i)=>b===branches[i])){
   const lengthScale=Math.max(1,...geometry.nodes.map(n=>Math.hypot(n.x,n.y,n.z)));
   if(!check.every(x=>near(x.expectedReactionN,x.actualReactionN))||!finite(f.freeResidualMax)||f.freeResidualMax>1e-6*Math.max(1,out.result.loadScale)||!Array.isArray(f.globalEquilibrium)||f.globalEquilibrium.length!==6||!f.globalEquilibrium.every((v,i)=>finite(v)&&Math.abs(v)<=1e-6*Math.max(1,out.result.loadScale)*(i<3?1:lengthScale)))return fail('Converged branch failed independent force/residual checks.',t);
   return {status:'CALCULATED',authority:'COUPLED_SINGLE_INCREMENT_MONOTONIC_DIAGNOSTIC_ONLY',engineeringQualified:false,trials:t,lawChecks:check,result:out.result,inputSha256:out.receipt.inputSha256};
  }
  branches=next;
 }
 return fail('Outer bilinear iteration budget exhausted without a verified equilibrium.',32);
}

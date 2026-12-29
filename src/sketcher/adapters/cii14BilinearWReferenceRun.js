import {verifyDimensionedWrench} from '../../vendors/pts-iso3d/src/iso3d/solvers/engine/frame/wrenchAudit.js';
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
export async function runMonotonicBilinearCase({geometry,settings,laws},{solveTrial}){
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
  const req={schema:'pts-iso3d-diagnostic-input/v1',methodId:'spatial-frame-3d',scope:{kind:'INDEPENDENT_DIAGNOSTIC',id:'coupled-bilinear-single-increment'},input:{geometry,settings:{...settings,contacts}}};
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

// Canonical isolated receipt: a rejected trial never exposes physical design outputs.
const canonical=x=>JSON.stringify(x,(_k,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
const sha=async x=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(canonical(x)))),b=>b.toString(16).padStart(2,'0')).join('');
export async function runBilinearWReference(ref,engine){
 if(ref?.schema!=='cii14-W-monotonic-source-reference/v1'||ref.scope!=='ACTUAL_SOURCE_W_BILINEAR_MONOTONIC_REFERENCE'||ref.engineeringQualified!==false||ref.sourceRelease!=='BLOCKED'||await sha(ref.input)!==ref.inputSha256)throw Error('Exact source-bound canonical reference required.');
 if(ref.autoPath==='AUTO_ELASTIC_BRANCH_GUARD')return runAutoBilinearWReference(ref,engine);
 const trials=[];
 const solveTrial=async q=>{const r=engine.runSolver(q.methodId,q.input),x=r.results??{};trials.push({inputSha256:await sha(q.input),rawResultSha256:await sha(r),solverStatus:r.status,contactConverged:x.contactConverged??null,freeResidualMax:x.freeResidualMax??null,strictResidualBound:Number.isFinite(r.loadScale)?1e-6*Math.max(1,r.loadScale):null,globalEquilibrium:x.globalEquilibrium??null,...(ref.solverVariant?{dimensionedWrench:verifyDimensionedWrench(x.equilibriumWrench)}:{})});return {status:r.status,result:r,receipt:{inputSha256:trials.at(-1).inputSha256}};};
 const result=await runMonotonicBilinearCase(ref.input,{solveTrial}),wrenchAccepted=!ref.solverVariant||trials.at(-1)?.dimensionedWrench?.passed===true,accepted=result.status==='CALCULATED'&&wrenchAccepted,receipt={schema:'cii14-W-monotonic-result/v1',inputSha256:ref.inputSha256,sourceSha256:ref.sourceSha256,...(ref.solverVariant?{solverVariant:ref.solverVariant,precisionManifestSha256:ref.precisionManifestSha256}:{}),status:accepted?'REFERENCE_CALCULATED':'REFERENCE_REJECTED',reason:result.message??(!wrenchAccepted?'Dimensioned force/moment equilibrium check failed; physical output withheld.':null),contactLawCount:ref.input.laws.length,trials,accepted:accepted?{lawChecks:result.lawChecks,rawResultSha256:await sha(result.result)}:null,engineeringQualified:false,sourceRelease:'BLOCKED'};
 return {...receipt,resultSha256:await sha(receipt)};
}

export async function withPrecisionBilinearReference(ref){
 if(ref?.schema!=='cii14-W-monotonic-source-reference/v1'||ref.solverVariant||await sha(ref.input)!==ref.inputSha256)throw Error('Unchanged baseline diagnostic reference required.');
 const input={...ref.input,settings:{...ref.input.settings,contactRecovery:true,contactMaxIterations:320}};
 return {...ref,input,inputSha256:await sha(input),solverVariant:'precision-cold-reference-v2',precisionManifestSha256:'4412269e10726ec55df94f0494ea290953073ba273f09cb8c5628841411144f1'};
}

export async function withAutoBilinearWReference(ref){
 if(ref?.solverVariant!=='precision-cold-reference-v2'||ref.autoPath||await sha(ref.input)!==ref.inputSha256)throw Error('Explicit verified higher-precision cold reference required for Auto.');
 const a=ref.input,laws=a.laws.map(r=>({id:r.id,nodeId:r.nodeId,law:validateMonotonicBilinearLaw(r)})),input={geometry:a.geometry,baseSettings:{...a.settings,contacts:[...a.settings.contacts,...laws.map(r=>({...trialContact(r.law,'ELASTIC'),id:r.id,nodeId:r.nodeId}))]},steps:[{id:'SUS_W_ONLY',category:'SUSTAINED',settings:{caseMechanicalFactor:1,caseThermalFactor:0}}],adaptive:{sustained:true,thermal:false},laws:a.laws};
 return {...ref,input,inputSha256:await sha(input),autoPath:'AUTO_ELASTIC_BRANCH_GUARD'};
}
async function rawHash(x){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(x)))),b=>b.toString(16).padStart(2,'0')).join('');}
async function runAutoBilinearWReference(ref,engine){
 const a=ref.input,laws=a.laws.map(r=>({id:r.id,nodeId:r.nodeId,law:validateMonotonicBilinearLaw(r)})),faces=new Map(a.baseSettings.contacts.map(c=>[c.id,c]));
 if(a.steps.length!==1||a.steps[0].id!=='SUS_W_ONLY'||a.steps[0].settings?.caseMechanicalFactor!==1||a.steps[0].settings?.caseThermalFactor!==0||a.adaptive?.sustained!==true||a.adaptive?.thermal!==false||a.baseSettings.thermalEnabled!==false||a.baseSettings.contactRecovery!==true||a.baseSettings.contactMaxIterations!==320||faces.size!==a.baseSettings.contacts.length||new Set(laws.map(l=>l.id)).size!==laws.length||!laws.every(l=>canonical(faces.get(l.id))===canonical({...trialContact(l.law,'ELASTIC'),id:l.id,nodeId:l.nodeId})))throw Error('Exact Auto elastic branch reference contract required.');
 const r=engine.runSolver('contact-history',a);
 const stages=r.results?.steps??[],guards=stages.map(s=>{const f=s.frame,x=f?.results,w=verifyDimensionedWrench(x?.equilibriumWrench),limit=Number.isFinite(f?.loadScale)?1e-6*Math.max(1,f.loadScale):null,residual=x?.freeResidualMax??null,byId=new Map((x?.contact?.records??[]).map(c=>[c.id,c])),checks=laws.map(l=>{const u=x?.nodeResults?.[l.nodeId]?.displacement,c=byId.get(l.id);if(!u||!c)return {id:l.id,pass:false,branch:'MISSING'};const q=dot(l.law.normal,u.slice(0,3)),p=monotonicBilinearForce(l.law,q),actual=c.normalReactionN,pass=!p.branch.startsWith('YIELD')&&near(actual,p.reactionN);return {id:l.id,nodeId:l.nodeId,branch:p.branch,qMm:q,yieldMm:l.law.uy,expectedReactionN:p.reactionN,actualReactionN:actual,pass};});
 const cm=f?.residualMetrics?.contact,tolN=a.baseSettings.contactToleranceN??1e-6,tolU=a.baseSettings.contactToleranceMm??1e-7,contactOK=!!(cm&&[cm.normalN,cm.coneN,cm.slipDirectionN].every(v=>finite(v)&&Math.abs(v)<=tolN)&&finite(cm.penetrationMm)&&Math.abs(cm.penetrationMm)<=tolU),pass=s.status==='CALCULATED'&&x?.contactConverged===true&&finite(residual)&&limit!==null&&residual<=limit&&w.passed&&contactOK&&checks.every(q=>q.pass);
 return {id:s.id,solverStatus:s.status,contactConverged:x?.contactConverged??false,freeResidualMax:residual,strictResidualBound:limit,dimensionedWrench:w,contact:cm??null,contactOK,mechanicalFactor:x?.caseMechanicalFactor??null,lawCount:checks.length,lawPassed:checks.filter(q=>q.pass).length,yieldedLawIds:checks.filter(q=>q.branch.startsWith('YIELD')).map(q=>q.id),checks,pass};});
 const ok=r.status==='CALCULATED'&&r.results?.lastConvergedStep==='SUS_W_ONLY'&&guards.length>0&&guards.every(g=>g.pass);
 const receipt={schema:'cii14-W-monotonic-result/v1',inputSha256:ref.inputSha256,sourceSha256:ref.sourceSha256,solverVariant:ref.solverVariant,precisionManifestSha256:ref.precisionManifestSha256,autoPath:ref.autoPath,status:ok?'REFERENCE_CALCULATED':'REFERENCE_REJECTED',reason:ok?null:'Auto adaptive reference failed contact, structural, signed wrench, or elastic bilinear branch checks; yielded history is not qualified and physical values are withheld.',contactLawCount:laws.length,lastConvergedStep:r.results?.lastConvergedStep??null,trials:guards.map(({checks,...v})=>v),accepted:ok?{lawChecks:guards.at(-1).checks,acceptedStageLawChecks:guards.map(g=>({id:g.id,checks:g.checks})),rawResultSha256:await rawHash(r)}:null,engineeringQualified:false,sourceRelease:'BLOCKED'};
 return {...receipt,resultSha256:await sha(receipt)};
}

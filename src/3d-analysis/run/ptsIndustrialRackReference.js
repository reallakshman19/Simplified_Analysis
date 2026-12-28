// Fixed original PTS synthetic industrial rack reference. No arbitrary model,
// plant geometry, code or ordinary native Run authority.
import {PTS_ISO_UPSTREAM} from '../../core/ptsIso3d/ptsIso3dApi.js';
import {PCD_UPSTREAM,runPcdSolver} from '../../core/pcd/pcdApi.js';
import {localSolidInputHash as digest} from './ptsNativeLocalSolidReview.js';
const need=(ok,msg)=>{if(!ok)throw Error(msg);},finite=Number.isFinite,maxAbs=v=>Math.max(...v.map(Math.abs)),vec=(x,n)=>Array.isArray(x)&&x.length===n&&x.every(finite),near=(a,b,t=1e-6)=>finite(a)&&finite(b)&&Math.abs(a-b)<=t;
export function rackReferenceRequest(count,start){
 need([48,96].includes(count)&&['warm','cold'].includes(start),'Select frozen N48 or N96 rack and warm/cold start.');
 const nodes=[{id:'A',x:0,y:0,z:0,restraint:'ANCHOR',meta:{}}],contacts=[];
 for(let i=1;i<=count;i++){
  const id='N'+i,row=i%6?[]:[{id:id+':rest',nodeId:id,axis:'z',sign:1,gapMm:0,frictionCoefficient:.3,tangentialStiffnessNPerMm:1000}];
  contacts.push(...row);nodes.push({id,x:i*1000,y:Math.floor(i/24)%2*800,z:0,meta:{contacts:row}});
 }
 const segments=nodes.slice(1).map(({id},i)=>({id:'S'+i,startNodeId:nodes[i].id,endNodeId:id,type:'PIPE',diameter:219.1,thickness:8.18,material:'Carbon Steel',meta:{tOperate:450,tInstall:70,internalMPa:1.5,pressure:{axialBasis:'CLOSED_END_EXTENSION',internalMPa:1.5,axialBasisSource:'MEMBER'},densityKgM3:7850,insulationMm:0,fluidDensityKgM3:1000,allowFamilyScreening:true,pipe:{od_mm:219.1,wall_mm:8.18}}}));
 const baseSettings={trackContactTrials:true,contactRampSustained:true,isoMaterialMassScreening:true,...(start==='cold'?{contactWarmStart:false}:{}),contacts,accelerationMmS2:[0,0,-9806.65]};
 const steps=[{id:'SUS',category:'SUSTAINED',settings:{caseThermalFactor:0,caseMechanicalFactor:1}},{id:'OPE',category:'OPERATING',settings:{caseThermalFactor:1,caseMechanicalFactor:1}}];
 return {geometry:{unit:'mm',nodes,segments},baseSettings,steps,adaptive:{thermal:true,sustained:true,cycle:false}};
}
function summarizeSource(out,q){
 const r=out.results,f=r?.steps?.at(-1)?.frame?.results,rows=r?.convergence,accepted=rows?.filter(x=>x.accepted)??[],n=q.geometry.nodes.length,count=q.baseSettings.contacts.length;
 need(out.status==='CALCULATED'&&r.lastConvergedStep==='OPE'&&r.steps.length===accepted.length&&r.steps.every(s=>s.frame.results.contactConverged&&vec(s.frame.results.globalEquilibrium,6)&&Object.keys(s.frame.results.contactResults).length===count)&&accepted.every(x=>x.supports.length===count&&x.supports.every(s=>finite(s.forceResidualN)&&finite(s.gapResidualMm)&&!s.issues.length)),'Migrated rack history did not fully converge with complete accepted physical evidence.');
 const terminal=q.geometry.nodes.flatMap(n=>f.nodeResults[n.id].displacement.slice(0,3)),contacts=Object.values(f.contactResults).map(c=>({id:c.id,nodeId:c.nodeId,mode:c.mode,normalReactionN:c.normalReactionN,frictionGlobalN:c.frictionGlobalN,clearanceMm:c.clearanceMm}));
 const result={status:out.status,last:r.lastConvergedStep,stages:r.steps.map((s,i)=>({id:s.id,...r.stageFactors[i]})),accepted:accepted.length,rejected:rows.length-accepted.length,warm:rows.filter(x=>x.start.startsWith('warm')).length,solves:rows.reduce((sum,x)=>sum+x.linearSolves,0),contactRatio:Math.max(...accepted.map(x=>x.governing?.ratio??0)),forceN:maxAbs(r.steps.flatMap(s=>s.frame.results.globalEquilibrium.slice(0,3))),momentNmm:maxAbs(r.steps.flatMap(s=>s.frame.results.globalEquilibrium.slice(3))),dissipation:r.totalDissipationNmm,terminal,contacts};
 need(vec(terminal,3*n)&&contacts.length===count&&contacts.every(c=>finite(c.normalReactionN)&&vec(c.frictionGlobalN,3)&&finite(c.clearanceMm))&&result.contactRatio<=1&&result.forceN<.001&&result.momentNmm<10&&result.dissipation>0&&result.solves<(n===49?300:416),'Original rack gate criteria failed.');
 return result;
}
export function compareRackReference(a,b){
 let comparisons=0;const eq=(x,y)=>{need(x===y,'Source gate discrete result mismatch');comparisons++;},num=(x,y,t)=>{need(near(x,y,t),'Source gate numerical result mismatch');comparisons++;};
 for(const k of ['status','last','accepted','rejected','warm','solves'])eq(a[k],b[k]);
 eq(a.stages.length,b.stages.length);for(let i=0;i<b.stages.length;i++){eq(a.stages[i].id,b.stages[i].id);num(a.stages[i].mechanicalFactor,b.stages[i].mechanicalFactor,1e-12);num(a.stages[i].thermalFactor,b.stages[i].thermalFactor,1e-12);}
 for(const k of ['contactRatio','forceN','momentNmm','dissipation'])num(a[k],b[k],k==='dissipation'?Math.max(1e-6,Math.abs(b[k])*1e-7):k==='momentNmm'?1e-4:1e-6);
 eq(a.terminal.length,b.terminal.length);a.terminal.forEach((v,i)=>num(v,b.terminal[i],1e-6));
 eq(a.contacts.length,b.contacts.length);for(const c of b.contacts){const d=a.contacts.find(x=>x.id===c.id);need(d,'Missing source contact');eq(d.nodeId,c.nodeId);eq(d.mode,c.mode);num(d.normalReactionN,c.normalReactionN,1e-4);num(d.clearanceMm,c.clearanceMm,1e-6);d.frictionGlobalN.forEach((v,i)=>num(v,c.frictionGlobalN[i],1e-4));}
 return comparisons;
}
// Native failure returned as diagnostic status only; rejected frame results
// never published. Even explicit replay must independently converge to OPE.
function nativeSummary(out,q){
 const r=out.results??{},rows=r.steps??[],last=r.lastConvergedStep??null,ok=out.status==='CALCULATED'&&last==='OPE'&&rows.every(s=>s.frame?.results?.contactConverged===true);
 const accepted=rows.filter(s=>s.frame?.results?.contactConverged===true&&s.id!==undefined),f=ok?rows.at(-1).frame.results:null,failed=rows.find(s=>s.frame?.results?.contactConverged!==true),residual=failed?.frame?.residualMetrics?.contact,contact=failed?.frame?.results?.contact;
 const failure=failed?{id:failed.id,iterations:finite(contact?.iterations)?contact.iterations:null,residual:Object.fromEntries(['normalN','coneN','penetrationMm','slipDirectionN'].map(k=>[k,finite(residual?.[k])?residual[k]:null])),warnings:(contact?.warnings??[]).filter(x=>typeof x==='string').slice(0,10)}:null;
 return {status:out.status,last,accepted:accepted.length,rejected:rows.length-accepted.length,dissipation:ok?r.totalDissipationNmm:null,terminal:ok?q.geometry.nodes.flatMap(n=>f.nodeResults[n.id].displacement.slice(0,3)):null,failure,warning:ok?null:'Native history did not reach converged OPE; rejected physical results withheld.'};
}
export async function runIndustrialRackReferenceWorker(opts){
 need(opts&&Object.keys(opts).length===2,'Fixed reference only');const q=rackReferenceRequest(opts.count,opts.start),inputSha256=await digest(q),{createIso3dEngine}=await import('../../vendors/pts-iso3d/src/iso3d/solvers/isoSolverRegistry.js'),engine=createIso3dEngine();
 const s=engine.runSolver('contact-history',q,{assets:{componentRows:[]}}),source=summarizeSource(s,q);
 const native=nativeSummary(runPcdSolver('contact-history',q),q);
 const steps=source.stages.map(x=>({id:x.id,category:x.id.startsWith('SUS')?'SUSTAINED':'OPERATING',settings:{caseMechanicalFactor:x.mechanicalFactor,caseThermalFactor:x.thermalFactor}}));
 const replay=nativeSummary(runPcdSolver('contact-history',{...q,steps}),q);
 return {scope:'FIXED_ORIGINAL_SYNTHETIC_RACK_REFERENCE',engineeringQualified:false,inputSha256,sourceEngine:PTS_ISO_UPSTREAM,nativeEngine:PCD_UPSTREAM,source,native,replay};
}

// Explicit reviewed straight-chain source history, not a native default or
// general design calculation. Exact source fields only, zero insulation.
import {PTS_ISO_UPSTREAM} from '../../core/ptsIso3d/ptsIso3dApi.js';
import {localSolidInputHash as digest} from './ptsNativeLocalSolidReview.js';
const finite=Number.isFinite,record=x=>x&&typeof x==='object'&&!Array.isArray(x),only=(x,ks)=>record(x)&&Object.keys(x).every(k=>ks.includes(k)),id=x=>typeof x==='string'&&x.length>0&&x.length<=120&&!['__proto__','prototype','constructor'].includes(x),vec=(v,n)=>Array.isArray(v)&&v.length===n&&v.every(finite),need=(q,m)=>{if(!q)throw Error(m);},same=(a,b)=>JSON.stringify(a)===JSON.stringify(b),nneg=x=>finite(x)&&x>=0;
export function compileReviewedSourceFriction(model,start){
 need(only(model,['nodes','members'])&&Array.isArray(model.nodes)&&model.nodes.length>=2&&model.nodes.length<=101&&Array.isArray(model.members)&&model.members.length===model.nodes.length-1&&['warm','cold'].includes(start),'Bounded connected straight chain with 2–101 nodes and explicit warm/cold required');
 const map=new Map(),contacts=[],degree=new Map(),nodes=[];
 for(const n of model.nodes){
  need(only(n,['id','point','restraint','meta'])&&id(n.id)&&!map.has(n.id)&&vec(n.point,3)&&['ANCHOR','FREE',undefined].includes(n.restraint)&&record(n.meta),'Invalid original node '+n?.id);
  const c=n.meta.contacts??[];need(only(n.meta,['contacts'])&&Array.isArray(c)&&c.length<=1,'Only exact legacy explicit single ideal-normal REST law or anchor/free node '+n.id);
  need(n.restraint!=='ANCHOR'||c.length===0,'Anchor has contradictory contact '+n.id);
  for(const a of c){need(only(a,['id','nodeId','axis','sign','gapMm','frictionCoefficient','tangentialStiffnessNPerMm'])&&a.id===n.id+':rest'&&a.nodeId===n.id&&a.axis==='z'&&a.sign===1&&nneg(a.gapMm)&&a.gapMm<=100&&nneg(a.frictionCoefficient)&&a.frictionCoefficient<=1&&finite(a.tangentialStiffnessNPerMm)&&a.tangentialStiffnessNPerMm>0&&a.tangentialStiffnessNPerMm<=1e6,'Explicit bounded +Z friction REST with positive tangential stiffness required '+n.id);contacts.push(structuredClone(a));}
  map.set(n.id,n);degree.set(n.id,[]);nodes.push({id:n.id,x:n.point[0],y:n.point[1],z:n.point[2],...(n.restraint==='ANCHOR'?{restraint:'ANCHOR'}:{}),meta:structuredClone(n.meta)});
 }
 need(contacts.length>=1&&contacts.length<=16&&contacts.some(c=>c.frictionCoefficient>0)&&nodes.filter(n=>n.restraint==='ANCHOR').length===1&&nodes.every(n=>Math.abs(n.z-nodes[0].z)<=1e-8),'One anchor, 1–16 explicit REST contacts and horizontal centerline only');
 const segments=[],ids=new Set();let common,totalL=0;
 for(const s of model.members){
  const m=s.meta,a=map.get(s.startAnchorId),b=map.get(s.endAnchorId);need(only(s,['id','startAnchorId','endAnchorId','type','diameter','thickness','material','meta'])&&id(s.id)&&!ids.has(s.id)&&a&&b&&a!==b&&s.type==='PIPE'&&s.material==='Carbon Steel'&&finite(s.diameter)&&s.diameter>=10&&s.diameter<=2000&&finite(s.thickness)&&s.thickness>=.01&&s.diameter>2*s.thickness,'Explicit original straight Carbon Steel circular pipe required '+s.id);
  const L=Math.hypot(...b.point.map((x,i)=>x-a.point[i]));need(L>=10&&L<=1e5,'Explicit bounded physical chord required '+s.id);totalL+=L;
  need(only(m,['tOperate','tInstall','internalMPa','externalMPa','pressure','densityKgM3','fluidDensityKgM3','insulationMm','allowFamilyScreening','pipe','od_mm','wall_mm','insulationDensityKgM3'])&&finite(m.tOperate)&&finite(m.tInstall)&&m.tOperate>=32&&m.tOperate<=600&&m.tInstall>=32&&m.tInstall<=600&&nneg(m.internalMPa)&&m.internalMPa<=20&&nneg(m.externalMPa)&&m.externalMPa<=m.internalMPa&&only(m.pressure,['axialBasis','internalMPa','externalMPa'])&&m.pressure.axialBasis==='CLOSED_END_EXTENSION'&&(m.pressure.internalMPa===undefined||m.pressure.internalMPa===m.internalMPa)&&(m.pressure.externalMPa===undefined||m.pressure.externalMPa===m.externalMPa)&&finite(m.densityKgM3)&&m.densityKgM3>0&&m.densityKgM3<=100000&&nneg(m.fluidDensityKgM3)&&m.fluidDensityKgM3<=100000&&m.insulationMm===0&&m.insulationDensityKgM3===undefined&&m.allowFamilyScreening===true&&(!m.pipe||only(m.pipe,['od_mm','wall_mm'])&&m.pipe.od_mm===s.diameter&&m.pipe.wall_mm===s.thickness)&&(m.od_mm??s.diameter)===s.diameter&&(m.wall_mm??s.thickness)===s.thickness,'Explicit reviewed family-screening, pressure, temperature, mass and zero insulation basis required '+s.id);
  const p=[s.diameter,s.thickness,m.densityKgM3,m.fluidDensityKgM3,m.tInstall,m.tOperate,m.internalMPa,m.externalMPa];if(common)need(same(p,common),'Nonuniform section/process, transitions or additional case authority held');else common=p;
  ids.add(s.id);degree.get(a.id).push(b.id);degree.get(b.id).push(a.id);
  segments.push({id:s.id,startNodeId:a.id,endNodeId:b.id,type:'PIPE',diameter:s.diameter,thickness:s.thickness,material:s.material,meta:{...structuredClone(m),pipe:{od_mm:s.diameter,wall_mm:s.thickness},pressure:{...m.pressure,internalMPa:m.internalMPa,externalMPa:m.externalMPa,axialBasis:'CLOSED_END_EXTENSION',axialBasisSource:'MEMBER'}}});
 }
 const anchor=nodes.find(n=>n.restraint==='ANCHOR'),seen=new Set([anchor.id]),queue=[anchor.id];for(let i=0;i<queue.length;i++)for(const v of degree.get(queue[i]))if(!seen.has(v)){seen.add(v);queue.push(v);}
 need(totalL<=2e5&&seen.size===nodes.length&&degree.get(anchor.id).length===1&&[...degree.values()].every(v=>v.length<=2),'Only connected unbranched single-anchor end-supported planar chain');
 return {geometry:{unit:'mm',nodes,segments},baseSettings:{trackContactTrials:true,contactRampSustained:true,isoMaterialMassScreening:true,...(start==='cold'?{contactWarmStart:false}:{}),contacts,accelerationMmS2:[0,0,-9806.65]},steps:[{id:'SUS',category:'SUSTAINED',settings:{caseThermalFactor:0,caseMechanicalFactor:1}},{id:'OPE',category:'OPERATING',settings:{caseThermalFactor:1,caseMechanicalFactor:1}}],adaptive:{thermal:true,sustained:true,cycle:false}};
}
const peak=v=>Math.max(...v.map(Math.abs));
function project(q,o){
 const r=o.results??{},rows=r.convergence??[],accepted=rows.filter(x=>x.accepted===true),frames=r.steps??[],rejected=rows.filter(x=>x.accepted===false).map(x=>({id:x.id,referenceStep:x.referenceStep??null,mechanicalFactor:x.mechanicalFactor,thermalFactor:x.thermalFactor,iterations:x.iterations,governing:x.governing??null,supports:(x.supports??[]).map(s=>({id:s.id,forceResidualN:s.forceResidualN,gapResidualMm:s.gapResidualMm,issues:s.issues}))}));
 if(o.status!=='CALCULATED'||r.lastConvergedStep!=='OPE')return {status:'HOLD_INCOMPLETE_SOURCE_HISTORY',last:r.lastConvergedStep??null,acceptedCount:accepted.length,rejected,stages:[],warnings:o.warnings??[]};
 need(accepted.length===frames.length&&frames.length>1&&frames.some(s=>s.id==='SUS')&&frames.at(-1).id==='OPE'&&r.stageFactors?.length===frames.length&&new Set(frames.map(s=>s.id)).size===frames.length,'Missing achieved source checkpoints');
 const contacts=q.baseSettings.contacts,nids=q.geometry.nodes.map(n=>n.id),mids=q.geometry.segments.map(s=>s.id);let work=0,prev=null,thermal=0,mechanical=0;
 const stages=frames.map((s,i)=>{
  const f=s.frame?.results,c=accepted[i],a=r.stageFactors[i],w=f?.equilibriumWrench;
  need(s.id===c.id&&s.referenceStep===prev&&c.referenceStep===prev&&s.status==='CALCULATED'&&f?.contactConverged===true&&vec(f.globalEquilibrium,6)&&peak(f.globalEquilibrium.slice(0,3))<.001&&peak(f.globalEquilibrium.slice(3))<10&&finite(c.governing?.ratio??0)&&(c.governing?.ratio??0)<=1&&c.supports.length===contacts.length&&c.supports.every(x=>finite(x.forceResidualN)&&finite(x.gapResidualMm)&&!x.issues.length)&&a.mechanicalFactor>=mechanical&&a.mechanicalFactor<=1&&a.thermalFactor>=thermal&&a.thermalFactor<=1&&(!a.thermalFactor||a.mechanicalFactor===1),'Unverified accepted source equilibrium or chronology '+s.id);
  need(nneg(s.incrementDissipationNmm)&&nneg(s.totalDissipationNmm)&&Math.abs(s.totalDissipationNmm-(work+s.incrementDissipationNmm))<=1e-7*Math.max(1,s.totalDissipationNmm),'Work mismatch '+s.id);work=s.totalDissipationNmm;prev=s.id;thermal=a.thermalFactor;mechanical=a.mechanicalFactor;
  const nodeResults=Object.fromEntries(nids.map(id=>{const n=f.nodeResults[id];need(vec(n?.reaction,6)&&vec(n?.displacement,6),'Missing signed node result '+id);return [id,{reaction:n.reaction,displacement:n.displacement}];}));
  const memberForces=Object.fromEntries(mids.map(id=>{const m=f.elementResults[id];need(vec(m?.localEndForces,12),'Missing signed member result '+id);return [id,m.localEndForces];}));
  const faces=Object.values(f.contactResults??{}).map(x=>{const face=contacts.find(c=>c.id===x.id&&c.nodeId===x.nodeId);need(face&&nneg(x.normalReactionN)&&vec(x.frictionGlobalN,3)&&Math.hypot(...x.frictionGlobalN)<=face.frictionCoefficient*x.normalReactionN+1e-6&&Math.abs(x.frictionGlobalN[2])<=1e-6&&finite(x.clearanceMm)&&['OPEN','SLIP','STICK','NORMAL'].includes(x.mode),'Missing or inadmissible signed contact face '+x.id);return {id:x.id,nodeId:x.nodeId,mode:x.mode,normalReactionN:x.normalReactionN,frictionGlobalN:x.frictionGlobalN,clearanceMm:x.clearanceMm};});
  need(faces.length===contacts.length&&new Set(faces.map(x=>x.id)).size===contacts.length&&nneg(f.totalMassKg),'Incomplete achieved physical results');
  return {id:s.id,referenceStep:s.referenceStep,...a,incrementDissipationNmm:s.incrementDissipationNmm,totalDissipationNmm:work,knownMassKg:f.totalMassKg,globalEquilibrium:f.globalEquilibrium,contactResidualRatio:c.governing?.ratio??0,nodeResults,memberForces,faces};
 });
 need(mechanical===1&&thermal===1&&Math.abs(work-r.totalDissipationNmm)<=1e-7*Math.max(1,work),'Full achieved OPE/work mismatch');
 return {status:'CALCULATED_REVIEWED_SOURCE_HISTORY',last:'OPE',acceptedCount:accepted.length,rejected,stages,workNmm:work,warnings:o.warnings??[]};
}
export async function runReviewedSourceFrictionWorker(input){
 need(only(input,['model','start','sourceSha256'])&&/^[a-f0-9]{64}$/.test(input.sourceSha256),'Exact source digest required');
 const q=compileReviewedSourceFriction(input.model,input.start),{createIso3dEngine}=await import('../../vendors/pts-iso3d/src/iso3d/solvers/isoSolverRegistry.js'),o=createIso3dEngine().runSolver('contact-history',q,{assets:{componentRows:[]}});
 return {engine:PTS_ISO_UPSTREAM,inputSha256:await digest(input),solverInputSha256:await digest(q),engineeringQualified:false,sourceSha256:input.sourceSha256,...project(q,o)};
}

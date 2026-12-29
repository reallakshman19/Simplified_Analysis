// Bounded static per-case rigid mass snapshots through unchanged native PCD.
// Source named case overrides of insulation cannot be applied to computedArmMass
// by the native case-member whitelist. Materialize each physical case first,
// then solve it independently; signed differences are not a code stress range.
import {validateRigidRootReview,recoverReviewedRigidRoot} from './ptsNativeRigidRootReview.js';
import {compileExplicitRigidMassSnapshot} from './ptsNativeRigidMass.js';
import {PCD_UPSTREAM,runPcdSolver} from '../../core/pcd/pcdApi.js';
const finite=Number.isFinite,ok=(q,m)=>{if(!q)throw Error(m);},record=x=>x&&typeof x==='object'&&!Array.isArray(x),only=(x,keys)=>record(x)&&Object.keys(x).every(k=>keys.includes(k)),nn=x=>finite(x)&&x>=0,vec=(x,n)=>Array.isArray(x)&&x.length===n&&x.every(finite);
const sorted=x=>Array.isArray(x)?x.map(sorted):record(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,sorted(x[k])])):x;
const digest=async x=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(sorted(x))))),b=>b.toString(16).padStart(2,'0')).join('');
const validId=x=>typeof x==='string'&&x.length>0&&!['__proto__','constructor','prototype'].includes(x);
const pressure=p=>only(p,['internalMPa','externalMPa','axialBasis','axialBasisSource'])&&nn(p.internalMPa)&&nn(p.externalMPa)&&p.axialBasis==='CLOSED_END_EXTENSION';
const overrides=['tOperate','tInstall','fluidDensityKgM3','insulationMm','insulationDensityKgM3','pressure'];
const validPatch=p=>only(p,overrides)&&Object.entries(p).every(([k,v])=>k==='pressure'?pressure(v):k.startsWith('t')?finite(v)&&v>=-459.67:nn(v));
const isBody=s=>['VALVE','FLANGE','RIGID','TEE'].includes(s.type)&&s.meta.rigid===true;
const near=(a,b)=>finite(a)&&Math.abs(a-b)<=1e-7*Math.max(1,Math.abs(b));
export function prepareNativeRigidNamedCases(request){
 const {geometry,cases,ranges=[],baseSettings={},sharedOwnerReviews=[],caseSharedOwnerReviews={},rootReview}=request;
 ok(only(request,['geometry','cases','ranges','baseSettings','sharedOwnerReviews','caseSharedOwnerReviews','rootReview'])&&only(geometry,['unit','nodes','segments'])&&geometry.unit==='mm'&&Array.isArray(geometry.nodes)&&geometry.nodes.length>=2&&geometry.nodes.length<=101&&Array.isArray(geometry.segments)&&geometry.segments.length===geometry.nodes.length-1,'Explicit bounded connected static source route required');
 ok(only(baseSettings,['accelerationMmS2','elasticResidualTolerance','caseResultSharing'])&&(baseSettings.accelerationMmS2===undefined||vec(baseSettings.accelerationMmS2,3))&&(baseSettings.elasticResidualTolerance===undefined||baseSettings.elasticResidualTolerance===1e-6)&&baseSettings.caseResultSharing!==true,'Unsupported base controls');
 const ns=new Map(geometry.nodes.map(n=>[n.id,n])),ms=new Map(geometry.segments.map(m=>[m.id,m])),incident=new Map(geometry.nodes.map(n=>[n.id,[]]));
 ok(ns.size===geometry.nodes.length&&ms.size===geometry.segments.length&&geometry.nodes.every(n=>only(n,['id','x','y','z','restraint'])&&validId(n.id)&&vec([n.x,n.y,n.z],3)&&['ANCHOR','FREE'].includes(n.restraint))&&geometry.nodes.filter(n=>n.restraint==='ANCHOR').length===1,'Explicit anchor/free route only');
 const bodyIds=[],teeIds=new Set();
 for(const s of geometry.segments){
  const m=s.meta,a=ns.get(s.startNodeId),b=ns.get(s.endNodeId);
  ok(only(s,['id','type','startNodeId','endNodeId','diameter','thickness','material','meta'])&&validId(s.id)&&a&&b&&a!==b&&Math.hypot(b.x-a.x,b.y-a.y,b.z-a.z)>0&&finite(s.diameter)&&finite(s.thickness)&&s.thickness>0&&s.diameter>2*s.thickness&&s.material==='Carbon Steel'&&record(m)&&validPatch(Object.fromEntries(overrides.map(k=>[k,m[k]]))),'Explicit material/section and operating properties required '+s.id);
  incident.get(a.id).push(b.id);incident.get(b.id).push(a.id);
  if(isBody(s)&&s.type==='TEE'){
   ok(only(m,[...overrides,'rigid','massOwnerId','sourceSegmentId','teePortRole','massScope','massKg','fluidVolumeMm3','insulationOdMm'])&&validId(m.massOwnerId)&&validId(m.sourceSegmentId)&&['EP1','EP2','BP'].includes(m.teePortRole)&&m.massScope==='OWNER'&&nn(m.massKg)&&nn(m.fluidVolumeMm3)&&finite(m.insulationOdMm)&&m.insulationOdMm>0,'Explicit reviewed shared tee owner required '+s.id);
   bodyIds.push(s.id);teeIds.add(s.id);
  }else if(isBody(s)){
   ok(only(m,[...overrides,'rigid','massKg','fluidVolumeMm3','insulationOdMm','massCenterFraction','massCenterOffsetMm'])&&nn(m.massKg)&&nn(m.fluidVolumeMm3)&&finite(m.insulationOdMm)&&m.insulationOdMm>0&&nn(m.massCenterFraction)&&m.massCenterFraction<=1&&vec(m.massCenterOffsetMm,3),'Explicit standalone rigid owner, mass, volume, OD and COG required '+s.id);bodyIds.push(s.id);
  }else ok(s.type==='PIPE'&&only(m,[...overrides,'densityKgM3','massKgPerM'])&&finite(m.densityKgM3)&&m.densityKgM3>0&&(m.massKgPerM===undefined||nn(m.massKgPerM)),'Only flexible straight PIPE and explicit rigid bodies '+s.id);
 }
 const queue=[geometry.nodes.find(n=>n.restraint==='ANCHOR').id],seen=new Set(queue);
 for(let i=0;i<queue.length;i++)for(const n of incident.get(queue[i]))if(!seen.has(n)){queue.push(n);seen.add(n);}
 ok(bodyIds.length&&seen.size===ns.size&&[...incident.values()].every(x=>x.length<=3),'Disconnected or missing rigid owner');
 const teeOwners=new Set(geometry.segments.filter(s=>teeIds.has(s.id)).map(s=>s.meta.massOwnerId));
 ok(Array.isArray(sharedOwnerReviews)&&sharedOwnerReviews.length===teeOwners.size&&new Set(sharedOwnerReviews.map(r=>r.ownerId)).size===teeOwners.size&&sharedOwnerReviews.every(r=>teeOwners.has(r.ownerId))&&record(caseSharedOwnerReviews)&&Array.isArray(cases)&&Object.keys(caseSharedOwnerReviews).every(id=>cases.some(c=>c.id===id)),'Exact baseline owner reviews and named case review IDs required');
 if(!teeIds.size)ok(Object.keys(caseSharedOwnerReviews).length===0,'Unexpected shared owner case review');
 for(const [nid,ends] of incident)if(ends.length===3){const arms=geometry.segments.filter(s=>s.startNodeId===nid||s.endNodeId===nid);ok(arms.every(s=>teeIds.has(s.id)&&s.meta.massOwnerId===arms[0].meta.massOwnerId),'Only a reviewed physical tee may branch '+nid);}
 // Verify original baseline exact allocation before any profile patches; an
 // achieved changed envelope must have its own explicit source review.
 if(teeIds.size)compileExplicitRigidMassSnapshot(geometry,{},sharedOwnerReviews);
 for(const [id,ends] of incident)if(ends.length===2){const n=ns.get(id),dir=k=>{const q=ns.get(k),d=[q.x-n.x,q.y-n.y,q.z-n.z],L=Math.hypot(...d);return d.map(v=>v/L);},a=dir(ends[0]),b=dir(ends[1]);ok(Math.abs(a.reduce((sum,v,i)=>sum+v*b[i],0)+1)<1e-9,'Unrepresented corner in straight rigid source route '+id);}
 ok(Array.isArray(cases)&&cases.some(c=>c.id==='SUS')&&cases.some(c=>c.id==='OPE1')&&cases.length>=2&&cases.length<=5&&new Set(cases.map(c=>c.id)).size===cases.length,'Invalid named cases');
 const expectedCategory={SUS:'SUSTAINED',OPE1:'OPERATING',OPE2:'OPERATING',SUS2:'SUSTAINED',HYD:'SUSTAINED'};
 const compiled=cases.map(c=>{
  const settings=c.settings??{};ok(only(c,['id','category','settings'])&&Object.hasOwn(expectedCategory,c.id)&&c.category===expectedCategory[c.id]&&only(settings,['caseThermalFactor','fluidDensityOverrideKgM3','memberCaseOverrides','nodeOverrides'])&&(settings.caseThermalFactor===undefined||settings.caseThermalFactor===0&&c.category==='SUSTAINED')&&(settings.fluidDensityOverrideKgM3===undefined||nn(settings.fluidDensityOverrideKgM3)),'Unsupported case '+c.id);
  const per=settings.memberCaseOverrides??{},node=settings.nodeOverrides??{};ok(record(per)&&Object.entries(per).every(([id,p])=>ms.has(id)&&validPatch(p))&&record(node)&&Object.entries(node).every(([id,p])=>ns.has(id)&&only(p,['loads'])&&only(p.loads,['x','y','z','mx','my','mz'])&&Object.values(p.loads).every(finite)),'Unsupported case patch '+c.id);
  const g=structuredClone(geometry);
  for(const s of g.segments)Object.assign(s.meta,per[s.id]??{});
  const chosen=caseSharedOwnerReviews[c.id]??sharedOwnerReviews;
  ok(Array.isArray(chosen)&&chosen.length===teeOwners.size&&new Set(chosen.map(r=>r.ownerId)).size===teeOwners.size&&chosen.every(r=>teeOwners.has(r.ownerId)),'Missing explicit achieved-case owner allocation '+c.id);
  for(const baseline of sharedOwnerReviews){
   const r=chosen.find(x=>x.ownerId===baseline.ownerId);
   ok(r?.sourceSegmentId===baseline.sourceSegmentId&&r?.totalFluidVolumeMm3===baseline.totalFluidVolumeMm3&&r?.arms?.length===baseline.arms.length&&baseline.arms.every(a=>r.arms.some(b=>a.memberId===b.memberId&&a.portRole===b.portRole&&a.fluidVolumeMm3===b.fluidVolumeMm3&&a.insulationOdMm===b.insulationOdMm)),'Case review changes immutable physical allocation '+c.id);
  }
  const x=compileExplicitRigidMassSnapshot(g,{fluidDensityOverrideKgM3:settings.fluidDensityOverrideKgM3},chosen);
  ok(x.basis.length===bodyIds.length&&x.basis.every(r=>nn(r.fluidKg)&&nn(r.insulationKg)&&r.inputIssues.length===0),'Incomplete achieved rigid mass '+c.id);
  // All exact per-member case properties are already materialized. Retain
  // case density (also used by flexible pipes) and signed load overrides.
  const {memberCaseOverrides,...remaining}=settings;
  return {id:c.id,category:c.category,geometry:x.geometry,basis:x.basis,settings:remaining};
 });
 const validRange={EXP:['SUS','OPE1'],EXP2:[cases.some(c=>c.id==='SUS2')?'SUS2':'SUS','OPE2'],EXP12:['OPE1','OPE2']};
 ok(Array.isArray(ranges)&&new Set(ranges.map(r=>r.id)).size===ranges.length&&ranges.every(r=>only(r,['id','category','from','to'])&&r.category==='DISPLACEMENT_RANGE'&&validRange[r.id]?.[0]===r.from&&validRange[r.id]?.[1]===r.to&&cases.some(c=>c.id===r.from)&&cases.some(c=>c.id===r.to)),'Invalid signed range endpoints');
 if(rootReview!==undefined){validateRigidRootReview(rootReview);const c=compiled.find(c=>c.id===rootReview.caseId),s=c?.geometry.segments.find(s=>s.id===rootReview.memberId);ok(s&&bodyIds.includes(s.id)&&!teeIds.has(s.id)&&s.meta.rigid===true,'Select an actual standalone rigid body and physical case');if(rootReview.profile){const z=rootReview.profile.solidStations.at(-1);ok(near(z.odMm,s.diameter)&&near(z.effectiveWallMm,s.thickness),'Reviewed far-end rotational profile must match exact source annulus');}}
 return {compiled,bodyIds};
}
export async function runNativeRigidNamedCaseWorker(request){
 const {compiled,bodyIds}=prepareNativeRigidNamedCases(request),out={};const vecdiff=(a,b)=>{ok(vec(a,b.length)&&b.every(finite),'Nonfinite signed result');return b.map((v,i)=>v-a[i]);};
 for(const c of compiled){
  const run=runPcdSolver('piping-load-cases',{geometry:c.geometry,cases:[{id:c.id,category:c.category,settings:c.settings}],ranges:[],baseSettings:{...request.baseSettings,caseResultSharing:false}}),v=run.results?.cases?.[c.id],f=v?.frame?.results,w=f?.equilibriumWrench;
  ok(f?.contactConverged===true&&['CALCULATED','PARTIAL'].includes(v.frame.status)&&f.massProperties?.complete===true&&finite(f.freeResidualMax)&&Math.abs(f.freeResidualMax)<1e-4&&vec(w?.forceResidualN,3)&&Math.hypot(...w.forceResidualN)<1e-4&&vec(w?.momentResidualNmm,3)&&Math.hypot(...w.momentResidualNmm)<.01,'Unclosed actual native case '+c.id);
  const length=s=>{const a=c.geometry.nodes.find(n=>n.id===s.startNodeId),b=c.geometry.nodes.find(n=>n.id===s.endNodeId);return Math.hypot(b.x-a.x,b.y-a.y,b.z-a.z);};
  const bodies=Object.fromEntries(bodyIds.map(id=>{const m=f.rigidResults?.[id],b=c.basis.find(r=>r.id===id),owner=c.geometry.segments.find(s=>s.id===id),dry=owner.type==='TEE'?owner.meta.massKg*length(owner)/c.geometry.segments.filter(s=>s.meta?.massOwnerId===owner.meta.massOwnerId).reduce((sum,s)=>sum+length(s),0):owner.meta.massKg;ok(m?.mass&&!m.mass.generatedRigidArm&&near(m.mass.steelKg,dry)&&near(m.mass.fluidKg,b.fluidKg)&&near(m.mass.insKg,b.insulationKg)&&vec(m.mass.centerMm,3)&&vec(m.forceAtRootN,3)&&vec(m.momentAtRootNmm,3),'Incomplete rigid body recovery '+id);return [id,{dryKg:m.mass.steelKg,fluidKg:m.mass.fluidKg,insulationKg:m.mass.insKg,totalKg:m.mass.totalKg,centerMm:m.mass.centerMm,forceAtRootN:m.forceAtRootN,momentAtRootNmm:m.momentAtRootNmm}];}));
  for(const ownerId of new Set(c.basis.filter(r=>r.sharedOwnerBasis).map(r=>r.owner))){const arms=c.basis.filter(r=>r.owner===ownerId),rows=f.massProperties.rows.filter(r=>r.memberIds?.length===arms.length&&arms.every(a=>r.memberIds.includes(a.id)));const sum=k=>arms.reduce((v,r)=>v+bodies[r.id][k],0);ok(rows.length===1&&['component:'+ownerId,'member:'+ownerId,ownerId].includes(rows[0].id)&&rows[0].count===1&&near(rows[0].knownDryKg,sum('dryKg'))&&near(rows[0].fluidKg,sum('fluidKg'))&&near(rows[0].insulationKg,sum('insulationKg'))&&near(rows[0].knownMassKg,sum('totalKg')),'Shared owner was not counted exactly once '+ownerId);}
  let rootWitness,rootScreen;
  if(request.rootReview?.caseId===c.id){
   const id=request.rootReview.memberId,m=f.rigidResults[id],s=c.geometry.segments.find(s=>s.id===id),a=c.geometry.nodes.find(n=>n.id===s.startNodeId),b=c.geometry.nodes.find(n=>n.id===s.endNodeId);
   ok(m?.basis==='RIGID_SUBTREE_RESULTANT_AT_START'&&!m.mass?.generatedRigidArm&&!m.kinematicOnly&&m.startNodeId===a.id&&m.endNodeId===b.id&&vec(m.startPointMm,3)&&vec(m.endPointMm,3)&&m.startPointMm.every((x,i)=>near(x,[a.x,a.y,a.z][i]))&&m.endPointMm.every((x,i)=>near(x,[b.x,b.y,b.z][i]))&&(f.caseMechanicalFactor??1)===1,'Unverified native signed root orientation or load factor');
   rootWitness={basis:m.basis,startNodeId:m.startNodeId,endNodeId:m.endNodeId,startPointMm:m.startPointMm,endPointMm:m.endPointMm,forceAtRootN:m.forceAtRootN,momentAtRootNmm:m.momentAtRootNmm,pressure:s.meta.pressure};
   if(request.rootReview.profile){
    ok(vec(m.mass.force,3)&&vec(m.mass.centerMm,3)&&nn(m.mass.totalKg),'Actual rigid mass and signed gravity force required');
    const g=request.baseSettings?.accelerationMmS2??[0,0,-9806.65];ok(m.mass.force.every((v,i)=>near(v,g[i]*m.mass.totalKg/1000)),'Case weight does not match achieved mass and acceleration');
    rootWitness.mass={centerMm:m.mass.centerMm,force:m.mass.force,totalKg:m.mass.totalKg};
   }
   rootScreen=recoverReviewedRigidRoot(request.rootReview,rootWitness);
  }
  const nodes=Object.fromEntries(c.geometry.nodes.map(n=>{const v=f.nodeResults[n.id];ok(vec(v?.reaction,6)&&vec(v?.displacement,6),'Missing node '+n.id);return [n.id,{reaction:v.reaction,displacement:v.displacement}];}));
  const members=Object.fromEntries(c.geometry.segments.filter(s=>!bodyIds.includes(s.id)).map(s=>{const e=f.elementResults[s.id];ok(vec(e?.localEndForces,12),'Missing member '+s.id);return [s.id,e.localEndForces];}));
  out[c.id]={frameStatus:v.frame.status,caseStatus:v.status,knownMassKg:f.totalMassKg,bodies,nodes,members,ownerMass:f.massProperties.rows.map(r=>({id:r.id,knownDryKg:r.knownDryKg,fluidKg:r.fluidKg,insulationKg:r.insulationKg,knownMassKg:r.knownMassKg})),equilibrium:w,...(rootScreen?{rootWitness,rootScreen}:{})};
 }
 const ranges=Object.fromEntries((request.ranges??[]).map(r=>{const a=out[r.from],b=out[r.to];return [r.id,{from:r.from,to:r.to,status:'SIGNED_ENDPOINT_DIFFERENCES_ONLY',codeRatio:null,members:Object.fromEntries(Object.keys(a.members).map(id=>[id,vecdiff(a.members[id],b.members[id])])),nodes:Object.fromEntries(Object.keys(a.nodes).map(id=>[id,{reaction:vecdiff(a.nodes[id].reaction,b.nodes[id].reaction),displacement:vecdiff(a.nodes[id].displacement,b.nodes[id].displacement)}])),bodies:Object.fromEntries(bodyIds.map(id=>[id,{forceAtRootN:vecdiff(a.bodies[id].forceAtRootN,b.bodies[id].forceAtRootN),momentAtRootNmm:vecdiff(a.bodies[id].momentAtRootNmm,b.bodies[id].momentAtRootNmm)}]))}];}));
 return {engine:PCD_UPSTREAM,inputSha256:await digest(request),status:'CALCULATED_CASE_SNAPSHOTS_SIGNED_RANGES_ONLY',engineeringQualified:false,cases:out,ranges};
}

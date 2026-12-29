// Scoped explicit rigid-body mass translation for the unchanged native PCD
// frame. No new core solver, generated rigid arm or ordinary Calc default.
// A standalone rigid body's precomputed insulation uses PCD's existing
// computedArmMass transport only; generatedRigidArm remains false.
import {PCD_UPSTREAM,runPcdSolver} from '../../core/pcd/pcdApi.js';
const present=v=>v!==null&&v!==undefined&&v!=='';
const finite=Number.isFinite;
const require=(x,m)=>{if(!x)throw Error(m);};
const select=(...pairs)=>pairs.find(([,v])=>present(v))??['UNKNOWN',null];
const nonnegative=(v,k)=>require(!present(v)||finite(v)&&v>=0,'Invalid '+k);
const xyz=n=>[n.x,n.y,n.z];
// Shared source TEE ownership is only allowed with a separate, exact
// non-overlapping arm allocation receipt. Dry owner quantity stays in the
// native engine's once-per-owner allocator; no copied total fluid or envelope.
function reviewedTeeOwners(geometry,nodes,reviews){
 require(Array.isArray(reviews),'Explicit shared-owner reviews must be an array');
 const owners=new Map();
 for(const s of geometry.segments){const owner=s.meta?.massOwnerId??s.id;if(!owners.has(owner))owners.set(owner,[]);owners.get(owner).push(s);}
 const accepted=new Map();
 for(const r of reviews){
  require(r&&Object.keys(r).every(k=>['ownerId','sourceSegmentId','basis','totalFluidVolumeMm3','arms'].includes(k))&&r.basis==='EXPLICIT_NONOVERLAPPING_ARM_VOLUMES_AND_INSULATION'&&typeof r.ownerId==='string'&&typeof r.sourceSegmentId==='string'&&!accepted.has(r.ownerId),'Invalid or duplicate shared physical owner review');
  const group=owners.get(r.ownerId);
  require(group?.length===3&&Array.isArray(r.arms)&&r.arms.length===3&&finite(r.totalFluidVolumeMm3)&&r.totalFluidVolumeMm3>=0,'Shared physical TEE requires exactly three separately reviewed arms and declared total fluid volume');
  const roles=new Map(),counts=new Map();
  for(const s of group){
   const m=s.meta??{};require(s.type==='TEE'&&m.rigid===true&&m.massOwnerId===r.ownerId&&m.sourceSegmentId===r.sourceSegmentId&&!m.sourceStartNodeId&&!m.sourceEndNodeId&&!m.massOwnerSpec&&!m.ownerEditConflict&&!m.branch&&!m.massCenter&&!present(m.massCenterFraction)&&!m.massCenterOffsetMm&&!m.inertiaKgMm2&&!present(m.physicalLengthMm)&&!m.generatedRigidArm&&!m.computedArmMass&&!m.sourceInterval,'Shared physical TEE requires original unsplit arms, no parent COG/length or child overrides');
   require(['EP1','EP2','BP'].includes(m.teePortRole)&&!roles.has(m.teePortRole),'Duplicate or absent TEE port role');roles.set(m.teePortRole,s);
   for(const id of [s.startNodeId,s.endNodeId])counts.set(id,(counts.get(id)??0)+1);
   const a=r.arms.find(a=>a?.memberId===s.id);
   require(a&&Object.keys(a).every(k=>['memberId','portRole','fluidVolumeMm3','insulationOdMm','insulationMm','insulationDensityKgM3'].includes(k))&&a.portRole===m.teePortRole&&finite(a.fluidVolumeMm3)&&a.fluidVolumeMm3>=0&&a.fluidVolumeMm3===m.fluidVolumeMm3&&!present(m.fluidMassKg)&&finite(a.insulationOdMm)&&a.insulationOdMm>0&&a.insulationOdMm===m.insulationOdMm&&finite(a.insulationMm)&&a.insulationMm>=0&&a.insulationMm===m.insulationMm&&finite(a.insulationDensityKgM3)&&a.insulationDensityKgM3>=0&&a.insulationDensityKgM3===m.insulationDensityKgM3,'Shared owner arm inputs must be explicit and exactly match the reviewed source port '+s.id);
  }
  require(new Set(r.arms.map(a=>a.memberId)).size===3&&Math.abs(r.arms.reduce((sum,a)=>sum+a.fluidVolumeMm3,0)-r.totalFluidVolumeMm3)<=1e-10*Math.max(1,r.totalFluidVolumeMm3),'Declared physical TEE fluid volume does not equal reviewed arm allocations');
  const center=[...counts].filter(([,n])=>n===3);
  require(counts.size===4&&center.length===1&&[...counts].every(([,n])=>n===1||n===3),'Shared TEE arms must meet at one exact center with three distinct ends');
  const c=nodes.get(center[0][0]);require(c,'Missing TEE center');
  const dir=role=>{const s=roles.get(role),n=nodes.get(s.startNodeId===c.id?s.endNodeId:s.startNodeId);require(n,'Missing TEE port');const d=xyz(n).map((x,i)=>x-xyz(c)[i]),L=Math.hypot(...d);require(L>0,'Zero TEE port length');return d.map(x=>x/L);};
  const u=dir('EP1'),v=dir('EP2'),w=dir('BP'),dot=(a,b)=>a.reduce((q,x,i)=>q+x*b[i],0);
  require(Math.abs(dot(u,v)+1)<1e-9&&Math.abs(dot(u,w))<1e-9,'Reviewed shared TEE must have opposed run ports and perpendicular branch');
  const metas=group.map(s=>s.meta),dryExplicit=metas.every(m=>m.massScope==='OWNER'&&finite(m.massKg)&&m.massKg>=0&&m.massKg===metas[0].massKg&&!present(m.massKgPerM)),dryCatalogue=metas.every(m=>typeof m.catalogRowId==='string'&&m.catalogRowId===metas[0].catalogRowId&&m.catalogWeightKey===metas[0].catalogWeightKey&&!present(m.massKg)&&!present(m.massKgPerM)&&m.massScope!=='CHILD');
  require(dryExplicit||dryCatalogue,'Shared TEE requires one consistent explicit dry owner total or one exact catalogue owner row');
  accepted.set(r.ownerId,r);
 }
 return accepted;
}
export function compileExplicitRigidMassSnapshot(geometry,settings={},sharedOwnerReviews=[]){
 const g=structuredClone(geometry),nodes=new Map(g.nodes.map(n=>[n.id,n])),owners=new Map(),basis=[];
 for(const s of g.segments){const owner=s.meta?.massOwnerId??s.id;owners.set(owner,(owners.get(owner)??0)+1);}
 require(new Set(g.segments.map(s=>s.id)).size===g.segments.length,'Duplicate source member IDs');
 require(nodes.size===g.nodes.length&&g.nodes.every(n=>xyz(n).every(finite)),'Invalid source nodes');
 const reviewed=reviewedTeeOwners(g,nodes,sharedOwnerReviews);
 for(const s of g.segments){
  const m=s.meta={...(s.meta??{})};
  if(s.type!=='RIGID'&&m.rigid!==true)continue;
  require(!m.generatedRigidArm&&!m.computedArmMass&&!m.arc&&!m.massOwnerSpec&&!m.sourceInterval&&!m.rigidEndOffsetsMm&&!m.auxiliaryRefs&&!m.auxiliarySource,'Only unsplit explicit physical rigid members without auxiliary or meshed mass inputs');
  const owner=m.massOwnerId??s.id;require(owners.get(owner)===1||reviewed.has(owner),'Shared physical rigid owner requires separate allocation review');
  const a=nodes.get(s.startNodeId),b=nodes.get(s.endNodeId);require(a&&b,'Missing rigid member endpoint');
  const L=Math.hypot(...xyz(b).map((v,i)=>v-xyz(a)[i]));require(L>0,'Zero rigid member length');
  const [fluidSource,rho]=select(['CASE',settings.fluidDensityOverrideKgM3],['MEMBER',m.fluidDensityKgM3],['PROJECT',settings.fluidDensityKgM3]);
  const [,t]=select(['MEMBER',m.insulationMm],['PROJECT',settings.insulationMm]),[,ri]=select(['MEMBER',m.insulationDensityKgM3],['PROJECT',settings.insulationDensityKgM3]),D=m.insulationOdMm,V=m.fluidVolumeMm3,explicit=m.fluidMassKg;
  for(const [v,k] of [[rho,'fluid density'],[V,'fluid volume'],[explicit,'fluid mass'],[t,'insulation thickness'],[ri,'insulation density']])nonnegative(v,k);
  require(!present(D)||finite(D)&&D>0,'Invalid explicit rigid insulation OD');
  let fluid=null,fluidBasis='UNAVAILABLE';
  if(fluidSource==='CASE'&&rho===0){fluid=0;fluidBasis='CASE_EMPTY';}
  else if(present(V)&&rho!==null){fluid=V*rho*1e-9;fluidBasis='VOLUME_TIMES_'+fluidSource;}
  else if(fluidSource==='CASE')fluidBasis='CASE_VOLUME_UNAVAILABLE';
  else if(present(explicit)){fluid=explicit;fluidBasis='EXPLICIT_MASS';}
  else if(rho===0||V===0){fluid=0;fluidBasis='KNOWN_ZERO';}
  const insulation=t===0?0:present(D)&&t!==null&&ri!==null?Math.PI*t*(D+t)*L*ri*1e-9:null;
  require((fluid===null||finite(fluid))&&(insulation===null||finite(insulation)),'Nonfinite computed rigid mass');
  const issues=[];
  if(rho===null&&V!==0&&!(present(explicit)&&!present(V)))issues.push('FLUID_DENSITY_UNKNOWN');
  if(fluid===null)issues.push('FLUID_VOLUME_UNKNOWN');
  if(t===null)issues.push('INSULATION_THICKNESS_UNKNOWN');
  if(t>0&&ri===null)issues.push('INSULATION_DENSITY_UNKNOWN');
  if(t>0&&!present(D))issues.push('INSULATION_OD_UNKNOWN');
  // Native rigidWeight already consumes an explicit fluid mass and an
  // existing precomputed insulation/input-issue record; neither changes the
  // rigid-body kinematics, dry catalogue owner or native solver defaults.
  delete m.fluidVolumeMm3;delete m.fluidMassKg;
  if(fluid!==null)m.fluidMassKg=fluid;
  m.computedArmMass={insKg:insulation??0,inputIssues:issues};
  basis.push({id:s.id,owner,...(reviewed.has(owner)?{sharedOwnerBasis:reviewed.get(owner).basis,portRole:m.teePortRole}:{}),fluidKg:fluid,fluidBasis,insulationKg:insulation,insulationOdMm:D??null,fluidVolumeMm3:V??null,fluidDensityKgM3:rho,inputIssues:issues});
 }
 require(basis.length>0,'No explicit rigid physical body');
 return {geometry:g,basis};
}
const sorted=x=>Array.isArray(x)?x.map(sorted):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,sorted(x[k])])):x;
const digest=async x=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(sorted(x))))),v=>v.toString(16).padStart(2,'0')).join('');
// Independent static controls only: no dynamic inertia, friction history,
// member overrides, auxiliary data or source custody release by this task.
export async function runNativeRigidMassWorker(request){
 const {geometry,settings={},sharedOwnerReviews=[]}=request;
 require(Object.keys(request).every(k=>['geometry','settings','sharedOwnerReviews'].includes(k))&&Object.keys(geometry).every(k=>['unit','nodes','segments'].includes(k))&&geometry.unit==='mm'&&geometry.nodes.length<=100&&geometry.segments.length<=100,'Bounded explicit static snapshot required');
 require(Object.keys(settings).every(k=>['accelerationMmS2','fluidDensityOverrideKgM3','fluidDensityKgM3','insulationMm','insulationDensityKgM3','thermalEnabled','pressure','componentRows','modulusMPa','elasticResidualTolerance'].includes(k))&&settings.thermalEnabled===false,'Only explicit independent static case (no contact history, dynamics or member overrides)');
 require(geometry.nodes.every(n=>Object.keys(n).every(k=>['id','x','y','z','restraint','meta'].includes(k))&&Object.keys(n.meta??{}).length===0&&['ANCHOR','FREE'].includes(n.restraint)),'Only explicit anchor/free nodes; no additional contact, spring, or nodal mass/load controls');
 const compiled=compileExplicitRigidMassSnapshot(geometry,settings,sharedOwnerReviews);
 const frame=runPcdSolver('spatial-frame-3d',{geometry:compiled.geometry,settings});
 const result=frame.results;
 require(result?.massProperties&&result.contactConverged===true,'Native rigid control did not return a converged mass ledger');
 const missing=compiled.basis.some(r=>r.fluidKg===null||r.insulationKg===null||r.inputIssues.length>0);
 return {engine:PCD_UPSTREAM,inputSha256:await digest(request),adapter:sharedOwnerReviews.length?'SA_EXPLICIT_RIGID_SHARED_OWNER_MASS/v1':'SA_EXPLICIT_RIGID_BODY_MASS/v1',status:missing||frame.status!=='CALCULATED'?'PARTIAL_KNOWN_LOADS':'CALCULATED',engineeringQualified:false,basis:compiled.basis,frame};
}

// Only a fully declared geometry/volume snapshot can travel through multiple
// density cases. Keep the original volume in the native input so the case
// compiler recomputes fluid mass, not a precomputed old-density mass. Static
// insulation is the only precomputed contribution. Contact/history authority
// remains the caller's independent source-custody gate.
export function compileReviewedRigidCaseSeries(geometry,sharedOwnerReviews){
 const compiled=compileExplicitRigidMassSnapshot(geometry,{},sharedOwnerReviews);
 for(const row of compiled.basis){
  require(finite(row.fluidVolumeMm3)&&row.fluidVolumeMm3>=0&&finite(row.fluidDensityKgM3)&&row.fluidDensityKgM3>=0&&row.insulationKg!==null&&!row.inputIssues.length,'Rigid case series requires explicit fluid volume/density and insulation inputs '+row.id);
  const m=compiled.geometry.segments.find(s=>s.id===row.id).meta;
  delete m.fluidMassKg;m.fluidVolumeMm3=row.fluidVolumeMm3;
 }
 return compiled;
}

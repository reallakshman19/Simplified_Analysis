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
export function compileExplicitRigidMassSnapshot(geometry,settings={}){
 const g=structuredClone(geometry),nodes=new Map(g.nodes.map(n=>[n.id,n])),owners=new Map(),basis=[];
 for(const s of g.segments){const owner=s.meta?.massOwnerId??s.id;owners.set(owner,(owners.get(owner)??0)+1);}
 require(new Set(g.segments.map(s=>s.id)).size===g.segments.length,'Duplicate source member IDs');
 require(nodes.size===g.nodes.length&&g.nodes.every(n=>xyz(n).every(finite)),'Invalid source nodes');
 for(const s of g.segments){
  const m=s.meta={...(s.meta??{})};
  if(s.type!=='RIGID'&&m.rigid!==true)continue;
  require(!m.generatedRigidArm&&!m.computedArmMass&&!m.arc&&!m.massOwnerSpec&&!m.sourceInterval&&!m.rigidEndOffsetsMm&&!m.auxiliaryRefs&&!m.auxiliarySource,'Only unsplit explicit physical rigid members without auxiliary or meshed mass inputs');
  const owner=m.massOwnerId??s.id;require(owners.get(owner)===1,'Shared physical rigid owner requires separate allocation review');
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
  basis.push({id:s.id,owner,fluidKg:fluid,fluidBasis,insulationKg:insulation,insulationOdMm:D??null,fluidVolumeMm3:V??null,fluidDensityKgM3:rho,inputIssues:issues});
 }
 require(basis.length>0,'No explicit rigid physical body');
 return {geometry:g,basis};
}
const sorted=x=>Array.isArray(x)?x.map(sorted):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,sorted(x[k])])):x;
const digest=async x=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(sorted(x))))),v=>v.toString(16).padStart(2,'0')).join('');
// Independent static controls only: no dynamic inertia, friction history,
// member overrides, auxiliary data or source custody release by this task.
export async function runNativeRigidMassWorker(request){
 const {geometry,settings={}}=request;
 require(Object.keys(request).every(k=>['geometry','settings'].includes(k))&&Object.keys(geometry).every(k=>['unit','nodes','segments'].includes(k))&&geometry.unit==='mm'&&geometry.nodes.length<=100&&geometry.segments.length<=100,'Bounded explicit static snapshot required');
 require(Object.keys(settings).every(k=>['accelerationMmS2','fluidDensityOverrideKgM3','fluidDensityKgM3','insulationMm','insulationDensityKgM3','thermalEnabled','pressure','componentRows','modulusMPa','elasticResidualTolerance'].includes(k))&&settings.thermalEnabled===false,'Only explicit independent static case (no contact history, dynamics or member overrides)');
 require(geometry.nodes.every(n=>Object.keys(n).every(k=>['id','x','y','z','restraint','meta'].includes(k))&&Object.keys(n.meta??{}).length===0&&['ANCHOR','FREE'].includes(n.restraint)),'Only explicit anchor/free nodes; no additional contact, spring, or nodal mass/load controls');
 const compiled=compileExplicitRigidMassSnapshot(geometry,settings);
 const frame=runPcdSolver('spatial-frame-3d',{geometry:compiled.geometry,settings});
 const result=frame.results;
 require(result?.massProperties&&result.contactConverged===true,'Native rigid control did not return a converged mass ledger');
 const missing=compiled.basis.some(r=>r.fluidKg===null||r.insulationKg===null||r.inputIssues.length>0);
 return {engine:PCD_UPSTREAM,inputSha256:await digest(request),adapter:'SA_EXPLICIT_RIGID_BODY_MASS/v1',status:missing||frame.status!=='CALCULATED'?'PARTIAL_KNOWN_LOADS':'CALCULATED',engineeringQualified:false,basis:compiled.basis,frame};
}

/** SM06 physical-state coverage only. No native output or code approval. */
import {PTS_ISO_UPSTREAM,validatePtsIsoDiagnosticRequest} from './ptsIso3dApi.js';
export const PTS_CASE_SCHEMA='sa-pts-iso-case-coverage/v1';
const finite=Number.isFinite,plain=x=>x!==null&&typeof x==='object'&&[Object.prototype,null].includes(Object.getPrototypeOf(x));
const keys=(x,k)=>plain(x)&&Object.keys(x).every(v=>k.includes(v));
const req=(ok,message)=>{if(!ok)throw Error(message);};
const vec=(x,n)=>Array.isArray(x)&&x.length===n&&x.every(finite);
const id=x=>typeof x==='string'&&/^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(x)&&!Object.hasOwn(Object.prototype,x);
const category={SUS:'SUSTAINED',OPE1:'OPERATING',OPE2:'OPERATING',HYD:'HYDROTEST'};
function inspect(x,seen=new Set()){
 if(x===null||typeof x==='string'||typeof x==='boolean'||finite(x))return;
 req(Array.isArray(x)||plain(x),'Finite plain input data required.');
 req(!seen.has(x),'Cyclic input prohibited.');seen.add(x);
 for(const k of Reflect.ownKeys(x)){if(Array.isArray(x)&&k==='length')continue;const d=Object.getOwnPropertyDescriptor(x,k);req(typeof k==='string'&&!['__proto__','constructor','prototype','forceRun'].includes(k)&&d.enumerable&&Object.hasOwn(d,'value'),'Unsafe input field.');if(Array.isArray(x))req(/^(0|[1-9][0-9]*)$/.test(k)&&Number(k)<x.length,'Unexpected array property.');inspect(d.value,seen);}
 if(Array.isArray(x))req(Object.keys(x).length===x.length,'Sparse array prohibited.');seen.delete(x);
}
const ordered=x=>Array.isArray(x)?x.map(ordered):plain(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,ordered(x[k])])):x;
async function sha(x){const h=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(ordered(x))));return Array.from(new Uint8Array(h),v=>v.toString(16).padStart(2,'0')).join('');}
let engine;
const getEngine=()=>engine??=import('../../vendors/pts-iso3d/src/iso3d/solvers/isoSolverRegistry.js').then(m=>m.createIso3dEngine());
function prepare(r){
 inspect(r);
 req(keys(r,['schema','scope','geometry','elastic','states','ranges'])&&r.schema===PTS_CASE_SCHEMA,'Explicit load-case diagnostic schema required.');
 req(keys(r.scope,['kind','id'])&&['REFERENCE_FIXTURE','INDEPENDENT_DIAGNOSTIC'].includes(r.scope.kind)&&id(r.scope.id),'Source-bound models require separately qualified host authority.');
 const g=r.geometry;
 req(keys(g,['unit','nodes','segments','valid','errors','diagnostics'])&&Array.isArray(g.nodes)&&g.nodes.length<=65&&Array.isArray(g.segments)&&g.segments.length<=64,'Bounded 65 node / 64 member canonical geometry required.');
 req(g.segments.every(s=>s.type==='PIPE'&&keys(s.meta,['densityKgM3','insulationMm','insulationDensityKgM3','fluidDensityKgM3'])&&s.meta.fluidDensityKgM3===0),'Only explicit straight pipe with zero base fluid (each case owns its fluid) and no component effects supported.');
 req(keys(r.elastic,['modulusMPa','poisson'])&&finite(r.elastic.modulusMPa)&&r.elastic.modulusMPa>0&&finite(r.elastic.poisson)&&r.elastic.poisson> -1&&r.elastic.poisson<.5,'Explicit common elastic modulus and Poisson ratio required.');
 req(Array.isArray(r.states)&&r.states.length>=5&&r.states.length<=12,'SUS, OPE1, OPE2, HYD and at least one OCC state required.');
 const states=new Map(),cases=[],memberIds=new Set(g.segments.map(m=>m.id)),nodeIds=new Set(g.nodes.map(n=>n.id));
 for(const s of r.states){
  req(keys(s,['id','category','source','accelerationMmS2','thermalStrain','fluidDensityKgM3','pressure','stateBasis','memberOverrides','nodeOverrides'])&&id(s.id)&&!states.has(s.id),'Distinct explicit state identity required.');
  const cat=Object.hasOwn(category,s.id)?category[s.id]:/^OCC[0-9]*$/.test(s.id)?'OCCASIONAL':null;
  req(cat&&s.category===cat&&s.stateBasis==='TOTAL_INDEPENDENT_EQUILIBRIUM'&&typeof s.source==='string'&&s.source.trim(),'Explicit category, source, and independent total state basis required: '+s.id);
  req(vec(s.accelerationMmS2,3)&&finite(s.thermalStrain)&&finite(s.fluidDensityKgM3)&&s.fluidDensityKgM3>=0,'Explicit acceleration, uniform thermal strain and fluid density in every state: '+s.id);
  req(keys(s.pressure,['internalMPa','externalMPa','axialBasis'])&&finite(s.pressure.internalMPa)&&s.pressure.internalMPa>=0&&s.pressure.externalMPa===0&&(s.pressure.axialBasis==='CLOSED_END_EXTENSION'||s.pressure.internalMPa===0&&s.pressure.axialBasis==='MEMBRANE_ONLY'),'Explicit closed-end extension ownership for nonzero internal pressure, zero external pressure required: '+s.id);
  req(!['SUSTAINED','OCCASIONAL'].includes(s.category)||s.thermalStrain===0,'Pinned sustained/occasional case policy excludes thermal load; explicit zero thermal strain required.');
  req(s.id!=='HYD'||s.fluidDensityKgM3>0&&s.pressure.internalMPa>0,'HYD requires explicit positive test fluid density and test pressure.');
  const members=s.memberOverrides??{},nodes=s.nodeOverrides??{},allowed=['thermalStrain','modulusMPa','fluidDensityKgM3'];
  req(plain(members)&&Object.entries(members).every(([k,o])=>memberIds.has(k)&&keys(o,allowed)&&Object.keys(o).length&&Object.entries(o).every(([f,v])=>finite(v)&&(f==='modulusMPa'?v>0:f==='fluidDensityKgM3'?v>=0:true))),'Invalid or unknown per-member strain, elastic modulus or fluid density: '+s.id);
  req(!['SUSTAINED','OCCASIONAL'].includes(s.category)||Object.values(members).every(o=>o.thermalStrain==null||o.thermalStrain===0),'Sustained/occasional member thermal override must be explicit zero.');
  const distributedFluid=Object.values(members).some(o=>o.fluidDensityKgM3!=null);
  req(s.id!=='HYD'||!distributedFluid,'Hydrotest uses a complete uniform test fluid inventory in this bounded method.');
  req(plain(nodes)&&Object.entries(nodes).every(([k,o])=>nodeIds.has(k)&&keys(o,['loads'])&&keys(o.loads,['x','y','z','rx','ry','rz'])&&Object.keys(o.loads).length===6&&Object.values(o.loads).every(finite)),'Unknown node or missing explicit signed six-component load; restraint/spring/movement overrides are not qualified.');
  const settings={...r.elastic,accelerationMmS2:s.accelerationMmS2,thermalEnabled:true,thermalStrain:s.thermalStrain,pressure:s.pressure,linearSolver:'auto',...(Object.keys(nodes).length?{nodeOverrides:nodes}:{})};
  const effective=g.segments.map(m=>({...m,meta:{...m.meta,fluidDensityKgM3:s.fluidDensityKgM3,...members[m.id]}}));
  const check=validatePtsIsoDiagnosticRequest({schema:'sa-pts-iso-input/v1',methodId:'spatial-frame-3d',scope:r.scope,input:{geometry:{...g,segments:effective},settings}});
  req(check.ok,check.diagnostics[0]?.message??'Case validation failed.');
  const override=Object.fromEntries(g.segments.filter(m=>members[m.id]||distributedFluid).map(m=>[m.id,{...(distributedFluid?{fluidDensityKgM3:s.fluidDensityKgM3}:{}),...members[m.id]}]));
  states.set(s.id,s);cases.push({id:s.id,category:s.category,settingsBasis:'RESOLVED',settings:{...settings,...(distributedFluid?{}:{fluidDensityOverrideKgM3:s.fluidDensityKgM3}),...(Object.keys(override).length?{memberCaseOverrides:override}:{})}});
 }
 req(Object.keys(category).every(k=>states.has(k))&&r.states.some(s=>s.category==='OCCASIONAL'),'Every required named state must be supplied; no aliases.');
 const adj=new Map(g.nodes.map(n=>[n.id,[]]));for(const s of g.segments){adj.get(s.startNodeId).push(s.endNodeId);adj.get(s.endNodeId).push(s.startNodeId);}
 const start=g.nodes.find(n=>n.restraint==='ANCHOR');req(start&&g.nodes.some(n=>n.restraint==='FREE'),'Explicit anchor/free support basis required.');
 const visited=new Set([start.id]),q=[start.id];for(const n of q)for(const j of adj.get(n))if(!visited.has(j)){visited.add(j);q.push(j);}
 req(visited.size===g.nodes.length&&g.segments.length===g.nodes.length-1,'Disconnected/cyclic geometry requires separate qualification.');
 req(Array.isArray(r.ranges)&&r.ranges.length>=1&&r.ranges.length<=24,'Explicit signed range endpoint definitions required.');
 const ranges=new Set();for(const v of r.ranges){req(keys(v,['id','from','to'])&&id(v.id)&&!ranges.has(v.id)&&states.has(v.from)&&states.has(v.to)&&v.from!==v.to,'Unique range ID and two distinct known endpoint states required.');ranges.add(v.id);}
 return {geometry:g,cases,ranges:r.ranges.map(v=>({...v,displacementOnly:false})),baseSettings:{componentRows:[]}};
}
export function validatePtsIsoLoadCaseDiagnostic(r){try{prepare(r);return {ok:true};}catch(e){return {ok:false,message:e.message};}}
const diff=(b,a)=>b.map((v,i)=>v-a[i]);
const mass=(g,state)=>g.segments.reduce((sum,s)=>{
 const a=g.nodes.find(n=>n.id===s.startNodeId),b=g.nodes.find(n=>n.id===s.endNodeId),L=Math.hypot(b.x-a.x,b.y-a.y,b.z-a.z),D=s.diameter,d=D-2*s.thickness,ins=s.meta.insulationMm,area=Math.PI/4;
 return sum+L*area*((D*D-d*d)*s.meta.densityKgM3+d*d*(state.memberOverrides?.[s.id]?.fluidDensityKgM3??state.fluidDensityKgM3)+((D+2*ins)**2-D*D)*(s.meta.insulationDensityKgM3??0))*1e-9;
},0);
function receipt(r,raw){
 const rows=Object.create(null),ranges=Object.create(null),coverage=[];
 for(const s of r.states){
  const c=raw.results?.cases?.[s.id],f=c?.frame?.results;
  req(c?.frame?.status==='CALCULATED'&&f&&!f.missingThermalMembers?.length&&!f.incompletePressureElements?.length,'State '+s.id+' equilibrium incomplete; no affirmative case coverage.');
  const physicalMass=mass(r.geometry,s);
  req(finite(f.totalMassKg)&&Math.abs(f.totalMassKg-physicalMass)<=1e-7*Math.max(physicalMass,1),'State '+s.id+' physical mass mismatch.');
  req(vec(f.globalEquilibrium,6)&&finite(f.freeResidualMax)&&f.freeResidualMax<=1e-6*Math.max(c.frame.loadScale,1)&&f.globalEquilibrium.every(v=>Math.abs(v)<=1e-6*Math.max(c.frame.loadScale,1)*Math.max(1,...r.geometry.nodes.map(n=>Math.hypot(n.x,n.y,n.z)))),'State '+s.id+' equilibrium residual too large.');
  const nodes=Object.fromEntries(r.geometry.nodes.map(n=>{const x=f.nodeResults?.[n.id];req(vec(x?.reaction,6)&&vec(x?.displacement,6),'Missing signed node output '+n.id);return [n.id,{reaction:x.reaction,displacement:x.displacement}];}));
  const members=Object.fromEntries(r.geometry.segments.map(m=>{const x=f.elementResults?.[m.id];req(vec(x?.localEndForces,12)&&x.pressure?.internalMPa===s.pressure.internalMPa&&x.pressure?.externalMPa===0&&x.pressure?.axialBasis===s.pressure.axialBasis,'Missing or conflicting member/pressure state '+m.id);const o=s.memberOverrides?.[m.id]??{},expectedE=o.modulusMPa??r.elastic.modulusMPa,expectedStrain=o.thermalStrain??s.thermalStrain,density=o.fluidDensityKgM3??s.fluidDensityKgM3;
   const a=r.geometry.nodes.find(n=>n.id===m.startNodeId),b=r.geometry.nodes.find(n=>n.id===m.endNodeId),L=Math.hypot(b.x-a.x,b.y-a.y,b.z-a.z),expectedFluid=Math.PI/4*(m.diameter-2*m.thickness)**2*L*density*1e-9;
   req(finite(x.E_MPa)&&Math.abs(x.E_MPa-expectedE)<=1e-9*Math.max(1,expectedE)&&finite(x.thermalStrain)&&Math.abs(x.thermalStrain-expectedStrain)<=1e-10&&finite(x.mass?.fluidKg)&&Math.abs(x.mass.fluidKg-expectedFluid)<=1e-7*Math.max(1,expectedFluid),'Member '+m.id+' case strain/stiffness/fluid receipt disagreement.');
   const screen=c.stateScreens?.rows?.[m.id];coverage.push({stateId:s.id,memberId:m.id,mechanicalEquilibrium:'CALCULATED',pressureRecovery:finite(screen?.nominalPressureCombinedVMMPa)?'NOMINAL_ONLY':'NOT_ASSESSED',componentCodeCheck:'WITHHELD_STRAIGHT_PIPE_ONLY_NO_CODE_AUTHORITY',allowable:null,ratio:null});return [m.id,{localEndForces:x.localEndForces,pressure:x.pressure,caseProperties:{modulusMPa:x.E_MPa,thermalStrain:x.thermalStrain,fluidMassKg:x.mass.fluidKg},nominalPressureCombinedVMMPa:screen?.nominalPressureCombinedVMMPa??null}];}));
  rows[s.id]={stateId:s.id,category:s.category,source:s.source,input:s,physicalMassKg:physicalMass,engineMassKg:f.totalMassKg,globalEquilibrium:f.globalEquilibrium,freeResidualMax:f.freeResidualMax,nodes,members,codeCompliance:'NOT_ASSESSED'};
 }
 for(const v of r.ranges){
  const a=rows[v.from],b=rows[v.to],native=raw.results?.ranges?.[v.id];
  req(native&&native.status!=='UNDEFINED','Vendor range endpoint ownership incomplete: '+v.id);
  const p=a.input,z=b.input,mechanical=v=>({pressure:v.pressure,fluidDensityKgM3:v.fluidDensityKgM3,accelerationMmS2:v.accelerationMmS2,nodeOverrides:v.nodeOverrides??{},members:r.geometry.segments.map(m=>({id:m.id,fluidDensityKgM3:v.memberOverrides?.[m.id]?.fluidDensityKgM3??v.fluidDensityKgM3,modulusMPa:v.memberOverrides?.[m.id]?.modulusMPa??r.elastic.modulusMPa}))}),thermalOnly=JSON.stringify(ordered(mechanical(p)))===JSON.stringify(ordered(mechanical(z)));
  ranges[v.id]={...v,basis:thermalOnly?'THERMAL_ONLY_SIGNED_LINEAR_DIFFERENCE':'MULTI_EFFECT_SIGNED_STATE_DIFFERENCE_NOT_EXPANSION_RANGE',nodes:Object.fromEntries(Object.keys(a.nodes).map(id=>[id,{reaction:diff(b.nodes[id].reaction,a.nodes[id].reaction),displacement:diff(b.nodes[id].displacement,a.nodes[id].displacement)}])),members:Object.fromEntries(Object.keys(a.members).map(id=>[id,{localEndForces:diff(b.members[id].localEndForces,a.members[id].localEndForces)}])),allowable:null,ratio:null,codeCompliance:'NOT_ASSESSED'};
 }
 return {states:rows,ranges,coverage,componentAuthority:'WITHHELD_NO_COMPONENT_OR_CODE_ACCEPTANCE',nativeAssessmentStatus:raw.status,codeCompliance:'NOT_ASSESSED'};
}
export async function runPtsIsoLoadCaseDiagnostic(request,{signal,isCurrent=()=>true}={}){
 let hash=null;const out=(status,message=null,diagnostic=null)=>({schema:'sa-pts-iso-case-coverage-receipt/v1',status,authority:'DIAGNOSTIC_ONLY_NO_ENGINEERING_RELEASE',engineeringQualified:false,inputSha256:hash,engine:PTS_ISO_UPSTREAM,message,diagnostic});
 try{
  inspect(request);const frozen=structuredClone(request);const p=prepare(frozen);
  if(signal?.aborted)return out('CANCELLED');hash=await sha(frozen);
  if(signal?.aborted)return out('CANCELLED');if(!isCurrent(hash))return out('STALE');
  const e=await getEngine();if(signal?.aborted)return out('CANCELLED');
  const raw=e.runSolver('piping-load-cases',p);
  if(signal?.aborted)return out('CANCELLED');if(!isCurrent(hash))return out('STALE');
  return out('CALCULATED',null,receipt(frozen,raw));
 }catch(e){return out('NOT_QUALIFIED',e.message);}
}

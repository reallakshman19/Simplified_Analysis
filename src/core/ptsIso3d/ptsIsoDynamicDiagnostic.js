/** SM06 independent diagnostic. No native/default model or source-bound host route. */
import { PTS_ISO_UPSTREAM, validatePtsIsoDiagnosticRequest } from './ptsIso3dApi.js';
export const DYNAMIC_SCHEMA='sa-pts-iso-dynamic/v1';
const finite=Number.isFinite;
const plain=x=>x!==null&&typeof x==='object'&&[Object.prototype,null].includes(Object.getPrototypeOf(x));
const keys=(x,allowed)=>plain(x)&&Object.keys(x).every(k=>allowed.includes(k));
const req=(ok,message)=>{if(!ok)throw Error(message);};
const axisIndex={X:0,Y:1,Z:2};
function inspect(x,seen=new Set()){
 if(x===null||typeof x==='string'||typeof x==='boolean'||finite(x))return;
 req(Array.isArray(x)||plain(x),'Expected finite plain data.');
 req(!seen.has(x),'Cyclic input prohibited.');seen.add(x);
 for(const k of Reflect.ownKeys(x)){
  if(Array.isArray(x)&&k==='length')continue;
  const d=Object.getOwnPropertyDescriptor(x,k);
  req(typeof k==='string'&&!['__proto__','prototype','constructor','forceRun'].includes(k)&&d.enumerable&&Object.hasOwn(d,'value'),'Unsafe input field.');
  if(Array.isArray(x))req(/^(0|[1-9][0-9]*)$/.test(k)&&Number(k)<x.length,'Unexpected array property.');
  inspect(d.value,seen);
 }
 if(Array.isArray(x))req(Object.keys(x).length===x.length,'Sparse array prohibited.');
 seen.delete(x);
}
const canonical=x=>Array.isArray(x)?x.map(canonical):plain(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
async function digest(x){
 const h=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(canonical(x))));
 return Array.from(new Uint8Array(h),v=>v.toString(16).padStart(2,'0')).join('');
}
let engine;
const getEngine=()=>engine??=import('../../vendors/pts-iso3d/src/iso3d/solvers/isoSolverRegistry.js').then(m=>m.createIso3dEngine());

function prepare(r){
 inspect(r);
 req(keys(r,['schema','scope','methodId','geometry','settings','modal','mass','spectrum'])&&r.schema===DYNAMIC_SCHEMA,'Invalid dynamic input schema.');
 req(['modal-frame-3d','response-spectrum-3d'].includes(r.methodId),'Explicit modal or directional spectrum method required.');
 req(keys(r.scope,['kind','id'])&&['REFERENCE_FIXTURE','INDEPENDENT_DIAGNOSTIC'].includes(r.scope.kind),'Source-bound Calc scopes require host authority review; they are not enabled here.');
 req(keys(r.geometry,['unit','nodes','segments','valid','errors','diagnostics'])&&Array.isArray(r.geometry.nodes)&&r.geometry.nodes.length<=65&&r.geometry.segments?.length<=64,'Bounded canonical geometry only (65 nodes, 64 straight members).');
 req(r.geometry.segments.every(s=>['PIPE','TUBE'].includes(s.type)),'Only straight elastic members; component dynamics excluded.');
 req(keys(r.settings,['accelerationMmS2','thermalEnabled','pressureMPa','pressure','pressureAxialBasis','modulusMPa','shearModulusMPa','poisson','componentRows','linearSolver'])&&r.settings.accelerationMmS2?.length===3&&r.settings.accelerationMmS2.every(x=>x===0)&&r.settings.thermalEnabled===false&&((r.settings.pressure?.internalMPa===0&&r.settings.pressure?.externalMPa===0)||(r.settings.pressure==null&&r.settings.pressureMPa===0)),'Explicit unstressed, zero acceleration, zero pressure, thermal-disabled basis; no contact or preload.');
 const checked=validatePtsIsoDiagnosticRequest({schema:'sa-pts-iso-input/v1',methodId:'spatial-frame-3d',scope:r.scope,input:{geometry:r.geometry,settings:r.settings}});
 req(checked.ok,checked.diagnostics[0]?.message);
 const nodes=r.geometry.nodes, ids=new Set(nodes.map(n=>n.id));
 const neighbors=new Map(nodes.map(n=>[n.id,[]]));
 for(const s of r.geometry.segments){neighbors.get(s.startNodeId).push(s.endNodeId);neighbors.get(s.endNodeId).push(s.startNodeId);}
 const anchors=nodes.filter(n=>n.restraint==='ANCHOR'),free=nodes.filter(n=>n.restraint==='FREE').length;
 req(anchors.length&&free,'At least one anchor and one free node required.');
 const seen=new Set([anchors[0].id]),queue=[anchors[0].id];for(const k of queue)for(const n of neighbors.get(k))if(!seen.has(n)){seen.add(n);queue.push(n);}
 req(seen.size===nodes.length&&r.geometry.segments.length===nodes.length-1,'Disconnected or cyclic geometry not enabled.');
 req(keys(r.mass,['basis','nodeMassesKg'])&&r.mass.basis==='CONSISTENT_EULER_BERNOULLI_PLUS_EXPLICIT_TRANSLATIONAL_POINT_MASS'&&Array.isArray(r.mass.nodeMassesKg),'Explicit distributed and translational point mass basis required (empty array means none).');
 const pointMass=new Map();
 for(const m of r.mass.nodeMassesKg){
  req(keys(m,['nodeId','massKg'])&&ids.has(m.nodeId)&&!pointMass.has(m.nodeId)&&finite(m.massKg)&&m.massKg>=0,'Point mass must be unique, known node and finite nonnegative kg.');pointMass.set(m.nodeId,m.massKg);
 }
 req(keys(r.modal,['count','algorithm'])&&Number.isInteger(r.modal.count)&&r.modal.count>=1&&r.modal.count<=Math.min(12,6*free)&&['dense','sparse'].includes(r.modal.algorithm)&&(r.modal.algorithm!=='dense'||6*free<=180),'Explicit bounded modal count and algorithm required.');
 if(r.methodId==='response-spectrum-3d'){
  const s=r.spectrum;
  req(keys(s,['axis','method','dampingRatio','points','source','ordinate','units'])&&Object.hasOwn(axisIndex,s.axis)&&['SRSS','CQC'].includes(s.method)&&finite(s.dampingRatio)&&s.dampingRatio>0&&s.dampingRatio<1&&typeof s.source==='string'&&s.source.trim().length>0&&s.ordinate==='PSEUDO_ACCELERATION'&&s.units==='mm/s2','Explicit spectrum provenance, axis, method, damping ratio, pseudo-acceleration and units required.');
  req(Array.isArray(s.points)&&s.points.length>=2&&s.points.length<=500&&s.points.every((p,i)=>keys(p,['periodSec','accelerationMmS2'])&&finite(p.periodSec)&&p.periodSec>=0&&finite(p.accelerationMmS2)&&p.accelerationMmS2>=0&&(!i||p.periodSec>s.points[i-1].periodSec)),'Strictly ascending finite period/acceleration curve required; no extrapolation.');
 }else req(!Object.hasOwn(r,'spectrum'),'Spectrum input only belongs to spectrum method.');
 const geometry=structuredClone(r.geometry);
 geometry.nodes=geometry.nodes.map(n=>pointMass.has(n.id)?{...n,meta:{massKg:pointMass.get(n.id)}}:n);
 const settings={...structuredClone(r.settings),modalAnalysis:{...r.modal,maxDof:180,maxIterations:250,residualTolerance:1e-7},...(r.spectrum?{responseSpectrum:structuredClone(r.spectrum)}:{})};
 return {geometry,settings};
}
export function validatePtsIsoDynamicRequest(r){try{prepare(r);return {ok:true};}catch(e){return {ok:false,message:e.message};}}
function modalReceipt(m,request,totalMassKg){
 const modes=m?.modes??[],count=request.modal.count;
 req(m?.status==='CALCULATED'&&modes.length===count,'Incomplete modal basis; no affirmative result.');
 req(finite(totalMassKg)&&totalMassKg>0,'Missing physical mass.');
 for(const x of modes)req(finite(x.eigenvalue)&&x.eigenvalue>0&&finite(x.residual)&&x.residual<=1e-7&&finite(x.quadratic?.mass)&&x.quadratic.mass>0&&finite(x.quadratic.stiffness)&&x.quadratic.stiffness>0&&finite(x.rayleighEigenvalue)&&Math.abs(x.rayleighEigenvalue-x.eigenvalue)<=1e-6*x.eigenvalue&&x.participation?.length===3&&x.participation.every(p=>finite(p.factor)&&finite(p.effectiveMassKg)&&p.effectiveMassKg>=0),'Missing or invalid eigenpair energy/residual/participation receipt.');
 const effectiveMassKg=[0,1,2].map(i=>modes.reduce((n,x)=>n+x.participation[i].effectiveMassKg,0));
 req(effectiveMassKg.every(v=>v<=totalMassKg*(1+1e-6)),'Effective mass exceeds physical mass.');
 return {algorithm:m.algorithm,freeDof:m.freeDof,requestedModes:count,returnedModes:modes.length,totalMassKg,effectiveMassKg,effectiveMassFraction:effectiveMassKg.map(x=>x/totalMassKg),energyResidualChecks:'CALCULATED',independentMAC:'NOT_EVALUATED_RUNTIME_REFERENCE_NOT_PROVIDED',massClosure:'TRUNCATED_BASIS_NO_MISSING_MASS_CORRECTION',modes:modes.map(x=>({mode:x.mode,frequencyHz:x.frequencyHz,eigenvalue:x.eigenvalue,residual:x.residual,quadratic:x.quadratic,rayleighEigenvalue:x.rayleighEigenvalue,participation:x.participation,shape:x.shape,shapeScale:x.shapeScale}))};
}
function spectrumReceipt(s,m,r){
 req(s?.status==='CALCULATED'&&s.coveredModes.length===m.modes.length&&!s.missingModes.length,'Spectrum does not cover every requested mode; no extrapolation or partial affirmative result.');
 const axis=axisIndex[r.spectrum.axis];
 const signedModalDisplacements=s.coveredModes.map(c=>{
  const x=m.modes.find(v=>v.mode===c.mode),factor=x.participation[axis].factor*c.accelerationMmS2/x.eigenvalue;
  return {mode:c.mode,SaMmS2:c.accelerationMmS2,displacement:Object.fromEntries(Object.entries(x.shape).map(([id,v])=>[id,v.map(n=>n*x.shapeScale*factor)]))};
 });
 return {axis:r.spectrum.axis,method:r.spectrum.method,source:r.spectrum.source,dampingRatio:r.spectrum.dampingRatio,coveredModes:s.coveredModes,effectiveMassKg:s.effectiveMassKg,signedModalDisplacements,combinedNodeMagnitude:s.nodeDisplacement,combinedMemberLocalForceMagnitude:s.memberEndForce,forceSignStatus:'ABSOLUTE_COMPONENT_ENVELOPE_NOT_SIMULTANEOUS_SIGNED_LOAD',directionalCombination:'NOT_EVALUATED',missingMassCorrection:'NOT_EVALUATED'};
}
export async function runPtsIsoDynamicDiagnostic(request,{signal,isCurrent=()=>true}={}){
 let hash=null;
 const result=(status,message=null,diagnostic=null)=>({schema:'sa-pts-iso-dynamic-receipt/v1',status,authority:'DIAGNOSTIC_ONLY_NO_ENGINEERING_RELEASE',engineeringQualified:false,inputSha256:hash,engine:PTS_ISO_UPSTREAM,message,diagnostic});
 try{
  const prepared=prepare(request),frozen=structuredClone(request);
  if(signal?.aborted)return result('CANCELLED');
  hash=await digest(frozen);
  if(signal?.aborted)return result('CANCELLED');
  if(!isCurrent(hash))return result('STALE');
  const registry=await getEngine();
  if(signal?.aborted)return result('CANCELLED');
  const frame=registry.runSolver(frozen.methodId,prepared);
  if(signal?.aborted)return result('CANCELLED');
  if(!isCurrent(hash))return result('STALE');
  req(frame.status==='CALCULATED','Engine did not return a complete diagnostic.');
  const modal=modalReceipt(frame.results.modal,frozen,frame.results.totalMassKg);
  const spectrum=frozen.spectrum?spectrumReceipt(frame.results.spectrum,frame.results.modal,frozen):null;
  return result('CALCULATED',null,{modal,spectrum,warnings:frame.warnings??[]});
 }catch(e){return result('NOT_QUALIFIED',e.message);}
}

/** Separate explicit physical-component diagnostic families. This does not
 * widen the shared PTS bridge or authorize production Calc/source projections.
 */
import {PTS_ISO_INPUT_SCHEMA,PTS_ISO_UPSTREAM,PTS_ISO_UNITS,validatePtsIsoDiagnosticRequest} from './ptsIso3dApi.js';
const INPUT='sa-pts-physical-components-input/v1',RESULT='sa-pts-physical-components-result/v1';
export const PTS_PHYSICAL_COMPONENT_TASK='pts-iso-physical-component-diagnostic';
export const PTS_PHYSICAL_COMPONENT_INPUT=INPUT;
const families=['CONCENTRIC_REDUCER','CONNECTED_TEE_LEGS','RIGID_OWNER_MASS_CHAIN','STRAIGHT_TERMINAL_PRESSURE'];
const finite=Number.isFinite,vec=(v,n)=>Array.isArray(v)&&v.length===n&&v.every(finite);
const plain=o=>o&&typeof o==='object'&&!Array.isArray(o)&&(Object.getPrototypeOf(o)===Object.prototype||Object.getPrototypeOf(o)===null);
const keys=(o,k)=>plain(o)&&Object.keys(o).every(x=>k.includes(x));
const id=x=>typeof x==='string'&&x.length>0&&x.trim()===x&&!([...Object.getOwnPropertyNames(Object.prototype),'prototype','forceRun'].includes(x));
const sub=(a,b)=>a.map((x,i)=>x-b[i]),dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0),norm=a=>Math.hypot(...a),unit=a=>a.map(x=>x/norm(a));
const xyz=n=>[n.x,n.y,n.z],near=(a,b,tol=1e-8)=>Math.abs(a-b)<=tol;
const requireIt=(ok,message)=>{if(!ok)throw Error(message);};
function plainInspect(x,ancestors=new Set()){
 if(x===null||typeof x==='string'||typeof x==='boolean'||finite(x))return;
 requireIt((Array.isArray(x)||plain(x))&&!ancestors.has(x),'Only finite acyclic plain data permitted.');
 ancestors.add(x);
 for(const k of Reflect.ownKeys(x)){
  if(Array.isArray(x)&&k==='length')continue;
  const d=Object.getOwnPropertyDescriptor(x,k);
  requireIt(typeof k==='string'&&(Array.isArray(x)?/^(0|[1-9][0-9]*)$/.test(k)&&+k<x.length:id(k))&&d.enumerable&&Object.hasOwn(d,'value'),'Unsafe or unknown data property.');
  plainInspect(d.value,ancestors);
 }
 if(Array.isArray(x))requireIt(Object.keys(x).length===x.length,'Sparse input array refused.');
 ancestors.delete(x);
}
const common=['modulusMPa','shearModulusMPa','poisson','explicitModulusOverride','explicitStrainOverride','thermalStrain','densityKgM3','fluidDensityKgM3','insulationMm','insulationDensityKgM3'];
const rigid=['rigid','massKg','massScope','massBasis','massSource','fluidMassKg','massCenterFraction','massCenterOffsetMm'];
const axes=['x','y','z','rx','ry','rz'];
function validate(request){
 plainInspect(request);
 requireIt(keys(request,['schema','family','scope','geometry','case'])&&request.schema===INPUT&&families.includes(request.family),'Recognized explicit physical family/schema required.');
 const {family,scope,geometry:g,case:c}=request;
 requireIt(keys(scope,['kind','id'])&&['REFERENCE_FIXTURE','INDEPENDENT_DIAGNOSTIC'].includes(scope.kind)&&id(scope.id),'Source-bound or Calc scope refused.');
 requireIt(keys(g,['unit','nodes','segments','junctions'])&&g.unit==='mm'&&Array.isArray(g.nodes)&&g.nodes.length>=2&&g.nodes.length<=6&&Array.isArray(g.segments)&&g.segments.length>=1&&g.segments.length<=3,'Bounded explicit canonical geometry only.');
 requireIt(keys(c,['accelerationMmS2','nodeOverrides','pressure'])&&vec(c.accelerationMmS2,3)&&plain(c.nodeOverrides)&&Object.keys(c.nodeOverrides).length===1&&plain(c.pressure),'Explicit acceleration, one signed tip wrench and pressure ownership required.');
 const nodes=new Map(g.nodes.map(n=>[n.id,n])),anchor=g.nodes.filter(n=>n.restraint==='ANCHOR');
 requireIt(nodes.size===g.nodes.length&&anchor.length===1,'Exactly one anchor and unique nodes required.');
 const tip=Object.keys(c.nodeOverrides)[0],o=c.nodeOverrides[tip];
 requireIt(nodes.has(tip)&&nodes.get(tip).restraint==='FREE'&&keys(o,['loads'])&&keys(o.loads,axes)&&axes.every(k=>finite(o.loads[k])),'All six signed wrench components required at one free endpoint.');
 const segments=g.segments,ids=new Set(segments.map(m=>m.id)),j=Object.hasOwn(g,'junctions')?g.junctions:[];
 requireIt(ids.size===segments.length&&Array.isArray(j)&&j.length<=1,'Unique physical members and at most one explicit tee junction.');
 const expectedBase=['PIPE','REDUCER','VALVE','FLANGE'];
 for(const m of segments){
  requireIt(expectedBase.includes(m.type)&&keys(m.meta,[...common,...(m.type==='REDUCER'?['outletOdMm','outletWallMm']:['VALVE','FLANGE'].includes(m.type)?rigid:[])])&&finite(m.meta.modulusMPa)&&m.meta.modulusMPa>0&&m.meta.explicitModulusOverride===true&&finite(m.meta.poisson)&&m.meta.poisson>-.999&&m.meta.poisson<.5&&
    (m.meta.shearModulusMPa==null||near(m.meta.shearModulusMPa,m.meta.modulusMPa/(2*(1+m.meta.poisson)),m.meta.modulusMPa*1e-8))&&
    (m.meta.thermalStrain==null||m.meta.thermalStrain===0),'Exact section and explicit isotropic mechanical/mass inputs only; no source overrides or thermal.');
  if(m.type==='REDUCER')requireIt(finite(m.meta.outletOdMm)&&finite(m.meta.outletWallMm)&&m.meta.outletWallMm>0&&m.meta.outletOdMm>2*m.meta.outletWallMm,'Explicit positive outlet annulus for concentric tapered reducer required.');
  if(['VALVE','FLANGE'].includes(m.type))requireIt(m.meta.rigid===true&&m.meta.massScope==='OWNER'&&m.meta.massBasis==='USER_OVERRIDE'&&id(m.meta.massSource)&&finite(m.meta.massKg)&&m.meta.massKg>0&&m.meta.fluidMassKg===0&&m.meta.fluidDensityKgM3===0&&m.meta.insulationMm===0&&finite(m.meta.massCenterFraction)&&m.meta.massCenterFraction>=0&&m.meta.massCenterFraction<=1&&vec(m.meta.massCenterOffsetMm,3),'Explicit owner dry mass and COG; rigid fluid and insulation withheld.');
 }
 // Reuse established common canonical gate on a validation-only straight
 // projection. Never pass that projection to the engine or infer geometry.
 const projected={schema:PTS_ISO_INPUT_SCHEMA,methodId:'spatial-frame-3d',scope,input:{geometry:{unit:g.unit,nodes:g.nodes,segments:segments.map(m=>({...m,type:'PIPE',meta:Object.fromEntries(Object.entries(m.meta).filter(([k])=>common.includes(k)))}))},settings:{accelerationMmS2:c.accelerationMmS2,thermalEnabled:false,pressureMPa:0,nodeOverrides:c.nodeOverrides}}};
 const base=validatePtsIsoDiagnosticRequest(projected);
 requireIt(base.ok,'Common canonical gate: '+base.diagnostics.map(d=>d.message).join('; '));
 const degree=new Map(g.nodes.map(n=>[n.id,0])),neighbors=new Map(g.nodes.map(n=>[n.id,[]]));
 const edge=(a,b)=>{degree.set(a,degree.get(a)+1);degree.set(b,degree.get(b)+1);neighbors.get(a).push(b);neighbors.get(b).push(a);};
 for(const m of segments)edge(m.startNodeId,m.endNodeId);
 for(const x of j){
  requireIt(keys(x,['id','startNodeId','endNodeId','axis','planeNormal','stiffness','source'])&&id(x.id)&&!ids.has(x.id)&&nodes.has(x.startNodeId)&&nodes.has(x.endNodeId)&&x.startNodeId!==x.endNodeId&&norm(sub(xyz(nodes.get(x.startNodeId)),xyz(nodes.get(x.endNodeId))))<=1e-8&&vec(x.axis,3)&&vec(x.planeNormal,3)&&near(norm(x.axis),1)&&near(norm(x.planeNormal),1)&&near(dot(x.axis,x.planeNormal),0)&&vec(x.stiffness,6)&&x.stiffness.every(v=>v>0)&&id(x.source),'Explicit coincident junction ports, local unit axes, six positive reviewed stiffnesses and provenance required.');
  edge(x.startNodeId,x.endNodeId);
 }
 const seen=new Set(),walk=a=>{if(seen.has(a))return;seen.add(a);neighbors.get(a).forEach(walk);};walk(anchor[0].id);
 requireIt(seen.size===nodes.size&&segments.length+j.length===nodes.size-1&&degree.get(anchor[0].id)===1&&degree.get(tip)===1,'Connected acyclic family with anchored and loaded terminal required.');
 const direction=(m,at)=>unit(sub(xyz(nodes.get(m.startNodeId===at?m.endNodeId:m.startNodeId)),xyz(nodes.get(at))));
 if(family==='CONCENTRIC_REDUCER')requireIt(segments.length===1&&segments[0].type==='REDUCER'&&j.length===0,'Single explicit concentric reducer only.');
 if(family==='CONNECTED_TEE_LEGS'){
  requireIt(segments.length===3&&segments.every(m=>m.type==='PIPE')&&g.nodes.length===4+j.length,'Tee is three connected annular legs, not an inferred shell or catalogue fitting.');
  const center=j.length?[j[0].startNodeId,j[0].endNodeId]:[g.nodes.find(n=>degree.get(n.id)===3)?.id];
  requireIt(center.every(Boolean)&&center.every(k=>nodes.get(k).restraint==='FREE')&&(!j.length||degree.get(center[0])===3&&degree.get(center[1])===2),'Explicit three-leg tee center and optional separate branch compliance node required.');
  const legs=segments.map(m=>{const at=center.find(k=>[m.startNodeId,m.endNodeId].includes(k));return at?{at,d:direction(m,at)}:null;});
  requireIt(legs.every(Boolean),'All three legs terminate at exact tee ports.');
  const pairs=[[0,1,2],[0,2,1],[1,2,0]],run=pairs.find(([a,b,c])=>near(dot(legs[a].d,legs[b].d),-1)&&near(dot(legs[a].d,legs[c].d),0));
  requireIt(run&&(!j.length||legs[run[0]].at===center[0]&&legs[run[1]].at===center[0]&&legs[run[2]].at===center[1]&&near(Math.abs(dot(legs[run[0]].d,j[0].axis)),1)&&near(dot(legs[run[2]].d,j[0].planeNormal),0)),'Explicit collinear opposite run legs and perpendicular branch; reviewed junction axes must match.');
 }
 if(family==='RIGID_OWNER_MASS_CHAIN'){
  requireIt(!j.length&&segments.length===3&&segments.filter(m=>m.type==='PIPE').length===1&&segments.filter(m=>m.type==='VALVE').length===1&&segments.filter(m=>m.type==='FLANGE').length===1,'One pipe then one valve and one flange; no inferred rigid fitting.');
  const p=segments.find(m=>m.type==='PIPE'),v=segments.find(m=>m.type==='VALVE'),f=segments.find(m=>m.type==='FLANGE');
  requireIt(p.startNodeId===anchor[0].id&&p.endNodeId===v.startNodeId&&v.endNodeId===f.startNodeId&&f.endNodeId===tip&&near(dot(direction(p,p.startNodeId),direction(v,v.startNodeId)),1)&&near(dot(direction(p,p.startNodeId),direction(f,f.startNodeId)),1),'Exact serial collinear pipe/valve/flange chain required.');
 }
 const pressure=c.pressure;let pressureSettings={};
 if(family==='STRAIGHT_TERMINAL_PRESSURE'){
  requireIt(!j.length&&segments.length===1&&segments[0].type==='PIPE'&&segments[0].startNodeId===anchor[0].id&&segments[0].endNodeId===tip&&c.accelerationMmS2.every(v=>v===0)&&axes.every(k=>o.loads[k]===0),'Single anchored straight pipe with zero other actions for terminal pressure ownership.');
  requireIt(keys(pressure,['basis','internalMPa','externalMPa','surfaceId','actionId','segmentId','end'])&&pressure.basis==='FRAME_OWNED_CLOSED_END'&&finite(pressure.internalMPa)&&pressure.internalMPa>0&&pressure.externalMPa===0&&id(pressure.surfaceId)&&id(pressure.actionId)&&pressure.segmentId===segments[0].id&&pressure.end==='END','One explicitly identified closed terminal at known segment END, positive internal MPa and zero external pressure. No duplicate or guessed thrust.');
  pressureSettings={pressure:{internalMPa:pressure.internalMPa,externalMPa:0,axialBasis:'AXIAL_INCLUDED_IN_FRAME'},pressureMPa:pressure.internalMPa,pressureSurfaces:[{id:pressure.surfaceId,actionId:pressure.actionId,kind:'CLOSED_END',segmentId:pressure.segmentId,end:'END',pressureMPa:pressure.internalMPa}]};
 }else requireIt(keys(pressure,['basis','internalMPa','externalMPa'])&&pressure.basis==='NONE'&&pressure.internalMPa===0&&pressure.externalMPa===0,'Nonzero or uncertain pressure ownership on reducer/tee/rigid fitting is held. No pressure-induced fitting or local shell claim.');
 return {geometry:g,settings:{accelerationMmS2:c.accelerationMmS2,thermalEnabled:false,includeMovements:true,linearSolver:'sparse',componentRows:[],nodeOverrides:c.nodeOverrides,...pressureSettings}};
}
export function validatePtsPhysicalComponents(request){try{return {ok:true,input:validate(request)};}catch(e){return {ok:false,diagnostics:[{severity:'ERROR',code:'SM05_COMPONENT_SCOPE',message:String(e.message??e)}]};}}
const canonical=x=>Array.isArray(x)?x.map(canonical):plain(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
async function sha(x){const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(canonical(x))));return [...new Uint8Array(bytes)].map(v=>v.toString(16).padStart(2,'0')).join('');}
const wrap=(status,diagnostics,receipt=null,physical=null)=>({schema:RESULT,status,diagnostics,receipt,physical,engineeringQualified:false});
let engine;
export async function runPtsPhysicalComponents(request){
 const checked=validatePtsPhysicalComponents(request);if(!checked.ok)return wrap('NOT_QUALIFIED',checked.diagnostics);
 const snapshot=structuredClone(request),validated=validate(snapshot);let receipt;
 try{
  receipt={schema:'sa-pts-physical-components-receipt/v1',engine:PTS_ISO_UPSTREAM,scope:snapshot.scope,family:snapshot.family,inputSha256:await sha(snapshot),units:PTS_ISO_UNITS,authority:'INDEPENDENT_DIAGNOSTIC_ONLY_NO_ENGINEERING_RELEASE',pressureOwnership:snapshot.case.pressure,limits:['NO_SOURCE_AUTHORITY','NO_LOCAL_FITTING_SHELL_OR_CODE_STRESS','NO_FLANGE_LEAKAGE','NO_COLLAPSE','NO_UNQUALIFIED_PRESSURE']};
  engine??=import('../../vendors/pts-iso3d/src/iso3d/solvers/isoSolverRegistry.js').then(m=>m.createIso3dEngine());
  const result=(await engine).runSolver('spatial-frame-3d',validated),r=result.results;
  if(result.status!=='CALCULATED')return wrap('NOT_QUALIFIED',[...(result.diagnostics??[]),{severity:'ERROR',code:'SM05_COMPONENT_RECOVERY',message:'Pinned engine did not calculate complete physical diagnostic: '+result.status}],{...receipt,status:'NOT_QUALIFIED'});
  const failure=message=>wrap('NOT_QUALIFIED',[{severity:'ERROR',code:'SM05_COMPONENT_RECOVERY',message}],{...receipt,status:'NOT_QUALIFIED'});
  if(!r.massProperties?.complete||!finite(r.totalMassKg)||!near(r.totalMassKg,r.massProperties.knownMassKg,Math.max(1e-8,r.totalMassKg*1e-8))||!vec(r.massProperties.centerMm,3)||r.incompletePressureElements?.length||!vec(r.globalEquilibrium,6)||!finite(r.freeResidualMax))return failure('Incomplete physical mass, equilibrium or pressure recovery.');
  if(snapshot.family!=='STRAIGHT_TERMINAL_PRESSURE'&&r.pressureThrusts?.length)return failure('Unexpected pressure action in mechanical-only family.');
  for(const n of snapshot.geometry.nodes)if(!vec(r.nodeResults?.[n.id]?.reaction,6)||!vec(r.nodeResults?.[n.id]?.displacement,6))return failure('Nonfinite signed node recovery '+n.id);
  for(const m of snapshot.geometry.segments){
   const comp=r.componentResults?.[m.id];
   if(!comp||!finite(comp.lengthMm)||!finite(comp.massKg))return failure('Missing physical component receipt '+m.id);
   if(['VALVE','FLANGE'].includes(m.type)){
    const mass=r.rigidResults?.[m.id]?.mass;
    if(!mass||!near(mass.totalKg,m.meta.massKg)||!vec(mass.centerMm,3)||mass.inputIssues?.length)return failure('Rigid owner mass/COG unresolved '+m.id);
   }else if(!comp.sectionRecovery?.sections?.length||!finite(comp.nominalMaxEquivalentStressMPa))return failure('Physical section force/stress recovery incomplete '+m.id);
  }
  for(const j of snapshot.geometry.junctions??[])if(!vec(r.junctionResults?.[j.id]?.localWrench,6)||!vec(r.junctionResults?.[j.id]?.relativeLocalDof,6)||!finite(r.junctionResults?.[j.id]?.energyNmm))return failure('Explicit tee junction recovery incomplete.');
  if(snapshot.family==='STRAIGHT_TERMINAL_PRESSURE'){
   const p=snapshot.case.pressure,t=r.pressureThrusts?.[0],m=snapshot.geometry.segments[0],el=r.elementResults?.[r.componentMesh?.[m.id]?.children?.[0]??m.id];
   const ns=new Map(snapshot.geometry.nodes.map(n=>[n.id,n])),normal=unit(sub(xyz(ns.get(m.endNodeId)),xyz(ns.get(m.startNodeId)))),area=Math.PI*(m.diameter-2*m.thickness)**2/4,expected=normal.map(x=>x*p.internalMPa*area);
   if(r.pressureThrusts?.length!==1||t.actionId!==p.actionId||t.id!==p.surfaceId||t.kind!=='CLOSED_END'||t.nodeId!==m.endNodeId||t.detail?.basis!=='NOMINAL_PIPE_BORE'||t.portKeys?.length!==1||t.portKeys[0]!==m.id+':END'||!vec(t.forceN,3)||norm(sub(t.forceN,expected))>Math.max(1e-8,norm(expected)*1e-8)||el?.pressure?.axialBasis!=='AXIAL_INCLUDED_IN_FRAME'||el.pressure.internalMPa!==p.internalMPa||el.pressure.externalMPa!==0||el.pressure.axialMembraneMPa!==0||!finite(el.pressureStrain)||!finite(el.pressureCombinedPeak?.result?.governing?.vonMisesMPa))return failure('Unique terminal pressure action or axial ownership recovery incomplete.');
  }
  return wrap('CALCULATED',result.diagnostics??[],{...receipt,status:'CALCULATED'},{nodeResults:r.nodeResults,elementResults:r.elementResults,componentResults:r.componentResults,componentMesh:r.componentMesh,junctionResults:r.junctionResults,rigidResults:r.rigidResults,massProperties:r.massProperties,totalMassKg:r.totalMassKg,pressureThrusts:r.pressureThrusts,globalEquilibrium:r.globalEquilibrium,freeResidualMax:r.freeResidualMax});
 }catch(e){return wrap('NOT_QUALIFIED',[{severity:'ERROR',code:'SM05_COMPONENT_WORKER',message:String(e.message??e)}],receipt?{...receipt,status:'NOT_QUALIFIED'}:null);}
}

import {modelRestraint} from '../frame/supportPresets.js';
// Explicit project auxiliary data records, no shipped assumed physical values.
// Record selections are exact identities, with no cross-fluid/state substitution.
const finite=Number.isFinite,positive=x=>finite(x)&&x>0,nonnegative=x=>finite(x)&&x>=0,present=x=>x!=null&&x!=='',text=x=>typeof x==='string'&&x.trim().length>0;
const dofs=['x','y','z','rx','ry','rz'],loads=['F_r','F_l','F_c','M_r','M_l','M_c'];
const near=(a,b)=>finite(a)&&finite(b)&&Math.abs(a-b)<=1e-8*Math.max(1,Math.abs(a),Math.abs(b));
const object=x=>x&&typeof x==='object'&&!Array.isArray(x);
const section=x=>object(x)&&positive(x.odMm)&&positive(x.wallMm)&&2*x.wallMm<x.odMm;
const limit=x=>positive(x)||object(x)&&positive(x.positive)&&positive(x.negative);
const checks={
 FLUID:r=>text(r.identity)&&finite(r.temperatureF)&&nonnegative(r.pressureMPa)&&nonnegative(r.densityKgM3),
 INSULATION:r=>text(r.identity)&&nonnegative(r.thicknessMm)&&nonnegative(r.densityKgM3),
 COMPONENT_MASS:r=>text(r.componentType)&&text(r.configuration)&&section(r.geometry)&&positive(r.geometry.lengthMm)&&nonnegative(r.massKg)&&(r.componentType!=='REDUCER'||section({odMm:r.geometry.outletOdMm,wallMm:r.geometry.outletWallMm})),
 LINEAR_SUPPORT:r=>text(r.identity)&&r.axes==='GLOBAL'&&object(r.springs)&&Object.keys(r.springs).length>0&&Object.entries(r.springs).every(([k,v])=>dofs.includes(k)&&positive(v)),
 NOZZLE_ALLOWABLE:r=>text(r.equipmentIdentity)&&text(r.connectionIdentity)&&['max','linear','srss'].includes(r.interactionMethod)&&object(r.allowables)&&loads.every(k=>limit(r.allowables[k])),
 PIPE_SECTION:r=>text(r.identity)&&section(r)
};
function inspectAuxiliaryData(data){
 const records=new Map(),issues=[],counts=new Map();
 if(!object(data)||!text(data.revision)||!Array.isArray(data.records))return {records,issues:['Expected auxiliaryData with revision and records array']};
 for(const r of data.records)if(text(r?.id))counts.set(r.id,(counts.get(r.id)??0)+1);
 for(const r of data.records){
  if(!object(r)||!text(r.id)||counts.get(r.id)!==1||!text(r.source)||!text(r.locator)||!Object.hasOwn(checks,r.family)||!checks[r.family](r)){issues.push('Invalid or duplicate auxiliary record '+String(r?.id??''));continue;}
  records.set(r.id,r);
 }
 return {records,issues};
}
export function validateAuxiliaryData(data){return inspectAuxiliaryData(data).issues;}
export function auxiliaryIndex(data){return data?inspectAuxiliaryData(data):{records:new Map(),issues:[]};}
const stamp=(r,revision)=>({id:r.id,family:r.family,source:r.source,locator:r.locator,revision});
function select(index,id,family,warn){if(!present(id))return null;const r=index.records.get(id);if(!r||r.family!==family){warn('Exact '+family+' source '+id+' unavailable or wrong family; explicit/known inputs retained.');return null;}return r;}
function dims(s){const m=s.meta??{};return {odMm:m.pipe?.od_mm??m.od_mm??s.diameter,wallMm:m.pipe?.wall_mm??m.wall_mm??s.thickness};}
function length(s,nodes){const a=nodes.get(s.startNodeId),b=nodes.get(s.endNodeId);if(!a||!b)return null;const arc=s.meta?.arc;if(arc&&Array.isArray(arc.centerMm)&&finite(arc.sweepRad))return Math.hypot(a.x-arc.centerMm[0],a.y-arc.centerMm[1],a.z-arc.centerMm[2])*Math.abs(arc.sweepRad);return Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);}
export function resolveAuxiliaryGeometry(geometry,settings={}){
 const index=auxiliaryIndex(settings.auxiliaryData),warnings=[...index.issues],revision=settings.auxiliaryData?.revision,nodes=new Map((geometry.nodes??[]).map(n=>[n.id,n]));
 const segments=(geometry.segments??[]).map(s=>{
  const m={...s.meta},refs=m.auxiliaryRefs??{},trace={},warn=v=>warnings.push(s.id+': '+v),out={...s,meta:m};const get=(key,family)=>select(index,refs[key],family,warn);
  const sec=get('section','PIPE_SECTION');
  if(sec){const d=dims(s);if((present(d.odMm)&&!near(d.odMm,sec.odMm))||(present(d.wallMm)&&!near(d.wallMm,sec.wallMm))||m.useCatalogSection===true){warn('Section source conflicts with explicit or catalog geometry; retained geometry.');}else{out.diameter=sec.odMm;out.thickness=sec.wallMm;m.od_mm=sec.odMm;m.wall_mm=sec.wallMm;if(m.pipe)m.pipe={...m.pipe,od_mm:sec.odMm,wall_mm:sec.wallMm};trace.section=stamp(sec,revision);}}
  const fluid=get('fluid','FLUID');
  if(fluid&&!present(settings.fluidDensityOverrideKgM3)&&!present(m.fluidDensityKgM3)){
   const pressure={...settings.pressure,...m.pressure,...settings.pressureOverrides?.[m.sourceMemberId??s.id],...settings.pressureOverrides?.[s.id],...settings.casePressure},T=settings.caseOperateF??settings.tOperateOverrideF??m.tOperate??settings.tOperate,P=pressure.internalMPa??settings.pressureMPa??m.pressureMPa;
   if(!near(T,fluid.temperatureF)||!near(P,fluid.pressureMPa))warn('Fluid source state differs from effective temperature/pressure; no extrapolation.');else{m.fluidDensityKgM3=fluid.densityKgM3;trace.fluid=stamp(fluid,revision);}
  }
  const ins=get('insulation','INSULATION');
  if(ins){if(present(m.insulationMm)&&!near(m.insulationMm,ins.thicknessMm))warn('Insulation thickness conflicts with source; retained explicit thickness and density.');else{if(!present(m.insulationMm))m.insulationMm=ins.thicknessMm;if(!present(m.insulationDensityKgM3)){m.insulationDensityKgM3=ins.densityKgM3;trace.insulation=stamp(ins,revision);}}}
  const mass=get('componentMass','COMPONENT_MASS');
  if(mass&&!present(m.massKg)&&!present(m.massKgPerM)&&!present(m.catalogRowId)){
   const d=dims(out),g=mass.geometry,match=String(s.type??'PIPE').toUpperCase()===mass.componentType&&m.componentConfiguration===mass.configuration&&near(d.odMm,g.odMm)&&near(d.wallMm,g.wallMm)&&near(length(s,nodes),g.lengthMm)&&(mass.componentType!=='REDUCER'||near(m.outletOdMm,g.outletOdMm)&&near(m.outletWallMm,g.outletWallMm));
   if(!match||m.massOwnerId||m.sourceInterval||m.massOwnerSpec)warn('Component mass source does not match the exact unsplit physical owner; existing mass basis retained.');else{m.massKg=mass.massKg;m.massBasis='SOURCE_VALUE';m.massSource=mass.source;m.massSourceRow=mass.locator;m.massWeightKey=mass.id;trace.componentMass=stamp(mass,revision);}
  }
  m.auxiliarySource=trace;return out;
 });
 const resolvedNodes=(geometry.nodes??[]).map(n=>{const m={...n.meta},o=settings.nodeOverrides?.[n.id]??{},warn=v=>warnings.push(n.id+': '+v),r=select(index,o.supportRecordId??m.supportRecordId,'LINEAR_SUPPORT',warn);if(!r)return n;
  if((o.supportIdentity??m.supportIdentity)!==r.identity){warn('Support source identity differs; existing restraints retained.');return n;}
  const springs={...m.springs},applied=[],fixed={...modelRestraint(n),...o.restraint},movement=settings.includeMovements===false?{}:{...m.movement,...o.movement};for(const [k,v] of Object.entries(r.springs))if(!present(o.springs?.[k])&&!present(springs[k])){if(fixed[k]||present(movement[k])){warn('Source spring '+k+' is overridden by prescribed restraint/motion.');continue;}springs[k]=v;applied.push(k);}
  return {...n,meta:{...m,springs,auxiliarySupport:applied.length?{...stamp(r,revision),applied}:null}};
 });
 return {geometry:{...geometry,nodes:resolvedNodes,segments},warnings};
}
export function resolveNozzleSource(d,data){
 if(!d?.allowableRecordId)return {definition:d,warnings:[]};const index=auxiliaryIndex(data),warnings=[...index.issues],r=select(index,d.allowableRecordId,'NOZZLE_ALLOWABLE',v=>warnings.push(v));
 if(!r)return {definition:d,warnings};
 if(d.equipmentIdentity!==r.equipmentIdentity||d.connectionIdentity!==r.connectionIdentity){warnings.push('Nozzle source equipment/connection identity differs; no allowable substitution.');return {definition:d,warnings};}
 if(present(d.allowables)||present(d.interactionMethod)){warnings.push('Explicit nozzle allowable or interaction takes precedence; source not mixed.');return {definition:d,warnings};}
 return {definition:{...d,allowables:r.allowables,interactionMethod:r.interactionMethod,allowableSource:r.source+' / '+r.locator,auxiliarySource:stamp(r,data.revision)},warnings};
}

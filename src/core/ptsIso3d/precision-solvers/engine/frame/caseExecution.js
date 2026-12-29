import {normalizeMomentKeys} from '../../../../../vendors/pts-iso3d/src/iso3d/solvers/engine/frame/nodalLoads.js';
import {solveSpatialFrameKernel} from './solveSpatialFrame.js';
const mergeNodeOverrides=(base={},over={})=>Object.fromEntries([...new Set([...Object.keys(base),...Object.keys(over)])].map(id=>{
 const a=base[id]??{},b=over[id]??{},defined=o=>Object.fromEntries(Object.entries(o??{}).filter(([,v])=>v!=null&&v!==''));
 const node={...a,...defined(b)},groups={loads:normalizeMomentKeys(defined(a.loads),defined(b.loads)),restraint:{...defined(a.restraint),...defined(b.restraint)},springs:{...defined(a.springs),...defined(b.springs)},movement:{...defined(a.movement),...defined(b.movement)}};
 for(const [key,value] of Object.entries(groups)){if(Object.keys(value).length)node[key]=value;else delete node[key];}
 return [id,node];
}));
// Case-level pressure is authoritative over an archived scalar copy. If an
// existing detailed pressure state is present, synchronize its internal pressure too.
function resolveCasePressure(out,c){
 const present=v=>v!=null&&v!=='';
 const explicit=[c.pressureMPa,c.settings?.pressureMPa,c.settings?.casePressure?.internalMPa,c.settings?.pressure?.internalMPa].find(present);
 const effective=explicit??out.casePressure?.internalMPa??out.pressure?.internalMPa??out.pressureMPa;
 if(present(effective)){
  out.pressureMPa=effective;
  if(present(explicit)&&(c.settingsBasis!=='RESOLVED'||out.pressure||out.casePressure))out.casePressure={...out.casePressure,internalMPa:effective};
 }
 const axial=c.pressureAxialBasis??c.settings?.pressureAxialBasis;
 if(present(axial)){
  out.pressureAxialBasis=axial;
  if(c.settingsBasis!=='RESOLVED')out.casePressure={...out.casePressure,axialBasis:axial==='MEMBRANE'?'MEMBRANE_ONLY':axial==='ALREADY_IN_FRAME'?'AXIAL_INCLUDED_IN_FRAME':axial};
 }
 return out;
}
export function mergeCaseInputs(base={},c={}){
 // Resolved case snapshots own their full effective input. Never re-add base loads.
 if(c.settingsBasis==='RESOLVED')return resolveCasePressure({...c.settings,...(c.settings?.componentRows===undefined&&base.componentRows!==undefined?{componentRows:base.componentRows,...(base.catalogAuthority?{catalogAuthority:base.catalogAuthority}:{})}:{})},c);
 const supplied=Object.fromEntries(Object.entries(c.settings??{}).filter(([,v])=>v!=null&&v!==''));
 const memberCaseOverrides=Object.fromEntries([...new Set([...Object.keys(base.memberCaseOverrides??{}),...Object.keys(supplied.memberCaseOverrides??{})])].map(id=>[id,{...base.memberCaseOverrides?.[id],...supplied.memberCaseOverrides?.[id]}]));
 const out={...base,...supplied,memberCaseOverrides,...(c.pressureMPa!=null&&c.pressureMPa!==''?{pressureMPa:c.pressureMPa}:{}),...(c.pressureAxialBasis?{pressureAxialBasis:c.pressureAxialBasis}:{}),nodeOverrides:mergeNodeOverrides(base.nodeOverrides,supplied.nodeOverrides)};
 if(Array.isArray(c.settings?.accelerationMmS2))out.accelerationMmS2=[0,1,2].map(i=>c.settings.accelerationMmS2[i]??base.accelerationMmS2?.[i]??[0,0,-9806.65][i]);
 const pressureOverrides={};for(const k of new Set([...Object.keys(base.pressureOverrides??{}),...Object.keys(supplied.pressureOverrides??{})]))pressureOverrides[k]={...base.pressureOverrides?.[k],...supplied.pressureOverrides?.[k]};
 if(base.pressure||supplied.pressure)out.pressure={...base.pressure,...supplied.pressure};
 if(base.pressureOverrides||supplied.pressureOverrides)out.pressureOverrides=pressureOverrides;
 if(base.nodeLoadTerms||supplied.nodeLoadTerms)out.nodeLoadTerms=[...(base.nodeLoadTerms??[]),...(supplied.nodeLoadTerms??[])];
 if(supplied.pressure)out.casePressure={...base.casePressure,...supplied.pressure,...supplied.casePressure};
 return resolveCasePressure(out,c);
}

// One physical interpretation of static case category across both kernels.
export function applyStaticCasePolicy(settings,c={}){
 const kind=c.kind??c.category;
 if(kind==='SUSTAINED'||kind==='OCCASIONAL')return {...settings,thermalEnabled:false,includeMovements:false};
 if(kind==='THERMAL_ONLY')return {...settings,thermalEnabled:true,caseMechanicalFactor:0,includeMovements:false};
 return settings;
}
export function settingsFor(base={},c={}){return applyStaticCasePolicy(mergeCaseInputs(base,c),c);}

// Shared static execution contract; callers choose the explicit case policy.
export function executeStaticCase(geometry,settings,factorSession){return solveSpatialFrameKernel(geometry,settings,factorSession);}

import {dot} from './stiffness3d.js';
const finite=Number.isFinite;
export function distributedWindLoad(segment,delta,settings={}){
 const spec=segment.meta?.wind??settings.wind;
 if(!spec||spec.enabled===false)return {globalNPerMm:[0,0,0],warnings:[]};
 const pressure=spec.pressurePa,cd=spec.dragCoefficient,dir=spec.direction;
 const warnings=[];
 if(!finite(pressure)||pressure<0||!finite(cd)||cd<0||!Array.isArray(dir)||dir.length!==3||!dir.every(finite)||!(Math.hypot(...dir)>0)){
  return {globalNPerMm:[0,0,0],warnings:[segment.id+': incomplete or invalid wind pressure/drag/direction; wind omitted.'],incomplete:true};
 }
 const m=segment.meta??{},od=spec.exposedDiameterMm??((m.pipe?.od_mm??m.od_mm??segment.diameter)+(m.insulationMm??settings.insulationMm??0)*2);
 if(!(finite(od)&&od>0))return {globalNPerMm:[0,0,0],warnings:[segment.id+': exposed diameter unavailable; wind omitted.'],incomplete:true};
 const axis=delta.map(v=>v/Math.hypot(...delta)),e=dir.map(v=>v/Math.hypot(...dir)),along=dot(axis,e),perp=e.map((v,i)=>v-along*axis[i]),s=Math.hypot(...perp);
 if(!spec.source)warnings.push(segment.id+': wind pressure/drag inputs have no recorded source.');
 if(segment.type==='REDUCER'&&spec.exposedDiameterMm==null)warnings.push(segment.id+': linearly varying exposed diameter used for tapered member wind.');
 const end=segment.type==='REDUCER'&&spec.exposedDiameterMm==null?m.outletOdMm+(m.insulationMm??settings.insulationMm??0)*2:od;
 const validEnd=finite(end)&&end>0?end:od;
 const magnitude=pressure*1e-6*cd*(od+validEnd)/2*s*s;
 const variation=pressure*1e-6*cd*(validEnd-od)*s*s;
 return {globalNPerMm:s>1e-12?perp.map(v=>v/s*magnitude):[0,0,0],globalVariationNPerMm:s>1e-12?perp.map(v=>v/s*variation):[0,0,0],warnings,basis:'USER_SUPPLIED_CYLINDER_CROSS_FLOW'};
}

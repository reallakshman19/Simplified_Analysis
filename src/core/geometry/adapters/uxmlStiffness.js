// SA UXML extension. An explicit section affects stiffness only, never the physical bore, weight or allowable.
export const UXML_STIFFNESS_KEY='ENGINEERING-STIFFNESS';
export const sameDimension=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=Math.max(1e-6,1e-8*Math.abs(b));
const validSection=(od,wall)=>Number.isFinite(od)&&Number.isFinite(wall)&&wall>0&&od>2*wall;
export function uxmlStiffness(component,piece,count,lengthMm){
  const attributes=component?.rawAttributes;
  if(!attributes||!Object.hasOwn(attributes,UXML_STIFFNESS_KEY))return null;
  const warning=reason=>({warning:UXML_STIFFNESS_KEY+' retained in source but not applied: '+reason+'.'});
  let data;
  try{data=JSON.parse(attributes[UXML_STIFFNESS_KEY]);}catch{return warning('invalid declaration JSON');}
  if(data?.version!==1||data?.basis!=='EQUIVALENT_CIRCULAR_SECTION'||!validSection(data.od_mm,data.wall_mm)||
    typeof data.source!=='string'||!data.source.trim())return warning('version 1, a valid section in mm and source reference are required');
  if(count!==1||!['VALVE','FLANGE'].includes(piece.type)||piece.type!==component.type)
    return warning('declaration requires one unambiguous flange or valve body');
  const {od_mm,wall_mm}=piece.meta;
  if(!validSection(od_mm,wall_mm)||!(lengthMm>0))return warning('physical section or endpoint separation is unavailable');
  if(!sameDimension(od_mm,data.physical?.od_mm)||!sameDimension(wall_mm,data.physical?.wall_mm)||
    !sameDimension(lengthMm,data.physical?.length_mm))return warning('declared physical OD, wall or length does not match the imported body');
  return {value:{format:'UXML',sourceComponentId:component.id,version:1,basis:data.basis,
    section:{od_mm:data.od_mm,wall_mm:data.wall_mm},source:data.source.trim(),
    owner:{memberId:piece.id,type:piece.type,od_mm,wall_mm,lengthMm}}};
}

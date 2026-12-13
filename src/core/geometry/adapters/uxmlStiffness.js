// SA UXML extension. An explicit section affects stiffness only, never the physical bore, weight or allowable.
export const UXML_STIFFNESS_KEY='ENGINEERING-STIFFNESS';
export const sameDimension=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=Math.max(1e-6,1e-8*Math.abs(b));
const validSection=(od,wall)=>Number.isFinite(od)&&Number.isFinite(wall)&&wall>0&&od>2*wall;
export function uxmlStiffness(component,piece,count,lengthMm,topology){
  const attributes=component?.rawAttributes;
  if(!attributes||!Object.hasOwn(attributes,UXML_STIFFNESS_KEY))return null;
  const warning=reason=>({warning:UXML_STIFFNESS_KEY+' retained in source but not applied: '+reason+'.'});
  let data;
  try{data=JSON.parse(attributes[UXML_STIFFNESS_KEY]);}catch{return warning('invalid declaration JSON');}
  if(data?.version!==1||data?.basis!=='EQUIVALENT_CIRCULAR_SECTION'||!validSection(data.od_mm,data.wall_mm)||
    typeof data.source!=='string'||!data.source.trim())return warning('version 1, a valid section in mm and source reference are required');
  const rigid=data.rigid;
  if(rigid){
    let original;
    try{original=JSON.parse(attributes['ACCDB-SOURCE-RECORD']);}catch{return warning('invalid ACCDB rigid source record');}
    if(rigid.basis!=='CAESAR_ACCDB_UNSPECIFIED'||!Number.isInteger(rigid.pointer)||rigid.pointer<=0||
      !Number.isFinite(rigid.bodyWeightN)||rigid.bodyWeightN<0||piece.type!=='PIPE'||topology?.kind!=='SPAN'||
      typeof attributes['ACCDB-SHA256']!=='string'||!/^[\da-f]{64}$/i.test(attributes['ACCDB-SHA256'])||
      original?.rawAttributes?.RIGID_PTR!==rigid.pointer||component.id!=='E'+original?.accdbElementId||
      topology.i!==original.fromNodeId||topology.j!==original.toNodeId||
      !sameDimension(rigid.bodyWeightN/9.80665,attributes['DRY-MASS-KG']))
      return warning('generic rigid declaration does not match its single ACCDB span and dry weight');
  }
  if(count!==1||(!rigid&&!['VALVE','FLANGE'].includes(piece.type))||piece.type!==component.type)
    return warning('declaration requires one unambiguous flange, valve or source-backed generic rigid span');
  const {od_mm,wall_mm}=piece.meta;
  if(!validSection(od_mm,wall_mm)||!(lengthMm>0))return warning('physical section or endpoint separation is unavailable');
  if(!sameDimension(od_mm,data.physical?.od_mm)||!sameDimension(wall_mm,data.physical?.wall_mm)||
    !sameDimension(lengthMm,data.physical?.length_mm))return warning('declared physical OD, wall or length does not match the imported body');
  return {value:{format:'UXML',sourceComponentId:component.id,version:1,basis:data.basis,
    section:{od_mm:data.od_mm,wall_mm:data.wall_mm},source:data.source.trim(),
    ...(rigid?{rigid:{basis:rigid.basis,pointer:rigid.pointer,bodyWeightN:rigid.bodyWeightN}}:{}),
    owner:{memberId:piece.id,type:piece.type,od_mm,wall_mm,lengthMm}}};
}

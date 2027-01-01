// Native modelling palette geometry is distinct from a solver-qualified
// rigid body. Preserve only explicit fitting dimensions and face identity;
// do not manufacture material, mass owner, mass, or rigidity.
export function reviewAuthoredPtsInline(segment,length,valveEnds){
 const m=segment.meta??{};
 if(!['VALVE','FLANGE'].includes(segment.type)||m.rigid!==undefined||m.sourceComponentId!=null)return null;
 if(typeof m.catalogRowId!=='string'||!m.catalogRowId||!Number.isFinite(m.faceToFaceMm)||m.faceToFaceMm<=0||Math.abs(m.faceToFaceMm-length)>1e-6)return null;
 const properties={faceToFaceMm:m.faceToFaceMm};
 for(const key of ['subtype','endType','facing','classRating'])if(typeof m[key]==='string')properties[key]=m[key];
 let faceWarning='';
 if(segment.type==='VALVE'){
  if(typeof m.subtype!=='string'||!m.subtype||m.endType!=='FLANGED')return null;
 }else{
  if(m.subtype!=='WN'||!Number.isFinite(m.flangeOdMm)||m.flangeOdMm<=segment.diameter)return null;
  properties.flangeOdMm=m.flangeOdMm;
  if(m.flangeMatingBasis==='valveFace'&&[segment.startAnchorId,segment.endAnchorId].includes(m.flangeMatingNodeId)&&valveEnds.has(m.flangeMatingNodeId)){
   properties.flangeMatingNodeId=m.flangeMatingNodeId;properties.flangeMatingBasis=m.flangeMatingBasis;
  }else faceWarning=' Source mating face unresolved; original declaration retained without inferred orientation.';
 }
 return {properties,message:'Native catalogue fitting geometry retained; rigid-body ownership and catalogue mechanics not assigned.'+faceWarning};
}

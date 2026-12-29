// Existing native inputs/evidence only. Nothing here stages or changes a
// calculation field; the eight strict Engineering Table batch keys are the
// sole editable member fields. Unknown evidence stays null, never an inferred 0.
import {reviewedWaterEvidence} from '../diagnostics/reviewedWaterAssignment.js';
import {reviewedWallEvidence} from './reviewedWall.js';
import {connectionIndex} from './connectionIndex.js';
import {DOF_KEYS,explicitFlags,pipeAxesAt,resolveRestraint} from '../../3d-analysis/model/supportPresets.js';

const finite=v=>typeof v==='number'&&Number.isFinite(v)?v:null;
const value=v=>v??null;
export function memberEngineeringEvidence(p,a,section,sourceOwned,memberSourceUid){
 const [dn_mm,od_mm,wall_mm]=section;
 const valid=Number.isFinite(od_mm)&&Number.isFinite(wall_mm)&&od_mm>2*wall_mm&&wall_mm>0;
 const source=p.sourceProcess,review=reviewedWallEvidence(p),water=reviewedWaterEvidence(p),materialCases=p.reviewedMaterialCases;
 return {
  section:{dn_mm:value(dn_mm),od_mm:value(od_mm),wall_mm:value(wall_mm),
   status:valid?'Dimensions present (not a code check)':'Missing or invalid dimensions',
   basis:p.sectionSource??p.pipeSectionSource??p.propertySource??(p.source?'Stored '+p.source+' dimensions':'Working dimensions; basis not declared'),
   sourceOwner:memberSourceUid??p.sourceComponentUid??null,pipelineRef:p.pipelineRef??null,rating:a.ratingClass??null,
   catalogueId:p.masterDbRowId??p.catalogueRowId??p.catalogueGroupId??null,materialCases:materialCases?{identity:materialCases.identity,temperatures:materialCases.temperatures_C,allowables:['INSTALL','OPE1','OPE2'].map(k=>materialCases.scenarios?.[k]?.allowableMPa??null),declaredEdition:materialCases.declaredEdition,status:'Stored provisional evidence; selected member review verifies custody'}:null},
  wall:{sourceCorrosion_mm:finite(source?.corrosion_mm),sourceFormat:source?.format??null,sourceCase:source?.caseIndex??null,
   // Sketcher has no bound native corrosion/mill-tolerance editor or
   // method-specific effective-wall receipt. Raw source is not that receipt.
   effectiveWall_mm:review?.effectiveWall_mm??null,millTolerance_pct:review?.millTolerance_pct??null,corrosion_mm:review?.corrosion_mm??null,basis:review?(review.valid?'Reviewed GC3D screening input only':'HOLD · stale review'):'Unbound here · review Calc wall/solver basis'},
  process:{workingTemperatureBasis:p.engineeringTableProvenance?.temperature_C?.basis??null,workingPressureBasis:p.engineeringTableProvenance?.pressure_barg?.basis??null,sourceInstall_C:finite(source?.temperatureInstall_C),sourceExternalPressure_MPa:finite(source?.externalPressure_MPa),sourcePressureAxialBasis:source?.pressureAxialBasis??null},
  mass:{fluidDensity_kg_m3:finite(a.fluidDensity_kg_m3),waterBasis:water?(water.valid?'Explicit fixed water-state density':'HOLD · stale water review'):null,workingComponentWeight_kg:finite(a.componentWeight_kg),storedMass_kg:finite(p.massKg),sourceRecordedWeight_kg:finite(p.weight_kg),
   bodyBasis:p.massBasis??(source?.ptsTee?.status==='REVIEWED_SOURCE_PORT'?'PTS source owner dry mass '+source.ptsTee.totalDryMass_kg+' kg once (not per member)':source?.ptsTee?'HOLD · source tee mass/port review':source?.ptsReducer?.status==='REVIEWED_SOURCE_REDUCER'?'PTS source reducer dry body '+source.ptsReducer.dryMass_kg+' kg (gravity taper only)':source?.ptsReducer?'HOLD · source taper review':source?.ptsRigid?.status==='REVIEWED_SOURCE_RIGID'?'PTS source rigid dry body '+source.ptsRigid.dryMass_kg+' kg (midpoint assumption)':source?.ptsRigid?'HOLD · source rigid review':null),splitBasis:p.sourceSplitMassBasis??(source?.ptsTee?.status==='REVIEWED_SOURCE_PORT'?source.ptsTee.role+' · '+source.ptsTee.lengthMm+' mm · source member case allocates by developed length':source?.ptsReducer?.status==='REVIEWED_SOURCE_REDUCER'?'Concentric '+source.ptsReducer.inletOdMm+'×'+source.ptsReducer.inletWallMm+' to '+source.ptsReducer.outletOdMm+'×'+source.ptsReducer.outletWallMm+' mm':source?.ptsRigid?.status==='REVIEWED_SOURCE_RIGID'?source.ptsRigid.name+' · '+source.ptsRigid.spanMm+' mm · exact link in source case':null),groupId:p.catalogueGroupId??source?.ptsTee?.ownerId??null,
   note:'Separate declared quantities · not summed or an effective solver mass'},
  sourceOwned,
 };
}
function sourceRow(record,index,row){
 return {id:record.componentId??record.recordId??null,index,kind:value(row?.kind),frame:value(row?.frame),direction:value(row?.direction),
  unilateral:typeof row?.unilateral==='boolean'?row.unilateral:null,gap:value(row?.gap),stiffness:value(row?.stiffness),
  frictionCoefficient:value(row?.frictionCoefficient??row?.friction),springRateNPerMm:value(row?.springRateNPerMm),coldLoadN:value(row?.coldLoadN),
  hostId:record.hostId??null,
 };
}
function authoredRows(review){
 const law=review?.law;
 if(!law)return [];
 return (law.version===2?(Array.isArray(law.rows)?law.rows:[]):[law]).map((r,i)=>({id:r.id??'R1',index:i,kind:value(r.kind),axis:value(r.axis),positiveGap_mm:value(r.positiveGap_mm),negativeGap_mm:value(r.negativeGap_mm),
  springRate_N_per_mm:value(r.springRate_N_per_mm),preload_N:value(r.preload_N),frictionCoefficient:value(r.frictionCoefficient),
  reviewStatus:review.rowReviews?.find(x=>x.id===(r.id??'R1'))?.status??review.status??null}));
}
export function supportEngineeringEvidence(s,id,node){
 const spans=s.segments??[],up=String(s.verticalAxis??'Z').toUpperCase();
 const props=node.properties??{},working=node.supportType||props.supportType||node.type;
 const authored=node.meta?.authoredSupport;
 const rawFlags=node.restraint||props.restraint||{};
 // Mirror importFromSketcher: explicit null spring input is not fallback.
 const spring=k=>node[k]!==undefined?value(node[k]):value(props[k]);
 return {
  upAxis:up,hostIds:(connectionIndex(spans).byNode.get(id)??[]).map(x=>x.id),
  // These are the same native preset + explicit flags as the existing
  // model contract, but shown only as a working projection, NOT proof of
  // physical contact law or reviewed source-mapping compilation.
  explicitDofs:explicitFlags(rawFlags),
  nativeDofs:resolveRestraint(working,rawFlags,{verticalAxis:up,pipeAxes:pipeAxesAt(id,spans,k=>s.nodes[k]?.pos)}),
  gap_mm:value(node.gap_mm??props.gap_mm),frictionFactor:value(node.support?.frictionFactor??node.frictionFactor),springRate_N_per_mm:spring('spring_N_per_mm'),preload_N:spring('spring_preload_N'),
  bilateralVerticalAxis:value(node.bilateralVerticalAxis),authoredStatus:authored?.status??null,authoredRows:authoredRows(authored),
  sourceLaws:(node.meta?.uxmlSupportRecords??[]).flatMap(record=>(Array.isArray(record.rows)?record.rows:[]).map((r,i)=>sourceRow(record,i,r))),
  unresolvedSource:(node.meta?.sourceSupportEvidence??[]).map(r=>({id:r.recordId??null,kind:r.kind??null,sourceType:r.sourceType??null,orientation:r.orientation??null,gap:r.gap??null,stiffness:r.stiffness??null,friction:r.friction??null})),
 };
}
export const supportReviewEvidence=review=>({
 sourceLaw:review.declared?sourceRow({componentId:review.recordId},review.index,review.declared):null,
 unresolvedFields:review.rawFields??{},location:review.location??null,hostIds:review.hosts??[],sense:review.sense??null,direction:review.direction??null,
 decision:review.decision?.action??null,stale:review.stale===true,
});
export const heldDofText=flags=>DOF_KEYS.filter(k=>flags[k]===true).join(', ')||'None held';

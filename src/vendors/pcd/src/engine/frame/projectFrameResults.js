import {recoverLocalComponentEnds} from '../project/localComponentStress.js';
import {collectAppliedMassProperties} from './appliedMassProperties.js';
import {physicalOwnerLedger} from './physicalResultProjection.js';
import {collectComponentResults} from './componentMesh.js';
import {boundaryOwnerReactions} from '../adapters/boundaryOwnership.js';
/** Project a solved mesh back to physical ownership, station results and mass audit. */
export function projectFrameResults(out,prepared,geometry,settings){
 out.warnings=[...new Set([...out.warnings,...prepared.warnings,...(geometry.warnings??[]),...(geometry.errors??[])])];
 if(geometry.errors?.length||geometry.adapterMapping?.unresolvedConnections?.length||geometry.nodes?.some(n=>n.meta?.incompleteBoundary)||prepared.incompleteMass||prepared.incompleteFitting)out.status='PARTIAL';
 for(const n of geometry.nodes??[])if(n.meta?.analysisDatum===true){const r=out.results.nodeResults[n.id]?.reaction;out.warnings.push(n.id+': analysis datum, not a physical support. Change the node support explicitly to adopt a physical restraint.');if(r?.some(v=>Math.abs(v)>1e-6)){out.status='PARTIAL';out.warnings.push(n.id+': nonzero datum reaction; mechanical support design is not established.');}}
 out.results.boundaryOwnerReactions=boundaryOwnerReactions(geometry.nodes??[],out.results.nodeResults,settings);
 if(geometry.adapterMapping)out.results.adapterMapping=geometry.adapterMapping;
 out.results.componentResults=collectComponentResults(out.results,prepared.map);
 for(const [id,r] of Object.entries(out.results.rigidResults??{}))if(r.mass&&!r.mass.generatedRigidArm)out.results.componentResults[id]={...out.results.componentResults[id],kind:'EXACT_RIGID_LINK',children:[id],nominalMaxEquivalentStressMPa:null,massKg:r.mass.totalKg,massBasis:r.mass.basis,massSource:r.mass.source,massSourceRow:r.mass.sourceRow??null,massWeightKey:r.mass.weightKey??null,catalogRowId:r.mass.catalogRowId??null};
 out.results.physicalOwnerResults=physicalOwnerLedger(geometry.segments??[],out.results.componentResults);
 const local=recoverLocalComponentEnds(prepared.pressureGeometry.segments,out.results.componentResults,'FRAME',settings);out.results.localComponentEnds=local.records;out.warnings.push(...local.warnings);if(local.warnings.length)out.status='PARTIAL';
 out.results.componentMesh=prepared.map;
 out.results.massProperties=collectAppliedMassProperties(prepared,out.results,settings,geometry);
 out.warnings.push(...out.results.massProperties.warnings);
 if(out.results.massProperties.rows.some(row=>row.unavailableDry)&&out.results.massProperties.gravityForceN&&Math.hypot(...(settings.accelerationMmS2??[0,0,-9806.65]))>0&&(out.results.caseMechanicalFactor??1)!==0&&out.status==='CALCULATED')out.status='PARTIAL';
 out.results.clearanceBasis=Object.fromEntries(prepared.pressureGeometry.segments.map(s=>[s.id,{odMm:s.meta?.pipe?.od_mm??s.meta?.od_mm??s.diameter,outletOdMm:s.type==='REDUCER'?s.meta?.outletOdMm:null,insulationMm:s.meta?.insulationMm??settings.insulationMm??0,envelopeOdMm:s.meta?.envelopeOdMm??s.meta?.flangeOdMm??null,arc:s.meta?.arc??null}]));
 const sourceTypes=new Map((geometry.segments??[]).map(s=>[s.id,s.type]));
 for(const [id,entry] of Object.entries(prepared.map))for(const child of entry.children){const e=out.results.elementResults[child];if(e){e.sourceMemberId=id;e.sourceType=sourceTypes.get(id)??e.type;}}
 return out;
}

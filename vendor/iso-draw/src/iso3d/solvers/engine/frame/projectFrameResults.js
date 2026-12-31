import {recoveredBendingEnergy} from './sectionForcePolynomials.js';
import {buildClearanceBasis} from '../rack/clearanceBasis.js';
import {recoverLocalComponentEnds} from '../project/localComponentStress.js';
import {collectAppliedMassProperties} from './appliedMassProperties.js';
import {physicalOwnerLedger} from './physicalResultProjection.js';
import {collectComponentResults} from './componentMesh.js';
import {boundaryOwnerReactions} from '../adapters/boundaryOwnership.js';
import {recoverComponents} from './componentRecovery.js';
/** Project a solved mesh back to physical ownership, station results and mass audit. */
export function projectFrameResults(out,prepared,geometry,settings){
 const coverage=out.results.coverage={
  incompleteMass:prepared.incompleteMass,incompleteFitting:prepared.incompleteFitting,
  missingRigidMass:Object.entries(out.results.rigidResults??{}).filter(([,r])=>r.mass&&r.mass.steelKg==null).map(([id])=>id),
  incompletePressure:[...new Set(out.results.incompletePressureElements??[])],
 };
 out.warnings=[...new Set([...out.warnings,...prepared.warnings,...(geometry.warnings??[]),...(geometry.errors??[])])];
 recoverComponents(out,prepared.pressureGeometry.segments,settings);
 coverage.unverifiedBodies=Object.entries(out.results.rigidResults??{}).filter(([,r])=>
  r.sectionAssessment&&!r.sectionAssessment.bodyComplete).map(([id])=>id);
 if(coverage.unverifiedBodies.length){
  out.warnings.push('Rigid body coverage incomplete. Verify root geometry and supply component hotspot data.');
  if(out.status==='CALCULATED')out.status='PARTIAL';
 }
 if(geometry.errors?.length||geometry.adapterMapping?.unresolvedConnections?.length||geometry.nodes?.some(n=>n.meta?.incompleteBoundary)||prepared.incompleteMass||prepared.incompleteFitting)out.status='PARTIAL';
 for(const n of geometry.nodes??[])if(n.meta?.analysisDatum===true){const r=out.results.nodeResults[n.id]?.reaction;out.warnings.push(n.id+': analysis datum, not a physical support. Change the node support explicitly to adopt a physical restraint.');if(r?.some(v=>Math.abs(v)>1e-6)){out.status='PARTIAL';out.warnings.push(n.id+': nonzero datum reaction; mechanical support design is not established.');}}
 out.results.boundaryOwnerReactions=boundaryOwnerReactions(geometry.nodes??[],out.results.nodeResults,settings);
 if(geometry.adapterMapping)out.results.adapterMapping=geometry.adapterMapping;
 out.results.recoveredBendingEnergy=recoveredBendingEnergy(out.results.elementResults);
 out.results.strainEnergyBasis='NODAL_FE_ELASTIC_ENERGY_INCLUDING_REPRESENTED_SPRINGS_AND_JUNCTIONS';
 out.results.componentResults=collectComponentResults(out.results,prepared.map);
 for(const [id,r] of Object.entries(out.results.rigidResults??{}))if(r.mass&&!r.mass.generatedRigidArm)out.results.componentResults[id]={...out.results.componentResults[id],kind:'EXACT_RIGID_LINK',children:[id],nominalMaxEquivalentStressMPa:null,massKg:r.mass.totalKg,massBasis:r.mass.basis,massSource:r.mass.source,massSourceRow:r.mass.sourceRow??null,massWeightKey:r.mass.weightKey??null,catalogRowId:r.mass.catalogRowId??null};
 out.results.physicalOwnerResults=physicalOwnerLedger(geometry.segments??[],out.results.componentResults);
 const local=recoverLocalComponentEnds(prepared.pressureGeometry.segments,out.results.componentResults,'FRAME',settings);out.results.localComponentEnds=local.records;out.warnings.push(...local.warnings);if(local.warnings.length)out.status='PARTIAL';
 out.results.componentMesh=prepared.map;
 out.results.massProperties=collectAppliedMassProperties(prepared,out.results,settings,geometry);
 coverage.unavailableDry=out.results.massProperties.rows.filter(r=>r.unavailableDry).flatMap(r=>r.memberIds);
 coverage.unavailableFluid=out.results.massProperties.rows.filter(r=>r.unavailableFluid).flatMap(r=>r.memberIds);
 for(const key of ['unavailableInsulation','assumedDry'])
  coverage[key]=out.results.massProperties.rows.filter(r=>r[key]).flatMap(r=>r.memberIds);
 coverage.suggestedInsulation=geometry.segments.filter(s=>s.meta?.insulationSource?.startsWith?.('Suggested ')).map(s=>s.id);
 if(coverage.suggestedInsulation.length&&out.status==='CALCULATED')out.status='PARTIAL';
 coverage.suggestedFluid=geometry.segments.filter(s=>[s.meta?.fluidVolumeSource,s.meta?.fluidDensitySource]
  .some(v=>String(v).startsWith('Suggested '))).map(s=>s.id);
 if(coverage.suggestedFluid.length){
  out.warnings.push('Suggested fluid properties applied. Verify state, bore volume and fill.');
  if(out.status==='CALCULATED')out.status='PARTIAL';
 }
 out.warnings.push(...out.results.massProperties.warnings);
 if(out.results.massProperties.rows.some(row=>row.unavailableDry)&&out.results.massProperties.gravityForceN&&Math.hypot(...(settings.accelerationMmS2??[0,0,-9806.65]))>0&&(out.results.caseMechanicalFactor??1)!==0&&out.status==='CALCULATED')out.status='PARTIAL';
 out.results.clearanceBasis=buildClearanceBasis(prepared.pressureGeometry.segments,settings);
 const sourceTypes=new Map((geometry.segments??[]).map(s=>[s.id,s.type]));
 for(const [id,entry] of Object.entries(prepared.map))for(const child of entry.children){const e=out.results.elementResults[child];if(e){e.sourceMemberId=id;e.sourceType=sourceTypes.get(id)??e.type;}}
 return out;
}

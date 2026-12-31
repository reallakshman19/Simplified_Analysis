/** Read-only bridge from the existing Iso 3D engineering graph into the isolated cold solver contract. */
import { evaluateIsoReadiness } from '../../../src/iso3d/isoSolverReadiness.js';
import { compileRustMembers,need,toRustM,xyz } from './isoRustMembers.js';
import { compileRustBoundaries } from './isoRustBoundary.js';
import { validatePipeStressSpec } from '../../vendor/rust-pipe-stress/pipeStressValidation.js';
export function prepareIsoRustModel(doc,config,formula){
  need(['W','W+H'].includes(formula),'Case','choose explicit W or W+H cold reference, not OPE/SUS/EXP/OCC');
  const check=evaluateIsoReadiness(doc,'spatial-frame-3d',{...config,spatialPath:'STATIC',assumeUndefinedSupportGaps:false});
  need(check.ready,'Error Check',check.blockers.join(' · '));
  const {geometry,baseSettings:base}=check;
  const model={nodeIds:geometry.nodes.map(n=>n.id),nodesM:geometry.nodes.map(n=>toRustM(xyz(n))),elements:[],supports:[],supportIds:[],materials:{},rigidBodies:[],kinematicLinks:[]};
  need(geometry.unit==='mm'&&new Set(model.nodeIds).size===model.nodeIds.length,'Model','invalid units or duplicate node IDs');
  const m=compileRustMembers(geometry,base,model);
  const b=compileRustBoundaries(geometry,{...base,assumeUndefinedSupportGaps:config.assumeUndefinedSupportGaps},model,formula);
  const first=Object.values(model.materials)[0];
  need(first,'Model','at least one qualified elastic member required');
  const spec={name:'Iso Draw owner-reviewed cold mechanical reference',referenceCase:{id:formula,formula,authority:'OWNER_BENCHMARK_REFERENCE',evidenceRef:'Owner-reviewed current sketch · pending input digest',verified:true,beamTheory:'EULER_BERNOULLI_SOURCE_REFERENCE',precisionMethod:'DOUBLE_DOUBLE_SPARSE_REFERENCE'},
    supportStabilityProfile:'EXACT_NORMAL_REFERENCE',nodesM:model.nodesM,elements:model.elements,supports:model.supports,
    rigidBodies:model.rigidBodies,kinematicLinks:model.kinematicLinks,mechanicalReferenceMaterialByElement:model.materials,...first};
  validatePipeStressSpec(spec);
  const common={geometry:{unit:'mm',nodes:b.legacyNodes,segments:m.legacy},baseSettings:{thermalEnabled:false,pressureMPa:0,accelerationMmS2:[0,0,-9806.65],linearSolver:'sparse',arcFormulation:'chord',arcMaxAngleDeg:5,
    contacts:b.contacts,constraints:b.constraints,rigidLinks:b.rigidLinks,includeMovements:false,includeNodeLoads:true,contactRecovery:true}};
  const historySensitive=model.supports.some(s=>s.kind==='normal_constraint'&&s.gapM>0&&s.frictionMu>0);
  const warnings=historySensitive?['Positive-clearance friction is load-history dependent. Compare the same accepted load increments; exact closure-aligned and discrete schedules can yield different signed reactions.']: [];
  return {spec,common,warnings,nodeIds:model.nodeIds,supportIds:model.supportIds,massKg:m.massKg,externalH:b.externalH,sourceMemberIds:geometry.segments.map(s=>s.id),readiness:check,route:'LIVE_REVIEW'};
}

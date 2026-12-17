import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {prepareSourceImport} from '../src/core/geometry/adapters/prepareSourceImport.js';
import {withSupportProfile,buildSupportReview,createSupportDecision} from '../src/sketcher/commands/supportMapper.js';
import {buildSketchAnalysisInput} from '../src/sketcher/adapters/sketchAnalysisInput.js';
import {useAnalysisStore} from '../src/3d-analysis/AnalysisStore.js';
import {convertBm4lAccdb} from './bm4l-accdb-projection.mjs';
import {build3DSimplifiedModelContract} from '../src/3d-analysis/model/3dSimplifiedModelContract.js';
import {solvePcdLoadCases} from '../src/3d-analysis/solvers/pcdLoadCases.js';
// Read-only diagnostic. Call with a local LFEA reader and the matching original source.
const [checkout,explicitAccdb,explicitProfile,...extra]=process.argv.slice(2);
if(!checkout||!explicitAccdb||!explicitProfile||extra.length)throw Error('Usage: node scripts/compare-bm4l-app-d-sif.mjs <LFEA checkout> <BM4_L.ACCDB> <CAESAR profile JSON>');
const lfea=resolve(checkout),bytes=readFileSync(explicitAccdb);
const {readAccdbNamedTables}=await import(pathToFileURL(join(lfea,'src/core/fea-benchmarks/caesar-accdb-reader-core.js')).href);
const source=await convertBm4lAccdb(bytes,lfea);
const original=withSupportProfile(prepareSourceImport('uxml',source.uxml),[]);
const reviews=buildSupportReview(original,'Z');
original.sourceModel.supportMapping.decisions=Object.fromEntries(reviews.map(r=>[r.key,createSupportDecision(r,'accept')]));
const draft=buildSketchAnalysisInput(original,'FULL_MODEL',{verticalAxis:'Z'});
useAnalysisStore.getState().importFromSketcher(draft.nodes,draft.segments,{...draft.settings,deferRun:true});
const s=useAnalysisStore.getState(),model=build3DSimplifiedModelContract({nodes:s.nodes,segments:s.segments,verticalAxis:'Z'});
const modelFriction=model.supports.filter(r=>r.frictionFactor>0);
assert.equal(modelFriction.length,26);
assert.ok(modelFriction.every(r=>r.bilateralVerticalAxis==='Z'));
const profile=JSON.parse(readFileSync(explicitProfile,'utf8'));
const layer=profile.configurationAuthority.layers;
const file=layer.individualFile.settings, declared=layer.overallGlobalDefault.settings.FRICT_STIF;
assert.equal(declared.unit,'CAESAR_INTERNAL_ENGLISH_UNITS');
assert.equal(file.AMBIENT_TEMPERATURE.unit,'C');
assert.equal(file.BOURDON_PRESSURE,'TRANSLATION_AND_ROTATION');
assert.equal(file.RESTRAINT_DIRECTIONAL_BEHAVIOR,'BIDIRECTIONAL');
const stiffness=declared.value*4.4482216152605/25.4;
const options={verticalAxis:'Z',params:{installTemp_F:file.AMBIENT_TEMPERATURE.value*9/5+32},useMemberProcess:true,elbows:'ARCS',
 sourceMechanics:{pressure:file.BOURDON_PRESSURE,bend:'APP_D_PRESSURE'},
 tangentialStiffnessNPerMm:stiffness,frictionMultipliers:{SUS:layer.loadCase.cases.L13.FRICTION_MULTIPLIER,OPE:layer.loadCase.cases.L7.FRICTION_MULTIPLIER}};
assert.equal(options.frictionMultipliers.SUS,1);assert.equal(options.frictionMultipliers.OPE,1);

const {OUTPUT_COMPONENT_STRESSES,INPUT_BENDS,INPUT_BASIC_ELEMENT_DATA,INPUT_SIFTEES}=await readAccdbNamedTables(bytes,['OUTPUT_COMPONENT_STRESSES','INPUT_BENDS','INPUT_BASIC_ELEMENT_DATA','INPUT_SIFTEES']);
options.code={edition:'ASME B31.3-2022',source:'',corrosion_mm:0};
const baseline=solvePcdLoadCases(model,options);
const pref={method:'APP_D_PRESSURE',pressureMPa:11.6,modulusMPa:203395.008,source:'BM4_L ACCDB cold E and P1, owner Appendix D confirmation'};
const corrected=solvePcdLoadCases(model,{...options,sourceMechanics:{...options.sourceMechanics,rangeBendSif:pref}});
assert.equal(baseline.cases.length,2,baseline.message);
assert.equal(corrected.cases.length,2,corrected.message);
for(const key of ['cases','anchors','stationAudit'])assert.deepEqual(corrected[key],baseline[key],key+' mechanics changed');
assert.deepEqual(corrected.code.find(c=>c.id==='SUS'),baseline.code.find(c=>c.id==='SUS'),'SUS changed');
assert.deepEqual(corrected.sourceMechanicsAudit.bends,baseline.sourceMechanicsAudit.bends,'K changed');
const audit=corrected.sourceMechanicsAudit.rangeBendSif;
const rows=INPUT_BENDS.rows.map(b=>{
 const owners=INPUT_BASIC_ELEMENT_DATA.rows.filter(e=>e.BEND_PTR===b.BEND_PTR);
 assert.equal(owners.length,1);
 const e=owners[0], ref=OUTPUT_COMPONENT_STRESSES.rows.filter(r=>r.LCASE_NUM===7&&r.FROM_NODE===b.NODE1&&r.TO_NODE===e.TO_NODE);
 assert.equal(ref.length,1);
 const id='BEND-'+e.ELEMENTID,q=audit.bends.find(x=>x.element===id);
 assert.ok(q,id);
 const wanted=[ref[0].SIFINF,ref[0].SIFOUTF];
 if(q.status==='APPLIED'){
  const delta=[Math.abs(q.inPlane-wanted[0]),Math.abs(q.outOfPlane-wanted[1])];
  assert.ok(Math.max(...delta)<1e-6,JSON.stringify({id,q,delta}));
  const range=corrected.code.find(c=>c.id==='EXP')?.rows.find(r=>r.segmentId==='elbow N:'+e.TO_NODE);
  assert.ok(range,JSON.stringify(corrected.code.find(c=>c.id==='EXP')?.rows.filter(r=>r.zone==='elbow').map(r=>r.segmentId)));
  assert.ok(range.pieces.length>0);
  for(const p of range.pieces)assert.deepEqual([p.directionalFactors?.inPlane,p.directionalFactors?.outOfPlane],[q.inPlane,q.outOfPlane],p.meshMemberId);
  return {id,node:e.TO_NODE,status:q.status,reference:wanted,observed:[q.inPlane,q.outOfPlane],delta,range_MPa:range.stress_MPa,baselineRange_MPa:baseline.code.find(c=>c.id==='EXP')?.rows.find(r=>r.segmentId===range.segmentId)?.stress_MPa};
 }
 assert.equal(q.status,'JUNCTION_NOT_CORRECTED');
 assert.equal(q.sourceJunction.node,String(e.TO_NODE));
 assert.ok(INPUT_SIFTEES.rows.some(r=>r.NODE===e.TO_NODE));
 const sus=OUTPUT_COMPONENT_STRESSES.rows.find(r=>r.LCASE_NUM===13&&r.FROM_NODE===b.NODE1&&r.TO_NODE===e.TO_NODE);
 return {id,node:e.TO_NODE,status:q.status,sourceJunction:q.sourceJunction,reference:wanted,sustainedWitness:[sus.SIFINF,sus.SIFOUTF]};
});
console.log(JSON.stringify({replays:corrected.cases.map(c=>({id:c.id,converged:c.contact?.converged,iterations:c.contact?.iterations,residual:c.contact?.equilibriumResidualN})),sameSustained:true,sameMechanics:true,sameK:true,rows},null,2));

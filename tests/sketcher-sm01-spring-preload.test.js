import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {prepareSourceImport} from '../src/core/geometry/adapters/prepareSourceImport.js';
import {useSketchStore} from '../src/sketcher/SketcherStore.js';
import {sourceMechanicsHold} from '../src/sketcher/commands/sourceMechanicsHold.js';
import {buildSketchAnalysisInput} from '../src/sketcher/adapters/sketchAnalysisInput.js';
import {useAnalysisStore} from '../src/3d-analysis/AnalysisStore.js';
import {build3DSimplifiedModelContract} from '../src/3d-analysis/model/3dSimplifiedModelContract.js';
import {invalidSpringSupports,frameInput,solveFrameSupportLoads} from '../src/3d-analysis/solvers/frameSupportLoads.js';
import {solvePcdLoadCases} from '../src/3d-analysis/solvers/pcdLoadCases.js';
import {solveNozzleFrameLoads} from '../src/3d-analysis/solvers/nozzleFrameLoads.js';
import {solvePcdModes} from '../src/3d-analysis/solvers/pcdModal.js';
import {buildErrorCheck} from '../src/3d-analysis/model/errorCheck.js';
import {applySupportEdit} from '../src/3d-analysis/store/supportEdits.js';
const raw=readFileSync(new URL('./fixtures/uxml/editor-wt01-c2.uxml',import.meta.url),'utf8');
const oracle=JSON.parse(readFileSync(new URL('./fixtures/sk20/independent-control.json',import.meta.url),'utf8'));
const near=(a,b,t=1e-8)=>assert.ok(Math.abs(a-b)<=t*Math.max(1,Math.abs(b)),a+' vs '+b);
const read=axis=>prepareSourceImport('uxml',raw,{verticalAxis:axis});
const props={type:'PIPE',od_mm:oracle.od_mm,wall_mm:oracle.wall_mm,material:'A106-B',materialDensity_kg_m3:oracle.steel_density,fluidDensity_kg_m3:oracle.fluid_density,insulationThickness_mm:oracle.insulation_mm,insulationDensity_kg_m3:oracle.insulation_density,operating:{designTemperature_C:21,designPressure_barg:0}};
const nodes=(preload,rate=30)=>({A:{pos:[0,0,0],type:'anchor'},B:{pos:[oracle.L_m*1000,0,0],type:'spring',supportType:'spring',spring_N_per_mm:rate,spring_preload_N:preload}});
const params={E_psi:oracle.test_modulus_MPa/0.006894757293168,alpha_in_in_F:0,deltaT_F:0};
const segments=[{id:'P',startNode:'A',endNode:'B',properties:props}];
function modelFor(axis,preload,rate=30){
 const input=buildSketchAnalysisInput({nodes:nodes(preload,rate),segments,sourceModel:null,modelRevision:1,projectFrame:{upAxis:axis,lengthUnit:'mm'}});
 useAnalysisStore.getState().importFromSketcher(input.nodes,input.segments,{...input.settings,deferRun:true});
 return build3DSimplifiedModelContract({...useAnalysisStore.getState(),verticalAxis:axis,params});
}
for(const axis of ['Y','Z']){
 test('SM01 '+axis+': actual Sketcher declared spring rejects invalid input and distinguishes zero/preload',()=>{
  useSketchStore.setState({interactionMode:'edit'});assert.ok(useSketchStore.getState().applySourceImport(read(axis)));
  const s=()=>useSketchStore.getState();const n=()=>s().nodes.U24;
  const sourceHold=()=>sourceMechanicsHold(n()).some(x=>x.includes('S-06')&&x.includes('preload'));
  assert.ok(sourceHold());assert.equal(s().updateNode('U24',{spring_N_per_mm:30}),true);
  for(const invalid of [-100,NaN,Infinity,-Infinity]){
   assert.equal(s().updateNode('U24',{spring_preload_N:invalid}),false);
   assert.equal(s().updateNode('U24',{properties:{...n().properties,spring_preload_N:invalid}}),false);
   assert.ok(sourceHold());
  }
  assert.equal(s().updateNode('U24',{spring_preload_N:0}),true);assert.equal(sourceHold(),false);
  assert.equal(s().updateNode('U24',{spring_preload_N:100}),true);assert.equal(sourceHold(),false);
  assert.equal(s().updateNode('U24',{properties:{...n().properties,spring_preload_N:100}}),true);
  assert.equal(s().updateNode('U24',{spring_preload_N:null}),true);assert.ok(sourceHold(),'explicit clear cannot revive stale nested value');
  for(const invalid of [0,-1,NaN,Infinity])assert.equal(s().updateNode('U24',{spring_N_per_mm:invalid}),false);
 });
 test('SM01 '+axis+': signed upward spring control, explicit zero report and refusal at all actual frame paths',()=>{
  const W=oracle.reaction_z_N,L=oracle.L_m*1000, I=Math.PI*(oracle.od_mm**4-(oracle.od_mm-2*oracle.wall_mm)**4)/64;
  const flex=L**3/(3*oracle.test_modulus_MPa*I),delta=Math.abs(oracle.EB_tip_z_mm);
  const outputs=[];
  for(const preload of [0,100]){
   const m=modelFor(axis,preload),opt={verticalAxis:axis,params,pressure_MPa:0,elbows:'CHORDS'};
   const r=solvePcdLoadCases(m,opt);assert.equal(r.status,'CALCULATED',r.message);
   const sus=r.cases.find(c=>c.id==='SUS'),R=sus.rows.find(s=>s.nodeId==='B').F_N[axis];
   const expected=(preload+30*delta)/(1+30*flex);
   near(R,expected,0.03);near(sus.rows.find(s=>s.nodeId==='A').F_N[axis],W-R,0.0001);
   near(sus.nodeDisplacements.B['d'+axis.toLowerCase()+'_mm'],-delta+R*flex,0.03);
   const sr=r.springs[0];assert.equal(sr.installed_N,preload);near(sr.variation,Math.abs(sr.operating_N-preload)/Math.abs(sr.operating_N));
   assert.ok(frameInput(m,axis).preloadOf.has('B'));
   assert.equal(frameInput(m,axis).preloadOf.get('B'),preload);
   if(preload===0){assert.equal(sr.variation,1);assert.ok(r.notes.some(n=>n.includes('load variation 100%')));}
   outputs.push(R);
   const check=buildErrorCheck({...useAnalysisStore.getState(),verticalAxis:axis});
   assert.ok(!JSON.stringify(check.groups).includes('SPRING_PRELOAD_MISSING'));
  }
  assert.ok(outputs[1]>outputs[0]);
  // Source-independent legacy null still differs from explicit zero in reports.
  const bare=modelFor(axis,null);
  const b=solvePcdLoadCases(bare,{verticalAxis:axis,params,elbows:'CHORDS'});
  assert.equal(b.status,'CALCULATED');assert.equal(b.springs[0].installed_N,null);assert.equal(b.springs[0].variation,null);
  for(const [key,invalid] of [['spring_preload_N',-100],['spring_preload_N',Infinity],['spring_N_per_mm',0],['spring_N_per_mm',-20],['spring_N_per_mm',NaN]]){
   const input=nodes(0);input.B[key]=invalid;
   // Bypass editor to verify raw/persisted bad input cannot be projected as no preset.
   const bad=build3DSimplifiedModelContract({nodes:input,segments,verticalAxis:axis,params});
   assert.equal(invalidSpringSupports(bad).length,1,key);
   const options={verticalAxis:axis,params,elbows:'CHORDS'};
   const load=solvePcdLoadCases(bad,options);assert.equal(load.status,'UNDEFINED');assert.equal(load.cases.length,0);
   const frame=solveFrameSupportLoads(bad,options);assert.equal(frame.frame.status,'UNDEFINED');assert.ok(frame.supportReactions.every(r=>r.reaction_N===null&&r.knownReaction_N===null));
   assert.equal(solveNozzleFrameLoads(bad,options).status,'UNDEFINED');
   assert.equal(solvePcdModes(bad,options).status,'UNDEFINED');
  }
 });
}
test('SM01: native Calc editable rate and preload use positive rate and explicit nonnegative preload',()=>{
 const base={type:'spring',spring_N_per_mm:30,spring_preload_N:100};
 for(const v of [-100,Infinity,NaN])assert.equal(applySupportEdit(base,{spring_preload_N:v}).spring_preload_N,100);
 for(const v of [0,-30,Infinity,NaN])assert.equal(applySupportEdit(base,{spring_N_per_mm:v}).spring_N_per_mm,30);
 assert.equal(applySupportEdit(base,{spring_preload_N:0}).spring_preload_N,0);
 assert.equal(applySupportEdit(base,{spring_preload_N:null}).spring_preload_N,null);
});

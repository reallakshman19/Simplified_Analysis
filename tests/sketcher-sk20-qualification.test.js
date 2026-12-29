import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {prepareSourceImport} from '../src/core/geometry/adapters/prepareSourceImport.js';
import {buildSketchAnalysisInput} from '../src/sketcher/adapters/sketchAnalysisInput.js';
import {sketchReadiness} from '../src/sketcher/adapters/sketchReadiness.js';
import {useAnalysisStore} from '../src/3d-analysis/AnalysisStore.js';
import {build3DSimplifiedModelContract} from '../src/3d-analysis/model/3dSimplifiedModelContract.js';
import {solvePcdLoadCases} from '../src/3d-analysis/solvers/pcdLoadCases.js';
import {authorWt01} from './helpers/authorWt01.js';
const c=JSON.parse(readFileSync(new URL('./fixtures/sk20/independent-control.json',import.meta.url),'utf8'));
const wt=readFileSync(new URL('./fixtures/uxml/editor-wt01-c2.uxml',import.meta.url),'utf8');
export const controlFixture=()=>({version:1,projectFrame:{upAxis:'Z',lengthUnit:'mm'},nodes:{A:{pos:[0,0,0],type:'anchor'},B:{pos:[c.L_m*1000,0,0],type:'free'}},segments:[{id:'P',startNode:'A',endNode:'B',properties:{type:'PIPE',od_mm:c.od_mm,wall_mm:c.wall_mm,material:'A106-B',materialDensity_kg_m3:c.steel_density,fluidDensity_kg_m3:c.fluid_density,insulationThickness_mm:c.insulation_mm,insulationDensity_kg_m3:c.insulation_density,operating:{designTemperature_C:21,designPressure_barg:0}}}],sourceModel:null});
function near(actual,expected,tol){assert.ok(Math.abs(actual-expected)<=Math.abs(expected)*tol,actual+' vs '+expected);}
test('SK20 independent nominal WT01 pipe control, actual Sketcher intake to 3D Calc load-case engine',()=>{
 const f=controlFixture(),input=buildSketchAnalysisInput({...f,modelRevision:1});
 useAnalysisStore.getState().importFromSketcher(input.nodes,input.segments,{...input.settings,deferRun:true});
 const st=useAnalysisStore.getState(),params={...st.params,E_psi:c.test_modulus_MPa/0.006894757293168,alpha_in_in_F:0,deltaT_F:0};
 const model=build3DSimplifiedModelContract({...st,params,source:'sk20-control'});
 const result=solvePcdLoadCases(model,{verticalAxis:'Z',params,pressure_MPa:0,elbows:'CHORDS'});
 assert.equal(result.status,'CALCULATED');
 const sus=result.cases.find(x=>x.id==='SUS'),r=sus.rows.find(x=>x.nodeId==='A'),d=sus.nodeDisplacements.B;
 console.log('SK20_CONTROL',JSON.stringify({r,d,expected:c,model:model.segments.map(s=>({pipe:s.pipe,contents:s.contents,insulation:s.insulation}))}));
 near(r.F_N.Z,c.reaction_z_N,c.reaction_rel_tol);near(r.M_Nm.Y,c.reaction_y_Nm,c.reaction_rel_tol);near(d.dz_mm,c.EB_tip_z_mm,c.EB_tip_rel_tol);
 for(const v of [r.F_N.X,r.F_N.Y,r.M_Nm.X,r.M_Nm.Z])assert.ok(Math.abs(v)<1e-5);
});
test('SK20 exact source and scaled geometry are distinct; raw immutable',()=>{
 assert.equal(createHash('sha256').update(wt).digest('hex'),'1c0e054500db018a9daae0ae6b2bd31bb837131d436994ed80e4b70b1088d95c');
 const s=prepareSourceImport('uxml',wt,{verticalAxis:'Z'}),h=JSON.stringify(s.sourceModel);
 assert.equal(Object.keys(s.nodes).length,35);assert.equal(s.segments.length,34);
 assert.equal(s.sourceModel.records.filter(r=>r.restraintEvidence?.declared).length,11);
 assert.equal(sketchReadiness(authorWt01(2)).analysisStatus,'HOLD');
 assert.equal(JSON.stringify(s.sourceModel),h);
});
test('SK20 exact WT01 native Sketcher intake: missing spring and explicit guide clearance persist after diagnostic clearing and manual Run',async()=>{
 const {authoredMechanicsHolds}=await import('../src/3d-analysis/store/authoredMechanicsHold.js');
 const s=prepareSourceImport('uxml',wt,{verticalAxis:'Z'});
 const read=sketchReadiness(s);assert.equal(read.analysisStatus,'HOLD');
 const holds=read.issues.filter(r=>r.code==='ANALYSIS_SOURCE_MECHANICS_HOLD');assert.equal(holds.length,2);
 assert.ok(holds.some(h=>h.message.includes('S-05')&&h.message.includes('3 mm')));
 assert.ok(holds.some(h=>h.message.includes('S-06')&&h.message.includes('preload')));
 useAnalysisStore.getState().importFromSketcher(read.input.nodes,read.input.segments,read.input.settings);
 assert.equal(useAnalysisStore.getState().importPreview,true);
 // Direct Calc's current file UI uses the same buildSketchAnalysisInput/importFromSketcher path.
 // Retain the legacy three-axis projection test; projection is NOT a solved reaction.
 const before=useAnalysisStore.getState();
 assert.ok(before.importDiagnostics.some(d=>/1 guide\(s\) have no rest in the file, so they hold the pipe sideways only and carry no weight: S-08\./.test(d.message)));
 const supports=build3DSimplifiedModelContract({...before,source:'SK20 held source projection'}).supports;
 const fixed=id=>Object.entries(supports.find(s=>s.id===id).restraint).filter(([k,v])=>['x','y','z'].includes(k)&&v).map(([k])=>k);
 assert.deepEqual(fixed('S-08'),['y']);assert.deepEqual(fixed('S-05'),['y','z']);
 useAnalysisStore.setState({importDiagnostics:[]});
 const live=useAnalysisStore.getState();assert.equal(authoredMechanicsHolds(live).length,2);
 useAnalysisStore.getState().runAnalysis({manual:true});
 assert.equal(useAnalysisStore.getState().inputReceipt,null);assert.equal(useAnalysisStore.getState().overallResult,null);
 await useAnalysisStore.getState().runModes();assert.equal(useAnalysisStore.getState().modesResult.status,'UNDEFINED');
 const exported=JSON.parse(JSON.stringify({nodes:live.nodes,segments:live.segments,verticalAxis:live.verticalAxis}));
 assert.equal(authoredMechanicsHolds(exported).length,2);
 const spring=exported.nodes.U24;
 spring.spring_N_per_mm=29.9;spring.spring_preload_N=0; // hypothetical explicit override, not owner inputs
 assert.equal(authoredMechanicsHolds(exported).length,1);spring.spring_preload_N=null;
 assert.equal(authoredMechanicsHolds(exported).length,2);
 console.log('SK20_WT01_HOLD',JSON.stringify(holds));
});
test('SK20 scope: direct legacy UXML diagnostic import remains distinct from Sketcher qualification handoff',async()=>{
 const {authoredMechanicsHolds}=await import('../src/3d-analysis/store/authoredMechanicsHold.js');
 const {uxmlToCanonical}=await import('../src/core/geometry/adapters/uxmlToCanonical.js');
 const r=uxmlToCanonical(wt);
 useAnalysisStore.getState().importFromUxmlResult(r);
 const live=useAnalysisStore.getState();
 assert.ok(Object.values(live.nodes).some(n=>n.meta?.uxmlSupportRecords?.some(r=>r.componentId==='S-05')));
 const holds=authoredMechanicsHolds(live);
 assert.ok(holds.some(x=>x.includes('S-06')&&x.includes('declared spring')));
 assert.equal(live.archivedSourceSketch,null);
 assert.equal(live.sourceArchiveRequired,false);
 assert.equal(Object.keys(live.nodes).length,35);
 assert.equal(live.segments.length,34);
 // Legacy direct path can inspect geometry without a retained Sketcher
 // archive, but unresolved source springs can no longer publish a result.
 // Keep the same exact geometry, and require the stronger mechanical HOLD.
 assert.ok(r.notes.some(d=>d.includes('S-08')));
 assert.equal(live.importPreview,true);assert.equal(live.overallResult,null);assert.equal(live.supportLoads,null);
});

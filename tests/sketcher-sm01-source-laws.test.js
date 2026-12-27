import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fromUxmlXml,toUxmlXml} from '../src/vendors/pcd/src/index.js';
import {prepareSourceImport} from '../src/core/geometry/adapters/prepareSourceImport.js';
import {sourceLawCompleteness} from '../src/sketcher/commands/sourceLawCompleteness.js';

const raw=readFileSync(new URL('./fixtures/uxml/editor-wt01-c2.uxml',import.meta.url),'utf8');
const makeProject=(change,verticalAxis)=>{
 const graph=fromUxmlXml(raw);
 // Exact source fixture copied only for a test variant. Release the unrelated
 // S-05 gap in the copy; no real source law is edited.
 const saved=graph.supports.find(s=>s.componentId==='S-05');
 saved.restraint.additionalRestraints[0].gap=0;
 change?.(graph.supports);
 return prepareSourceImport('uxml',toUxmlXml(graph),{verticalAxis});
};
const inspect=(s,verticalAxis,tag)=>{
 const [nodeId,node]=Object.entries(s.nodes).find(([,n])=>n.meta?.uxmlSupportRecords?.some(r=>r.componentId===tag));
 return {nodeId,node,holds:sourceLawCompleteness(node,node.meta.uxmlSupportRecords,{verticalAxis,nodeId,nodes:s.nodes,segments:s.segments})};
};
const row=(direction,unilateral,gap)=>({kind:'RESTRAINT',frame:'GLOBAL',direction,unilateral,gap,stiffness:null});
const additional=(supports,id,r)=>{supports.find(s=>s.componentId===id).restraint.additionalRestraints=[r];};
for(const verticalAxis of ['Z','Y']){
 test('SM01C '+verticalAxis+'-up: exact original WT01 source laws retain existing supported DOF projection',()=>{
  const s=prepareSourceImport('uxml',raw,{verticalAxis});
  for(const [nodeId,node] of Object.entries(s.nodes))if(node.meta?.uxmlSupportRecords){
   const holds=sourceLawCompleteness(node,undefined,{verticalAxis,nodeId,nodes:s.nodes,segments:s.segments});
   if(node.supportTag==='S-05'){assert.equal(holds.length,1);assert.match(holds[0].reason,/declared GUIDE clearance 3 mm/);}
   else assert.deepEqual(holds,[],node.supportTag);
  }
 });
 test('SM01C '+verticalAxis+'-up: D24 generic lateral gap is not a hard fixed native direction',()=>{
  const s=makeProject(supports=>additional(supports,'S-01',row('X',false,5)),verticalAxis);
  const {node,holds}=inspect(s,verticalAxis,'S-01');
  assert.equal(node.restraint.x,true);
  assert.equal(holds.length,1);
  assert.equal(holds[0].rowIndex,1);
  assert.match(holds[0].reason,/5 mm clearance/);
 });
 test('SM01C '+verticalAxis+'-up: D25 signed direction cannot silently be dropped',()=>{
  const s=makeProject(supports=>additional(supports,'S-01',row('X+',true,2)),verticalAxis);
  const {node,holds}=inspect(s,verticalAxis,'S-01');
  assert.notEqual(node.restraint.x,true);
  assert.equal(holds.length,1);
  assert.match(holds[0].reason,/one-\/two-way law \(X\+\)/);
 });
 test('SM01C '+verticalAxis+'-up: D26 bilateral rest must not silently become one-way',()=>{
  const s=makeProject(supports=>supports.find(x=>x.componentId==='S-01').restraint.unilateral=false,verticalAxis);
  const {node,holds}=inspect(s,verticalAxis,'S-01');
  assert.equal(node.bilateralVerticalAxis,undefined);
  assert.equal(holds.length,1);
  assert.match(holds[0].reason,/bilateral vertical rest/);
  const reviewed={...node,bilateralVerticalAxis:verticalAxis};
  const {nodeId}=inspect(s,verticalAxis,'S-01');
  assert.deepEqual(sourceLawCompleteness(reviewed,undefined,{verticalAxis,nodeId,nodes:{...s.nodes,[nodeId]:reviewed},segments:s.segments}),[]);
 });
 test('SM01C '+verticalAxis+'-up: D27 finite guide stiffness is not a hard lateral restraint',()=>{
  const s=makeProject(supports=>supports.find(x=>x.componentId==='S-02').restraint.stiffness=500,verticalAxis);
  const {holds}=inspect(s,verticalAxis,'S-02');
  assert.equal(holds.length,1);
  assert.match(holds[0].reason,/stiffness/);
 });
 test('SM01C '+verticalAxis+'-up: explicit zero-gap two-way lateral row is exact, deleting a DOF is not',()=>{
  const s=makeProject(supports=>additional(supports,'S-01',row('X',false,0)),verticalAxis);
  const {node,nodeId,holds}=inspect(s,verticalAxis,'S-01');
  assert.deepEqual(holds,[]);
  const edited={...node,restraint:{...node.restraint,x:false}};
  const bad=sourceLawCompleteness(edited,undefined,{verticalAxis,nodeId,nodes:{...s.nodes,[nodeId]:edited},segments:s.segments});
  assert.equal(bad.length,1);assert.equal(bad[0].code,'SOURCE_LAW_DOF_MISMATCH');
 });
 test('SM01C '+verticalAxis+'-up: directional support host changed, clearance unsupported, malformed extra row held',()=>{
  const s=makeProject(null,verticalAxis),{node,nodeId}=inspect(s,verticalAxis,'S-04');
  const altered=structuredClone(node);
  altered.meta.uxmlSupportRecords[0].hostId='not-a-live-pipe';
  assert.equal(sourceLawCompleteness(altered,undefined,{verticalAxis,nodeId,nodes:s.nodes,segments:s.segments})[0].code,'SOURCE_LAW_DIRECTION_UNVERIFIED');
  const missing=structuredClone(node);
  missing.meta.uxmlSupportRecords[0].rows.push({kind:'HOLD_DOWN',frame:'GLOBAL',direction:verticalAxis+'-',unilateral:true});
  assert.match(sourceLawCompleteness(missing,undefined,{verticalAxis,nodeId,nodes:s.nodes,segments:s.segments})[0].reason,/unrepresented HOLDDOWN direction/);
 });
}
test('SM01C source-free authored node untouched; malformed or unknown declared private law held',()=>{
 const n={type:'free'};
 assert.deepEqual(sourceLawCompleteness(n),[]);
 assert.equal(sourceLawCompleteness(n,[{componentId:'LEGACY',declared:true,rows:[{kind:'REST'}]}])[0].code,'SOURCE_LAW_UNVERIFIED');
 assert.equal(sourceLawCompleteness(n,[{componentId:'INVALID',invalid:true,declared:true}])[0].code,'SOURCE_LAW_INVALID');
});

test('SM01C real Sketcher→Calc handoff retains law HOLD after transient diagnostics cleared',async()=>{
 const {buildSketchAnalysisInput}=await import('../src/sketcher/adapters/sketchAnalysisInput.js');
 const {useAnalysisStore}=await import('../src/3d-analysis/AnalysisStore.js');
 const {authoredMechanicsHolds}=await import('../src/3d-analysis/store/authoredMechanicsHold.js');
 const cases=[
  [a=>additional(a,'S-01',row('X',false,5)),/S-01: .*5 mm clearance/],
  [a=>additional(a,'S-01',row('X+',true,2)),/S-01: .*one-\/two-way law/],
  [a=>a.find(x=>x.componentId==='S-01').restraint.unilateral=false,/S-01: .*bilateral vertical rest/],
  [a=>a.find(x=>x.componentId==='S-02').restraint.stiffness=500,/S-02: .*stiffness/]
 ];
 for(const [mutate,expected] of cases){
   const s=makeProject(mutate,'Z');
   const n=Object.values(s.nodes).find(n=>n.supportTag==='S-06');
   n.spring_N_per_mm=30;n.spring_preload_N=100;
   const input=buildSketchAnalysisInput(s);
   assert.equal(input.settings.deferRun,true);
   assert.ok(input.settings.sourceDiagnostics.some(d=>d.code==='ANALYSIS_SOURCE_MECHANICS_HOLD'&&expected.test(d.message)));
   useAnalysisStore.getState().importFromSketcher(input.nodes,input.segments,{...input.settings,deferRun:true});
   const calc=useAnalysisStore.getState();
   assert.ok(authoredMechanicsHolds({...calc,importDiagnostics:[]}).some(h=>expected.test(h)),expected);
 }
});
test('SM01C legacy GLB exact explicit directional rows remain a valid positive control',async()=>{
 const {buildSketchAnalysisInput}=await import('../src/sketcher/adapters/sketchAnalysisInput.js');
 const fixture=readFileSync(new URL('./fixtures/uxml/glb-pcf-route-z.uxml',import.meta.url),'utf8');
 for(const verticalAxis of ['Z','Y']){
  const s=prepareSourceImport('uxml',fixture,{verticalAxis});
  const i=buildSketchAnalysisInput(s,'FULL_MODEL',{verticalAxis});
  assert.equal(i.settings.deferRun,false);
  assert.equal(i.settings.sourceDiagnostics.filter(d=>d.code.includes('HOLD')).length,0);
 }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {prepareSourceImport} from '../src/core/geometry/adapters/prepareSourceImport.js';
import {useSketchStore} from '../src/sketcher/SketcherStore.js';
import {useAnalysisStore} from '../src/3d-analysis/AnalysisStore.js';
import {useAppStore} from '../src/store/appStore.js';
import {pushSketchToCalc} from '../src/sketcher/adapters/pushSketchToCalc.js';
import {makeNativeSketch} from '../src/sketcher/adapters/nativeSketchFile.js';
import {buildSketchAnalysisInput} from '../src/sketcher/adapters/sketchAnalysisInput.js';
import {buildCalc3DProject,parseCalc3DProject} from '../src/3d-analysis/project/calc3DProject.js';
import {authoredMechanicsHolds} from '../src/3d-analysis/store/authoredMechanicsHold.js';
import {captureAnalysisInput} from '../src/3d-analysis/store/analysisInputSnapshot.js';
import {fromUxmlXml,toUxmlXml} from '../src/vendors/pcd/src/index.js';
const raw=readFileSync(new URL('./fixtures/uxml/editor-wt01-c2.uxml',import.meta.url),'utf8');
const bm=readFileSync(new URL('./fixtures/uxml/lfea-bm1-drawing.uxml',import.meta.url),'utf8');
const calc=()=>useAnalysisStore.getState(),sketch=()=>useSketchStore.getState(),app=()=>useAppStore.getState();
function load(text=raw,scope='FULL_MODEL',axis='Z'){
 app().setProjectFrame({upAxis:axis,lengthUnit:'mm'});assert.ok(sketch().applySourceImport(prepareSourceImport('uxml',text,{verticalAxis:axis})));
 if(scope==='CONNECTED_SELECTION')sketch().setSelectedNodeId('U24');
 assert.ok(pushSketchToCalc(scope));return buildCalc3DProject({...calc(),projectFrame:app().projectFrame});
}
async function assertHeld(){
 calc().runAnalysis({manual:true});assert.equal(calc().inputReceipt,null);assert.equal(calc().overallResult,null);assert.equal(calc().importPreview,true);
 await calc().runModes();assert.equal(calc().modesResult.status,'UNDEFINED');assert.ok(authoredMechanicsHolds(calc()).length);
}
test('SM01 custody: original raw source cannot be bypassed by clearing every derived support field or diagnostics',async()=>{
 const file=load();assert.equal(authoredMechanicsHolds(calc()).length,2);
 for(const mutate of [
  p=>{for(const n of Object.values(p.model.nodes))if(n.rawProperties?.sketcherSourceMeta)delete n.rawProperties.sketcherSourceMeta.uxmlSupportRecords},
  p=>{for(const n of Object.values(p.model.nodes))for(const r of n.rawProperties?.sketcherSourceMeta?.uxmlSupportRecords??[])r.declared=false},
  p=>{for(const n of Object.values(p.model.nodes))for(const r of n.rawProperties?.sketcherSourceMeta?.uxmlSupportRecords??[])r.rows=[]},
  p=>{p.model.nodes.U24.pos[0]+=20},
 ]){
  const p=structuredClone(file);mutate(p);delete p.importDiagnostics;delete p.sourceCriticalHolds;delete p.sourceCustodyWitness;
  assert.ok(calc().loadCalc3DProject(parseCalc3DProject(p)));await assertHeld();
 }
});
test('SM01 scope: archive mismatches refuse; selected source rows remain held; archive absence marked',async()=>{
 const p=load(raw,'CONNECTED_SELECTION','Y');
 const bad=structuredClone(p);bad.sourceAnalysisScope.scope='FULL_MODEL';
 assert.throws(()=>parseCalc3DProject(bad),/scope/i);
 const absent=structuredClone(p);delete absent.editableSource;delete absent.sourceCriticalHolds;delete absent.sourceCustodyWitness;delete absent.importDiagnostics;
 assert.ok(calc().loadCalc3DProject(parseCalc3DProject(absent)));await assertHeld();assert.match(authoredMechanicsHolds(calc()).join(' '),/archive is missing/);
});
test('SM01 source deletion and native-file metadata tamper fail closed across resend',async()=>{
 load();assert.ok(sketch().deleteNode('U22'));assert.ok(sketch().deleteNode('U24'));assert.ok(pushSketchToCalc());await assertHeld();
 load();const native=structuredClone(makeNativeSketch(sketch(),app().projectFrame));
 for(const n of Object.values(native.nodes))if(n.meta)delete n.meta.uxmlSupportRecords;
 native.sourceDiagnostics=[];assert.ok(sketch().applyNativeDocument(native));assert.ok(pushSketchToCalc());await assertHeld();
});
test('SM01 receipt binds source archive and source-bearing Viewer preserves exact raw',()=>{
 load();const snap=captureAnalysisInput(calc(),app().getResolvedEngineeringSettings(),1);
 const c=structuredClone(snap.input);c.archivedSourceSketch.document.sourceModel.rawText='tampered';
 assert.equal(snap.matches({...calc(),archivedSourceSketch:c.archivedSourceSketch},app().getResolvedEngineeringSettings()),false);
 const canonical=sketch().exportToCanonicalGeometry();assert.equal(canonical.editableSource.document.sourceModel.rawText,raw);
 assert.ok(sketch().importFromCanonicalGeometry(canonical));assert.equal(sketch().sourceModel.rawText,raw);
});
test('SM01 untouched BM1 and PCF unassigned supports persistently HOLD manual and modes',async()=>{
 load(bm);await assertHeld();
 const pcf='UNITS-CO-ORDS MM\nUNITS-BORE MM\nPIPELINE-REFERENCE SM01\nPIPE\n    END-POINT 0 0 0 100\n    END-POINT 1000 0 0 100\nSUPPORT\n    CO-ORDS 1000 0 0\n    SKEY GUIDE\n';
 assert.ok(sketch().applySourceImport(prepareSourceImport('pcf',pcf,{verticalAxis:'Z'})));assert.ok(pushSketchToCalc());await assertHeld();
});
test('SM01 valid explicitly resolved test-only WT01 source law is not blocked by custody',()=>{
 const g=fromUxmlXml(raw);g.supports.find(x=>x.componentId==='S-05').restraint.additionalRestraints[0].gap=0;
 load(toUxmlXml(g));assert.ok(sketch().updateNode('U24',{spring_N_per_mm:30,spring_preload_N:100}));
 assert.ok(pushSketchToCalc());calc().runAnalysis({manual:true});
 assert.deepEqual(authoredMechanicsHolds(calc()),[]);assert.equal(calc().inputReceipt.status,'current');
 const file=buildCalc3DProject({...calc(),projectFrame:app().projectFrame});assert.ok(calc().loadCalc3DProject(parseCalc3DProject(file)));
 assert.equal(calc().inputReceipt.status,'current');assert.ok(calc().archivedSourceSketch.document.sourceModel.rawText);
});

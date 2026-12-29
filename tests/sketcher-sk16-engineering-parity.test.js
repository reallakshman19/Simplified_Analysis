import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {previewSketchCaseProfile,commitSketchCaseProfile,validateSketchCaseProfile,sketchCaseRows} from '../src/sketcher/commands/sketchCaseProfile.js';
import {calcCaseProfile} from '../src/3d-analysis/model/sketchCaseProfile.js';
import {engineeringRows,previewEngineeringBatch,commitEngineeringBatch} from '../src/sketcher/commands/engineeringTable.js';
import {previewBulkSupportReview,commitBulkSupportReview} from '../src/sketcher/commands/bulkSupportReview.js';
import {buildSupportReview,applyReviewedSupports} from '../src/sketcher/commands/supportMapper.js';
import {prepareSourceImport} from '../src/core/geometry/adapters/prepareSourceImport.js';
import {makeNativeSketch,validateNativeSketch} from '../src/sketcher/adapters/nativeSketchFile.js';
import {exportAuthoredUxml,parseAuthoredUxml} from '../src/sketcher/adapters/exportAuthoredUxml.js';
import {buildSketchAnalysisInput} from '../src/sketcher/adapters/sketchAnalysisInput.js';
import {useSketchStore} from '../src/sketcher/SketcherStore.js';
import {useAnalysisStore} from '../src/3d-analysis/AnalysisStore.js';
const profile={install_C:30,operating_C:10,pressure_barg:12,useMemberProcess:false,occasional:true,gx:-.25,gy:0,gz:.4,elbows:'CHORDS',includeFriction:false};
const graph=()=>({nodes:{A:{pos:[0,0,0],type:'anchor'},B:{pos:[1000,0,0],type:'free'},C:{pos:[2000,0,0],type:'anchor'}},segments:[{id:'P',startNode:'A',endNode:'B',properties:{type:'PIPE',bore:100,od_mm:114.3,wall_mm:6.02,schedule:'STD',material:'A106-B',lineId:'1',operating:{designTemperature_C:77,designPressure_barg:0}}},{id:'Q',startNode:'B',endNode:'C',properties:{type:'PIPE',bore:100,od_mm:114.3,wall_mm:6.02,schedule:'STD',material:'A106-B',lineId:'2'}}],sourceModel:null,sketchCaseProfile:null,interactionMode:'edit',modelRevision:2,interactionEpoch:2,history:{past:[],future:[]}});
const frame={upAxis:'Z',lengthUnit:'mm'};
test('SK16 exact case values, signed cooling, explicit zero, OCC and no modification of defaults',()=>{
 const s=graph(),p=previewSketchCaseProfile(s,profile);assert.ok(p.ok);assert.equal(s.sketchCaseProfile,null);const t=commitSketchCaseProfile(s,p);assert.deepEqual(t.sketchCaseProfile,profile);assert.equal(t.history.past.length,1);
 const v=calcCaseProfile(profile);assert.deepEqual(v.params,{installTemp_F:86,designTemp_F:50,deltaT_F:-36});assert.deepEqual(v.loadCases.pressure,{value:12,unit:'barg'});assert.equal(v.loadCases.occasional.gx,-.25);assert.equal(v.loadCases.includeFriction,false);assert.deepEqual(sketchCaseRows(profile).map(r=>r.id),['SUS','OPE','EXP','OCC']);assert.equal(calcCaseProfile(null),null);
});
test('SK16 invalid, unsupported OPE2, stale revision/epoch, view and forged blank refuse atomically',()=>{
 const s=graph();for(const raw of [{...profile,install_C:''},{...profile,operating_C:-273.15},{...profile,pressure_barg:-1},{...profile,gx:Infinity},{...profile,occasional:'true'},{...profile,OPE2:{}},{...profile,elbows:'x'}])assert.equal(previewSketchCaseProfile(s,raw).ok,false);
 const p=previewSketchCaseProfile(s,profile);for(const diff of [{modelRevision:3},{interactionEpoch:3},{interactionMode:'view'},{sketchCaseProfile:{...profile,gx:0}}])assert.equal(commitSketchCaseProfile({...s,...diff},p),null);
 assert.throws(()=>validateSketchCaseProfile({...profile,pressure_barg:null}));assert.equal(previewSketchCaseProfile({...s,interactionMode:'view'},profile).ok,false);
});
test('SK16 working, raw source and effective global/member basis are distinct, exact section grouping',()=>{
 const s=graph();s.segments[0].properties.sourceProcess={format:'UXML',temperature_C:128,pressure_MPa:1.23456789};s.segments[0].properties.sourceBranchId='B1';
 const a=engineeringRows({...s,sketchCaseProfile:profile});assert.equal(a[0].fields.temperature_C,77);assert.equal(a[0].fields.pressure_barg,0);assert.equal(a[0].sourceProcess.temperature_C,128);assert.equal(a[0].effective.temperature_C,10);assert.equal(a[0].effective.pressure_barg,12);
 const b=engineeringRows({...s,sketchCaseProfile:{...profile,useMemberProcess:true}});assert.equal(b[0].effective.pressure_barg,1.23456789*10);assert.equal(b[1].effective.temperature_C,null);assert.match(b[1].effective.basis,/HOLD/);
 assert.deepEqual(engineeringRows(s,'sections')[0].members,['P','Q']);const before=structuredClone(s);
 const p=previewEngineeringBatch(s,{ids:['P','Q'],mode:'overwrite',source:'manual',values:{temperature_C:90}});assert.ok(p.ok);const t=commitEngineeringBatch(s,p);assert.deepEqual(t.segments[0].properties.sourceProcess,s.segments[0].properties.sourceProcess);assert.deepEqual(s,before);assert.equal(previewEngineeringBatch(s,{ids:['P','Q'],mode:'overwrite',source:'manual',values:{schedule:'STD'}}).ok,false);
});
test('SK16 native and authored UXML exact case profile, loss marker; legacy native backward compatible',()=>{
 const s={...graph(),sketchCaseProfile:profile};const doc=makeNativeSketch(s,frame);assert.deepEqual(validateNativeSketch(JSON.parse(JSON.stringify(doc))).sketchCaseProfile,profile);
 const x=exportAuthoredUxml(s,frame);assert.deepEqual(parseAuthoredUxml(x.text).native.sketchCaseProfile,profile);assert.ok(x.loss.some(l=>l.field==='caseProfile'));assert.deepEqual(validateNativeSketch(graph()).sketchCaseProfile,null);
});
test('SK16 real Sketcher and Calc stores: profile undo redo native replacement, exact case intake and staleness',()=>{
 const initial=useSketchStore.getState(),calc=useAnalysisStore.getState();try{
 useSketchStore.setState(graph());let s=useSketchStore.getState();let p=previewSketchCaseProfile(s,profile);useSketchStore.setState(commitSketchCaseProfile(s,p));s=useSketchStore.getState();
 assert.ok(s.modelRevision>p.revision);assert.deepEqual(s.sketchCaseProfile,profile);s.undo();assert.equal(useSketchStore.getState().sketchCaseProfile,null);s.redo();assert.deepEqual(useSketchStore.getState().sketchCaseProfile,profile);
 s=useSketchStore.getState();let input=buildSketchAnalysisInput(s);calc.importFromSketcher(input.nodes,input.segments,{...input.settings,deferRun:true});const c=useAnalysisStore.getState();assert.equal(c.params.installTemp_F,86);assert.equal(c.params.designTemp_F,50);assert.equal(c.params.deltaT_F,-36);assert.equal(c.loadCases.pressure.value,12);assert.equal(c.loadCases.occasional.gx,-.25);assert.equal(c.loadCases.elbows,'CHORDS');assert.equal(c.loadCases.includeFriction,false);assert.equal(c.sketcherInput.revision,s.modelRevision);
 const next=previewSketchCaseProfile(s,{...profile,pressure_barg:0});useSketchStore.setState(commitSketchCaseProfile(s,next));assert.equal(useAnalysisStore.getState().sketcherOutOfDate,true);
 const saved=makeNativeSketch(useSketchStore.getState(),frame);assert.equal(useSketchStore.getState().applyNativeDocument({...saved,sketchCaseProfile:undefined}),true);assert.equal(useSketchStore.getState().sketchCaseProfile,null);useSketchStore.getState().undo();assert.equal(useSketchStore.getState().sketchCaseProfile.pressure_barg,0);
 console.log('SK16_CASE_INTAKE',JSON.stringify({installF:c.params.installTemp_F,operateF:c.params.designTemp_F,deltaF:c.params.deltaT_F,pressure:c.loadCases.pressure,occ:c.loadCases.occasional,stale:true}));
 }finally{useSketchStore.setState(initial,true);useAnalysisStore.setState(calc,true);}
});
const bm=()=>({...prepareSourceImport('uxml',readFileSync(new URL('./fixtures/uxml/lfea-bm1-drawing.uxml',import.meta.url),'utf8')),interactionMode:'edit',modelRevision:1,interactionEpoch:1,history:{past:[],future:[]}});
test('SK16 bulk support preview requires full compound station, exact acceptance, source raw remains unchanged; stale/view refusal',()=>{
 const s=bm(),rows=buildSupportReview(s),keys=rows.filter(r=>r.recordId==='S90').map(r=>r.key),s80=rows.find(r=>r.recordId==='S80');assert.equal(keys.length,2);
 assert.equal(previewBulkSupportReview(s,[keys[0]],'accept','Z').ok,false);
 const before=JSON.stringify(s.sourceModel.records),p=previewBulkSupportReview(s,[...keys,s80.key],'accept','Z');assert.ok(p.ok,p.error);assert.deepEqual(p.changes.map(c=>[c.recordId,c.rowIndex,c.action]),[['S90',0,'accept'],['S90',1,'accept'],['S80',0,'accept']]);const t=commitBulkSupportReview(s,p,'Z');assert.ok(t);assert.equal(t.history.past.length,1);assert.equal(JSON.stringify(t.sourceModel.records),before);assert.equal(applyReviewedSupports({...s,...t},'Z').projected.length,2);
 assert.equal(commitBulkSupportReview({...s,modelRevision:2},p,'Z'),null);assert.equal(commitBulkSupportReview(s,p,'Y'),null);assert.equal(commitBulkSupportReview({...s,interactionMode:'view'},p,'Z'),null);
 const leaves=previewBulkSupportReview(s,keys,'leave','Z');assert.ok(leaves.ok);assert.equal(applyReviewedSupports({...s,...commitBulkSupportReview(s,leaves,'Z')},'Z').projected.length,0);
 console.log('SK16_BULK_SUPPORT',JSON.stringify({reviewed:p.changes.length,projectedStations:2,compoundPartialRefused:true,sourceUnchanged:true,leaveNoTransfer:true}));
});
test('SK16 fill from exact reviewed working row, source provenance, explicit zero, incompatible section/line and unknown refuse',()=>{
 const s=graph(),before=structuredClone(s);const r={ids:['Q'],source:'row',sourceId:'P',mode:'fill',values:{temperature_C:'',pressure_barg:''}};
 const p=previewEngineeringBatch(s,r);assert.ok(p.ok,p.errors);const tx=commitEngineeringBatch(s,p);assert.equal(tx.segments[1].properties.operating.designTemperature_C,77);assert.equal(tx.segments[1].properties.operating.designPressure_barg,0);assert.deepEqual(tx.segments[1].properties.engineeringTableProvenance.pressure_barg,{basis:'REVIEWED_WORKING_ROW',sourceMemberId:'P',pressureBasis:'gauge'});assert.deepEqual(s,before);
 assert.equal(previewEngineeringBatch(s,{...r,values:{insulation_mm:''}}).ok,false);
 const changed=structuredClone(s);changed.segments[1].properties.wall_mm=8;assert.equal(previewEngineeringBatch(changed,r).ok,false);assert.equal(commitEngineeringBatch({...s,segments:changed.segments},p),null);
});

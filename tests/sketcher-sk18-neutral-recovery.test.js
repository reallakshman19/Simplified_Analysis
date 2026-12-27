import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {makeNativeSketch,validateNativeSketch} from '../src/sketcher/adapters/nativeSketchFile.js';
import {saveRecovery,readRecovery,recoveryDirty,RECOVERY_KEY,REPLACEMENT_KEY} from '../src/sketcher/adapters/recoveryCheckpoint.js';
import {replacementWitness,matchesReplacement,reviewReplacement,markPortableSaved,portableDirty} from '../src/sketcher/adapters/replacementProtection.js';
import {pcfxExchangeManifest,readPCFXExchange} from '../src/sketcher/adapters/neutralExchange.js';
import {exportSketchGraphToPCFX,importPCFXToSketchGraph} from '../src/core/pcfx/pcfxRoundtripAdapter.js';
import {exportAuthoredUxml,parseAuthoredUxml} from '../src/sketcher/adapters/exportAuthoredUxml.js';
import {prepareSourceImport} from '../src/core/geometry/adapters/prepareSourceImport.js';
import {buildSketchAnalysisInput} from '../src/sketcher/adapters/sketchAnalysisInput.js';
import {authoredMechanicsHolds} from '../src/3d-analysis/store/authoredMechanicsHold.js';
import {useSketchStore} from '../src/sketcher/SketcherStore.js';import {useAppStore} from '../src/store/appStore.js';
const frame={upAxis:'Z',lengthUnit:'mm'},other={upAxis:'Y',lengthUnit:'in'};
const profile={install_C:30,operating_C:10,pressure_barg:12,useMemberProcess:false,occasional:true,gx:-.25,gy:0,gz:.4,elbows:'CHORDS',includeFriction:false};
const graph=()=>({nodes:{A:{pos:[0,0,0],type:'anchor'},B:{pos:[3000,0,0],type:'anchor'}},segments:[{id:'P',startNode:'A',endNode:'B',properties:{type:'PIPE',bore:100,od_mm:114.3,wall_mm:6.02,material:'A106-B',operating:{designTemperature_C:77,designPressure_barg:0},componentWeight_kg:12,fluidDensity_kg_m3:1000,insulationThickness_mm:40}}],sourceModel:null,sketchCaseProfile:profile,workingPlane:'XY',workingElevation:0,designTemperature:50,gridSize:100,snapToGrid:true,routeBore:100,historyLimit:null,lastImportDiagnostics:[],lastImportLossContract:[],interactionMode:'edit',modelRevision:4,interactionEpoch:1,history:{past:[],future:[]}});
function storage(){const map=new Map();return{map,getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v)};}
test('SK18 content dirty check not revision, exact metadata/frame/drafting prefs, checkpoint corruption/quota preserves older copy',()=>{
 const s=graph(),db=storage(),p=saveRecovery(db,s,frame,'2026-12-27T14:00:00Z');assert.deepEqual(readRecovery(db),p);
 assert.equal(recoveryDirty({...s,modelRevision:999},frame,p),false);
 for(const changed of [{workingElevation:100},{gridSize:200},{sketchCaseProfile:{...profile,pressure_barg:0}},{lastImportLossContract:[{code:'x'}]}])assert.equal(recoveryDirty({...s,...changed},frame,p),true);
 assert.equal(recoveryDirty(s,other,p),true);const before=db.getItem(RECOVERY_KEY);assert.throws(()=>saveRecovery({...db,setItem:()=>{throw Error('quota');}},s,frame));assert.equal(db.getItem(RECOVERY_KEY),before);db.setItem(RECOVERY_KEY,'{"schema":"bad"}');assert.throws(()=>readRecovery(db));
});
test('SK18 cancel, exact separate pre-replacement checkpoint and explicit quota refusal / override',()=>{
 const s=graph(),db=storage();saveRecovery(db,{...s,gridSize:300},frame);const manual=db.getItem(RECOVERY_KEY),old=structuredClone(s);
 assert.equal(reviewReplacement(s,frame,'fixture',{confirm:()=>false,storage:db}).ok,false);assert.equal(db.getItem(REPLACEMENT_KEY),null);assert.deepEqual(s,old);
 const decision=reviewReplacement(s,frame,'fixture',{confirm:()=>true,storage:db});assert.equal(decision.backup,'local');assert.equal(db.getItem(RECOVERY_KEY),manual);assert.deepEqual(readRecovery(db,REPLACEMENT_KEY).document,makeNativeSketch(s,frame));
 const prompts=[];const denied=reviewReplacement(s,frame,'fixture',{confirm:m=>(prompts.push(m),prompts.length===1),storage:{setItem(){throw Error('quota');}}});assert.equal(denied.ok,false);assert.match(prompts[1],/Undo only/);
 const allowed=reviewReplacement(s,frame,'fixture',{confirm:()=>true,storage:{setItem(){throw Error('quota');}}});assert.equal(allowed.backup,'undo-only');
 markPortableSaved(s,frame);assert.equal(portableDirty({...s,modelRevision:100},frame),false);assert.equal(portableDirty({...s,routeBore:200},frame),true);
});
test('SK18 all preview witnesses invalidate on frame, epoch, case, diagnostics, geometry and prefs; no mutation on stale',()=>{
 const s=graph(),w=replacementWitness(s,frame,null);assert.ok(matchesReplacement(w,s,frame,null));
 for(const diff of [{interactionEpoch:2},{interactionMode:'view'},{modelRevision:5},{workingElevation:25},{routeBore:200},{nodes:{...s.nodes}},{lastImportLossContract:[{}]},{sketchCaseProfile:{...profile,gz:0}}])assert.equal(matchesReplacement(w,{...s,...diff},frame,null),false);
 assert.equal(matchesReplacement(w,s,other,null),false);assert.equal(matchesReplacement(w,s,frame,{}),false);
});
test('SK18 native replacement Undo/Redo restores exact frame, source, case, diagnostics and preferences',()=>{
 const initial=useSketchStore.getState(),app=useAppStore.getState(),s=graph();
 try{useAppStore.getState().setProjectFrame(other);useSketchStore.setState(s);const old=makeNativeSketch(useSketchStore.getState(),other);
 const newdoc={...old,projectFrame:frame,gridSize:200,draftingPreferences:{...old.draftingPreferences,gridSize:200},sketchCaseProfile:{...profile,pressure_barg:0}};
 assert.ok(useSketchStore.getState().applyNativeDocument(newdoc));assert.deepEqual(useAppStore.getState().projectFrame,frame);
 useSketchStore.getState().undo();assert.deepEqual(useAppStore.getState().projectFrame,other);assert.equal(recoveryDirty(useSketchStore.getState(),other,{document:old}),false);
 useSketchStore.getState().redo();assert.deepEqual(useAppStore.getState().projectFrame,frame);assert.equal(useSketchStore.getState().gridSize,200);assert.equal(useSketchStore.getState().sketchCaseProfile.pressure_barg,0);
 }finally{useSketchStore.setState(initial,true);useAppStore.getState().setProjectFrame(app.projectFrame);}
});
const pcfx=s=>pcfxExchangeManifest(s,other,exportSketchGraphToPCFX(s));
test('SK18 PCFX frame and physical data exact, case loss persists as explicit mechanical HOLD through native recovery and Calc input',()=>{
 const s=graph(),x=pcfx(s);assert.ok(x.lossContract.some(l=>l.code==='SKETCHER_CASE_PROFILE_NOT_EXCHANGED'));assert.throws(()=>validateNativeSketch(x),/Import PCFX/);assert.deepEqual(x.project.sketcherProjectFrame,other);
 const r=readPCFXExchange(x,importPCFXToSketchGraph(JSON.parse(JSON.stringify(x))));assert.ok(r.ok);assert.deepEqual(r.projectFrame,other);assert.deepEqual(r.nodes.A.pos,s.nodes.A.pos);
 for(const [k,v] of Object.entries(s.segments[0].properties))assert.deepEqual(r.segments[0].properties[k],v);
 assert.match(r.segments[0].properties.neutralExchangeHold,/case settings/);
 const native=makeNativeSketch({...s,segments:r.segments,nodes:r.nodes,sketchCaseProfile:null,lastImportLossContract:r.lossContract},other);validateNativeSketch(JSON.parse(JSON.stringify(native)));assert.equal(native.sourceLossContract.length,x.lossContract.length);
 const input=buildSketchAnalysisInput({...s,nodes:r.nodes,segments:r.segments,sketchCaseProfile:null});assert.equal(input.settings.deferRun,true);assert.ok(input.settings.sourceDiagnostics.some(d=>d.code==='ANALYSIS_NEUTRAL_EXCHANGE_HOLD'));
 assert.equal(authoredMechanicsHolds({segments:[{id:'P',rawProperties:r.segments[0].properties}],nodes:{},importDiagnostics:[]}).length,1);
 const plain=pcfx({...s,sketchCaseProfile:null});const control=readPCFXExchange(plain,importPCFXToSketchGraph(plain));assert.equal(control.segments[0].properties.neutralExchangeHold,undefined);
 assert.equal(readPCFXExchange({...plain,project:{sketcherProjectFrame:{upAxis:'Q',lengthUnit:'mm'}}},importPCFXToSketchGraph(plain)).ok,false);
});
test('SK18 real BM1 original source custody cannot silently survive PCFX, even with stripped manifest; native raw and reviewed case exact',()=>{
 const imported=prepareSourceImport('uxml',readFileSync(new URL('./fixtures/uxml/lfea-bm1-drawing.uxml',import.meta.url),'utf8'));const s={...graph(),...imported};
 const x=pcfx(s),loss=x.lossContract.find(l=>l.code==='SKETCHER_SOURCE_CUSTODY_NOT_EXCHANGED');assert.ok(loss);assert.equal(loss.data.records,s.sourceModel.records.length);
 const r=readPCFXExchange(x,importPCFXToSketchGraph(x));assert.ok(r.ok);assert.equal(r.segments.filter(m=>m.properties.neutralExchangeHold).length,r.segments.length);
 const stripped={...x,lossContract:[],diagnostics:[]},u=readPCFXExchange(stripped,importPCFXToSketchGraph(stripped));assert.ok(u.ok);assert.equal(u.segments.filter(m=>m.properties.neutralExchangeHold).length,u.segments.length);
 const native=makeNativeSketch(s,frame);const reopened=JSON.parse(JSON.stringify(native));assert.equal(JSON.stringify(reopened.sourceModel),JSON.stringify(native.sourceModel));assert.deepEqual(reopened.sketchCaseProfile,profile);
 console.log('SK18_BM1',JSON.stringify({sourceRecords:loss.data.records,segments:r.segments.length,held:r.segments.length,loss:x.lossContract.map(l=>l.code)}));
});
test('SK18 authored UXML own physical properties exact including reviewed case; neutral HOLD survives extension and audit',()=>{
 const s=graph(),u=exportAuthoredUxml(s,frame),r=parseAuthoredUxml(u.text);assert.deepEqual(r.native.nodes,s.nodes);assert.deepEqual(r.native.segments,s.segments);assert.deepEqual(r.native.sketchCaseProfile,profile);assert.ok(r.loss.some(l=>l.field==='caseProfile'));
 const held={...s,segments:s.segments.map(m=>({...m,properties:{...m.properties,neutralExchangeHold:'case metadata missing'}}))};const h=exportAuthoredUxml(held,frame);assert.ok(h.loss.some(l=>l.field==='neutralExchangeHold'));assert.equal(parseAuthoredUxml(h.text).native.segments[0].properties.neutralExchangeHold,'case metadata missing');
});

test('SK18 v2 tee arm physical metadata, branch section and exact legacy reopen; malformed v2 arm section rejected',async()=>{
 const {authorWt01}=await import('./helpers/authorWt01.js'),{authoredUxmlGraph,AUTHORED_LEGACY_SCHEMA}=await import('../src/sketcher/adapters/exportAuthoredUxml.js'),{toUxmlXml}=await import('../src/core/pcd/pcdApi.js');
 const s=authorWt01(2),x=exportAuthoredUxml(s,frame),tees=x.graph.components.filter(c=>c.type==='TEE');
 assert.deepEqual(tees.map(c=>[c.derived.engineeringGeometry.branchOdMm,c.derived.engineeringGeometry.branchWallThicknessMm]),[[336.6,14.22],[228.6,12.04]]);
 for(const c of tees)assert.deepEqual(Object.keys(c.derived.pipeToolsTeePortProperties).sort(),['BP','EP1','EP2']);
 const legacy=toUxmlXml(authoredUxmlGraph(s,frame,{schema:AUTHORED_LEGACY_SCHEMA}));assert.deepEqual(prepareSourceImport('uxml',legacy).segments,JSON.parse(JSON.stringify(s.segments)));
 const tampered=structuredClone(x.graph);tampered.components.find(c=>c.type==='TEE').derived.engineeringGeometry.branchOdMm=999;assert.throws(()=>parseAuthoredUxml(toUxmlXml(tampered)),/witness mismatch/);
 const broken={...s,segments:s.segments.map(m=>m.id===s.segments.find(m=>m.properties?.cataloguePortRole==='branch').id?{...m,properties:{...m.properties,wall_mm:0,pipe:{...m.properties.pipe,wall_mm:0}}}:m)};assert.throws(()=>exportAuthoredUxml(broken,frame),/explicit reducing\/equal tee arm section/);
});

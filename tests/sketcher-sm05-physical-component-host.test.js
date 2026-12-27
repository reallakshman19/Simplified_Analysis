import test from 'node:test';
import assert from 'node:assert/strict';
import {Worker} from 'node:worker_threads';
import {readFileSync} from 'node:fs';
import {useAnalysisStore} from '../src/3d-analysis/AnalysisStore.js';
import {buildSketchAnalysisInput} from '../src/sketcher/adapters/sketchAnalysisInput.js';
import {prepareSourceImport} from '../src/core/geometry/adapters/prepareSourceImport.js';
import {runPtsCalcPhysicalComponents} from '../src/3d-analysis/run/ptsCalcPhysicalComponents.js';
import {runTaskInline} from '../src/3d-analysis/run/tasks.js';
import {authoredStraightPressure,authoredTeeLegs,pressureOptions,teeOptions} from './fixtures/sm05/authoredComponents.js';
const workerFactory=()=>{const w=new Worker(new URL('./fixtures/pts-iso3d/workerHarness.mjs',import.meta.url));return {set onmessage(fn){w.on('message',data=>fn({data}));},set onerror(fn){w.on('error',fn);},postMessage:v=>w.postMessage(v),terminate:()=>w.terminate()};};
function importDoc(doc){
 const input=buildSketchAnalysisInput({...doc,modelRevision:doc.savedModelRevision,designTemperature:21},'FULL_MODEL',{verticalAxis:'Z'});
 useAnalysisStore.getState().importFromSketcher(input.nodes,input.segments,{...input.settings,archivedSourceSketch:{scope:'FULL_MODEL',document:doc}});return useAnalysisStore.getState();
}
const near=(a,b,t=1e-7)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<=Math.max(t,Math.abs(b)*1e-8),a+' != '+b);
for(const [fixture,opts] of [[authoredStraightPressure,pressureOptions],[authoredTeeLegs,teeOptions]])test('SM05 actual authored archive host and application Worker: '+opts().family,async()=>{
 const doc=fixture(),s=importDoc(doc),initial=[s.inputReceipt,s.overallResult,s.calcMethod,s.supportLoadMethod],r=await runPtsCalcPhysicalComponents({readState:useAnalysisStore.getState,options:opts(),workerFactory});
 assert.equal(r.status,'CALCULATED',JSON.stringify(r.diagnostics));assert.equal(r.receipt.scopeBinding,'HOST_CHECKED_AUTHORED_PHYSICAL_COMPONENTS');assert.match(r.receipt.archiveSha256,/^[0-9a-f]{64}$/);assert.equal(r.receipt.portWitness.length,doc.segments.length);
 const p=r.physical,D=114.3,d=D-2*6.02,A=Math.PI*(D*D-d*d)/4,I=Math.PI*(D**4-d**4)/64,E=200000,G=E/2.6;
 if(opts().family==='STRAIGHT_TERMINAL_PRESSURE'){
  const F=2*Math.PI*d*d/4;near(p.nodeResults.A.reaction[0],-F);near(p.nodeResults.B.displacement[0],F/A/E*(1-2*.3)*2000);assert.equal(p.pressureThrusts.length,1);near(p.pressureThrusts[0].forceN[0],F);
 }else{
  [0,0,1000,800000,-1000000,0].forEach((x,i)=>near(p.nodeResults.A.reaction[i],x,1e-4));near(p.totalMassKg,A*2500*7850e-9);near(p.nodeResults.B.displacement[2],-1000*(1000**3/(3*E*I)+1000*800**2/(G*2*I)+800**3/(3*E*I)));
 }
 const l=useAnalysisStore.getState();assert.deepEqual([l.inputReceipt,l.overallResult,l.calcMethod,l.supportLoadMethod],initial);
});
test('SM05 host exact archive and current physical inputs cannot be bypassed',async()=>{
 const state=importDoc(authoredStraightPressure());
 for(const s of [
  {...state,archivedSourceSketch:null},{...state,sourceArchiveRequired:true},{...state,sourceCustodyWitness:{scope:'FULL_MODEL'}},{...state,sketcherOutOfDate:true},
  {...state,nodes:{...state.nodes,B:{...state.nodes.B,pos:[2001,0,0]}}},
  {...state,segments:[{...state.segments[0],id:'another'}]},
  {...state,segments:[{...state.segments[0],pipe:{...state.segments[0].pipe,wall_mm:8}}]},
  {...state,segments:[{...state.segments[0],componentWeight_kg:20}]},
  {...state,archivedSourceSketch:{...state.archivedSourceSketch,scope:'CONNECTED_SELECTION'}},
  {...state,archivedSourceSketch:{...state.archivedSourceSketch,document:{...state.archivedSourceSketch.document,segments:state.archivedSourceSketch.document.segments.map(m=>({...m,properties:{...m.properties,massScope:'OWNER',massKgPerM:12}}))}}}
 ]){
  let invoked=false;const r=await runPtsCalcPhysicalComponents({readState:()=>s,options:pressureOptions(),run:()=>{invoked=true;throw Error('must not execute');}});assert.equal(r.status,'NOT_QUALIFIED',JSON.stringify(r));assert.equal(r.physical,null);assert.equal(invoked,false);
 }
 for(const [family,expected] of [['CONCENTRIC_REDUCER',/outlet annulus/],['RIGID_OWNER_MASS_CHAIN',/owner COG/]]){const r=await runPtsCalcPhysicalComponents({readState:()=>state,options:{...pressureOptions(),family},run:()=>{throw Error('do not run');}});assert.equal(r.status,'NOT_QUALIFIED');assert.match(r.diagnostics[0].message,expected);}
});
test('SM05 archive-only mutation and wrong worker digest cannot publish',async()=>{
 let state=importDoc(authoredStraightPressure());
 let r=await runPtsCalcPhysicalComponents({readState:()=>state,options:pressureOptions(),run:async(t,q)=>{const out=await runTaskInline(t,q);state={...state,archivedSourceSketch:{...state.archivedSourceSketch,document:{...state.archivedSourceSketch.document,workingElevation:42}}};return out;}});
 assert.equal(r.status,'STALE');assert.equal(r.physical,null);
 state=importDoc(authoredStraightPressure());
 r=await runPtsCalcPhysicalComponents({readState:()=>state,options:pressureOptions(),run:async(t,q)=>{q.case.pressure.internalMPa=4;return runTaskInline(t,q);}});
 assert.equal(r.status,'NOT_QUALIFIED');assert.equal(r.physical,null);
});
for(const [format,path] of [['uxml','./fixtures/uxml/editor-wt01-c2.uxml'],['staged','../benchmarks/ATTRIBUTE-AML_ASIM-1835_managed_stage_enriched_stage.json']])test('SM05 imported source cannot reach broader component worker: '+format,async()=>{
 const source=prepareSourceImport(format,readFileSync(new URL(path,import.meta.url),'utf8'),{verticalAxis:'Z'}),inp=buildSketchAnalysisInput(source);
 useAnalysisStore.getState().importFromSketcher(inp.nodes,inp.segments,{...inp.settings,deferRun:true});
 let invoked=false;const out=await runPtsCalcPhysicalComponents({readState:useAnalysisStore.getState,options:pressureOptions(),run:()=>{invoked=true;throw Error('must not execute');}});
 assert.equal(out.status,'NOT_QUALIFIED');assert.equal(out.physical,null);assert.equal(invoked,false);
});
test('SM05 exact authored handoff falsifiers: outlet annulus is not projected; catalogue weight is not owner COG/rigid authority',async()=>{
 const reducer=authoredStraightPressure(),m=reducer.segments[0];m.type=m.properties.type='REDUCER';m.properties.reducerOutlet={od_mm:88.9,wall_mm:5.49};
 let state=importDoc(reducer);
 assert.deepEqual(state.segments[0].rawProperties.reducerOutlet,{od_mm:88.9,wall_mm:5.49});assert.equal(state.segments[0].reducerOutlet,undefined);
 let result=await runPtsCalcPhysicalComponents({readState:()=>state,options:{...pressureOptions(),family:'CONCENTRIC_REDUCER'},run:()=>{throw Error('must not execute');}});
 assert.equal(result.status,'NOT_QUALIFIED');assert.match(result.diagnostics[0].message,/outlet annulus/);
 const rigid=authoredStraightPressure(),pipe=rigid.segments[0];
 rigid.nodes.J={pos:[1000,0,0],type:'free',supportType:'free'};rigid.nodes.K={pos:[1500,0,0],type:'free',supportType:'free'};pipe.endNode='J';
 for(const [id,type,a,b,weight] of [['V','VALVE','J','K',40],['F','FLANGE','K','B',10]])rigid.segments.push({id,startNode:a,endNode:b,type,properties:{...structuredClone(pipe.properties),type,componentWeight_kg:weight,componentType:type==='VALVE'?'VALVE_GATE':'FLANGE_WN',cataloguePorts:[{nodeId:a,role:'start'},{nodeId:b,role:'end'}]}});
 state=importDoc(rigid);
 for(const [id,weight] of [['V',40],['F',10]]){const live=state.segments.find(x=>x.id===id);assert.equal(live.componentWeight_kg,weight);assert.notEqual(live.rigid,true);assert.equal(live.rawProperties.massCenterOffsetMm,undefined);}
 result=await runPtsCalcPhysicalComponents({readState:()=>state,options:{...pressureOptions(),family:'RIGID_OWNER_MASS_CHAIN'},run:()=>{throw Error('must not execute');}});
 assert.equal(result.status,'NOT_QUALIFIED');assert.match(result.diagnostics[0].message,/owner COG/);
});

import test from 'node:test';import assert from 'node:assert/strict';
import {useSketchStore} from '../src/sketcher/SketcherStore.js';import {useAnalysisStore} from '../src/3d-analysis/AnalysisStore.js';
import {lastBackgroundRun,lastCodeStressRun} from '../src/3d-analysis/store/runAnalysis.js';
import {pushSketchToCalc} from '../src/sketcher/adapters/pushSketchToCalc.js';
import {projectCaseResults,displacedChords,ratioColor} from '../src/sketcher/adapters/sketchCaseResults.js';
const p={type:'PIPE',od_mm:114.3,wall_mm:6.02,material:'A106-B',bore:100,operating:{designTemperature_C:100,designPressure_barg:1}};
const fixture=()=>({version:1,projectFrame:{upAxis:'Z',lengthUnit:'mm'},nodes:{A:{pos:[0,0,0],type:'anchor'},B:{pos:[3000,0,0],type:'free'},C:{pos:[3000,3000,0],type:'anchor'}},segments:[{id:'P',startNode:'A',endNode:'B',properties:p},{id:'Q',startNode:'B',endNode:'C',properties:p}],sourceModel:null});
async function setup(){
 assert.ok(useSketchStore.getState().applyNativeDocument(fixture()));useAnalysisStore.setState({calcMethod:'CODE_PCD',supportLoadMethod:'LOAD_CASES_PCD'});
 assert.ok(pushSketchToCalc());await lastBackgroundRun();await lastCodeStressRun();
 return [useSketchStore.getState(),useAnalysisStore.getState()];
}
test('actual PCD case results exact stress categories and station, load sign, signed node translations',async()=>{
 const [s,c]=await setup();assert.equal(c.codeStress.status,'done');assert.equal(c.supportLoads.loadCases.status,'CALCULATED');
 for(const caseId of ['SUS','EXP']){
  const r=projectCaseResults(s,c,{mode:'stress',caseId});assert.equal(r.status,'CURRENT_CASE_RESULTS');assert.equal(r.rows.length,2);
  const original=c.codeStress.code.find(x=>x.id===caseId);
  for(const row of r.rows){const raw=original.rows.find(x=>x.segmentId===row.id);assert.equal(row.ratio,raw.ratio);assert.equal(row.stress_MPa,raw.stress_MPa);assert.equal(row.station_mm,raw.position_mm);assert.equal(row.meshMemberId,raw.meshMemberId);}
 }
 for(const caseId of ['SUS','OPE']){
  const raw=c.supportLoads.loadCases.cases.find(x=>x.id===caseId);
  const r=projectCaseResults(s,c,{mode:'support',caseId,convention:'reaction'}),action=projectCaseResults(s,c,{mode:'support',caseId,convention:'action'});
  assert.equal(r.status,'CURRENT_CASE_RESULTS');assert.equal(r.rows.length,2);
  for(const row of r.rows){const expected=raw.rows.find(x=>x.nodeId===row.id);assert.equal(row.supportId,expected.supportId);assert.deepEqual(row.force,Object.values(expected.F_N));assert.deepEqual(row.moment,Object.values(expected.M_Nm));assert.deepEqual(action.rows.find(x=>x.id===row.id).force,row.force.map(v=>v===0?0:-v));}
  const moves=projectCaseResults(s,c,{mode:'movement',caseId});assert.equal(moves.status,'CURRENT_CASE_RESULTS');assert.equal(moves.rows.length,3);
  for(const row of moves.rows){const d=raw.nodeDisplacements[row.id];assert.deepEqual(row.delta,[d.dx_mm,d.dy_mm,d.dz_mm]);}
  assert.equal(displacedChords(s.segments,moves.rows,10).length,2);
 }
 assert.equal(projectCaseResults(s,c,{mode:'stress',caseId:'OPE'}).status,'CASE_UNAVAILABLE');
 assert.equal(projectCaseResults(s,c,{mode:'movement',caseId:'EXP'}).status,'CASE_UNAVAILABLE');
 assert.equal(projectCaseResults(s,c,{mode:'support',caseId:'OCC'}).status,'CASE_UNAVAILABLE');
});
test('case mismatch, pending, duplicate and missing never substitute; changed method and stale withheld',async()=>{
 const [s,c]=await setup(),p=(calc,mode='support',caseId='OPE')=>projectCaseResults(s,calc,{mode,caseId});
 const cases=c.supportLoads.loadCases.cases;
 const setCases=cs=>({...c,supportLoads:{...c.supportLoads,loadCases:{...c.supportLoads.loadCases,cases:cs}}});
 const ope=cases.find(x=>x.id==='OPE');
 assert.equal(p(setCases(cases.filter(x=>x.id!=='OPE'))).status,'CASE_UNAVAILABLE');
 assert.equal(p(setCases([...cases,ope])).status,'CASE_UNAVAILABLE');
 assert.equal(p(setCases(cases.map(x=>x.id==='OPE'?{...x,contactConverged:false}:x))).status,'CASE_UNAVAILABLE');
 assert.equal(p({...c,supportLoads:{...c.supportLoads,pending:true}}).status,'CASE_UNAVAILABLE');
 const duplicate=p(setCases(cases.map(x=>x.id==='OPE'?{...x,rows:[...x.rows,x.rows[0]]}:x)));assert.equal(duplicate.rows.length,1);
 const missing=p(setCases(cases.map(x=>x.id==='OPE'?{...x,rows:x.rows.map(r=>({...r,F_N:{X:r.F_N.X,Z:r.F_N.Z}}))}:x)));
 assert.ok(missing.rows.every(r=>r.status==='NOT_ASSESSED'&&r.force[1]===null));
 assert.equal(p({...c,supportLoadMethod:'EQUAL_SHARE'}).status,'CALC_ONLY_INPUT_CHANGED');
 assert.equal(p({...c,inputReceipt:{...c.inputReceipt,status:'stale'}}).rows.length,0);
 useSketchStore.getState().updateNode('B',{pos:[3100,0,0]});
 assert.equal(projectCaseResults(useSketchStore.getState(),useAnalysisStore.getState(),{mode:'movement',caseId:'OPE'}).rows.length,0);
});
test('unknown ratio is grey; no chord without both exact endpoints',()=>{
 assert.equal(ratioColor(null),'#64748b');assert.equal(ratioColor(1.001),'#ef4444');assert.notEqual(ratioColor(1),'#ef4444');
 assert.deepEqual(displacedChords(fixture().segments,[{id:'A',anchor:[0,0,0],delta:[1,2,3],status:'CALCULATED'}]),[]);
});
import * as THREE from 'three';
import {createCurrentViewSvg} from '../src/sketcher/svg/currentViewVector.js';
test('actual current native Calc support and movement lines exported, revised result withheld',async()=>{
 const [s,c]=await setup(),cam=new THREE.OrthographicCamera(-6000,6000,4500,-4500,.1,50000);
 cam.position.set(1500,1500,10000);cam.lookAt(1500,1500,0);cam.updateMatrixWorld();const camera={matrix:new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse).toArray(),width:800,height:600,view:'XY'};
 for(const [mode,lines] of [['support',6],['movement',2],['stress',2]]){const r=createCurrentViewSvg(s,s,camera,{calc:c,resultView:{mode,caseId:mode==='stress'?'SUS':'OPE',convention:'reaction',scale:1}});assert.equal(r.summary.overlay.status,'CURRENT_CASE_RESULTS');assert.equal(r.summary.overlay.lines,lines);assert.equal((r.svg.match(/data-result-id=/g)??[]).length,lines);}
 const stale=createCurrentViewSvg({...s,modelRevision:s.modelRevision+1},s,camera,{calc:c,resultView:{mode:'support',caseId:'OPE'}});assert.equal(stale.summary.overlay.lines,0);assert.equal(stale.summary.overlay.status,'STALE_OR_HELD');
});
import {reviewElbowPeaks} from '../src/sketcher/review/sketchReview.js';
test('actual settled PCD corner solved stations locate original node, stale receipt refuses',async()=>{
 const [s,c]=await setup(),r=reviewElbowPeaks(s,c,'OPE','elbow');
 const b=r.rows.find(x=>x.nodeId==='B');assert.ok(b,JSON.stringify(r));assert.equal(b.stations,19);assert.equal(b.values.length,19);assert.equal(b.basis,'Solved stations');assert.match(b.detail,/Native assumed LR corner/);
 const raw=c.supportLoads.loadCases.cases.find(x=>x.id==='OPE').reviewArcStations.rows.find(x=>x.cornerId==='B');
 for(const [i,v] of b.values.entries())assert.deepEqual(v.vector,raw.stations[i].displacement.slice(0,3));
 assert.equal(reviewElbowPeaks({...s,modelRevision:s.modelRevision+1},c,'OPE','elbow').status,'NOT_ASSESSED');
});
test('tampered recovered arc location withheld; source explicit chord is not mislabeled as an interior solve',async()=>{
 const [s,c]=await setup(),q={...c,supportLoads:structuredClone(c.supportLoads)},arc=q.supportLoads.loadCases.cases.find(x=>x.id==='OPE').reviewArcStations.rows[0];arc.stations[7].point[0]+=.1;
 assert.equal(reviewElbowPeaks(s,q,'OPE','elbow').rows.some(x=>x.nodeId==='B'),false);
});
import {clashRequest} from '../src/sketcher/review/sketchReview.js';
import {runClashReview} from '../src/sketcher/review/clashReview.js';
test('schematic cut-back pipes do not masquerade as physical deformed geometry',async()=>{
 const [s,c]=await setup();
 const r=runClashReview(clashRequest(s,c,{caseId:'OPE',clearanceMm:0,allowBare:true}));assert.equal(r.drawn.checked,2);assert.equal(r.deformed.checked,0);assert.ok(r.deformed.uncovered.every(x=>x.reason.includes('cut back')));
});
test('overlay metadata distinguishes total committed lines from visible clipped lines',async()=>{
 const [s,c]=await setup(),cam=new THREE.OrthographicCamera(-100,100,100,-100,.1,50000);cam.position.set(0,0,10000);cam.lookAt(0,0,0);cam.updateMatrixWorld();
 const r=createCurrentViewSvg(s,s,{matrix:new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse).toArray(),width:400,height:400,view:'XY'},{calc:c,resultView:{mode:'support',caseId:'OPE',convention:'action'}});
 assert.equal(r.summary.overlay.totalLines,6);assert.ok(r.summary.overlay.lines>0&&r.summary.overlay.lines<6);assert.equal(r.summary.overlay.clippedLines,6-r.summary.overlay.lines);
});
import {createNativePeakFocus,currentNativePeakFocus} from '../src/sketcher/review/nativePeakFocus.js';
test('actual native planar/normal peak marker uses exact solved elbow station and current receipt, stale/forged withheld',async()=>{
 const [s,c]=await setup(),r=reviewElbowPeaks(s,c,'OPE','elbow'),b=r.rows.find(x=>x.nodeId==='B'),raw=c.supportLoads.loadCases.cases.find(x=>x.id==='OPE').reviewArcStations.rows.find(x=>x.cornerId==='B');assert.ok(b);assert.equal(raw.stations.length,19);
 for(const which of ['planar','normal']){
  const marker=createNativePeakFocus(s,c,{caseId:'OPE',plane:'elbow',rowId:b.id,which,up:'Z'});assert.ok(marker,JSON.stringify(b.nativePeakMarkers));const st=raw.stations.find(v=>v.id===marker.solverNodeId);assert.ok(st);assert.deepEqual(marker.point,st.point);assert.equal(marker.stationMm,st.mm);assert.deepEqual(marker.displacement,st.displacement.slice(0,3));assert.deepEqual(marker.movedPoint,st.point.map((v,i)=>v+st.displacement[i]));assert.ok(currentNativePeakFocus(s,c,marker,'Z'));
  assert.equal(currentNativePeakFocus(s,c,{...marker,stationMm:marker.stationMm+1},'Z'),null);assert.equal(currentNativePeakFocus({...s,modelRevision:s.modelRevision+1},c,marker,'Z'),null);assert.equal(currentNativePeakFocus(s,c,marker,'Y'),null);assert.equal(currentNativePeakFocus(s,{...c,inputReceipt:{...c.inputReceipt,status:'stale'}},marker,'Z'),null);
 }
 const q={...c,supportLoads:structuredClone(c.supportLoads)};q.supportLoads.loadCases.cases.find(x=>x.id==='OPE').reviewArcStations.rows[0].stations[7].point[0]+=.1;assert.equal(createNativePeakFocus(s,q,{caseId:'OPE',plane:'elbow',rowId:b.id,which:'planar',up:'Z'}),null);
 assert.equal(createNativePeakFocus(s,c,{caseId:'EXP',plane:'elbow',rowId:b.id,which:'planar',up:'Z'}),null);
});

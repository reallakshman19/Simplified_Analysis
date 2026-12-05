import test from 'node:test';
import assert from 'node:assert/strict';
import {solveSpatialFrame} from '../src/core/solvers/frame/solveSpatialFrame.js';
import {solvePlanarFrame} from '../src/core/solvers/frame/solvePlanarFrame.js';
import {resolveNodalLoads} from '../src/core/solvers/frame/frameCommon.js';
import {inheritedValue} from '../src/core/settings/resolveFrameSettings.js';
import {solveRackLoopOrder} from '../src/core/solvers/piperack/solveRackLoopOrder.js';
import {solveEngineeringProject} from '../src/core/solvers/solveEngineeringProject.js';
import {useExtendedStore} from '../src/calc-extended/store/useExtendedStore.js';
import {usePipeRackStore} from '../src/piperack/store/usePipeRackStore.js';
import {useAppStore} from '../src/store/appStore.js';
import {exportPipeSolverProjectSnapshot,importPipeSolverProjectSnapshot} from '../src/calc-extended/project/pipeSolverProjectPersistence.js';
const close=(a,b,tol=1e-7)=>assert.ok(Math.abs(a-b)<=tol*Math.max(1,Math.abs(b)),a+' != '+b);
const fixed={x:true,y:true,z:true,rx:true,ry:true,rz:true};
const geometry={unit:'mm',nodes:[{id:'A',x:0,y:0,z:0,restraint:'ANCHOR',meta:{sketcherSupport:{restraint:fixed}}},{id:'B',x:1000,y:0,z:0,restraint:'FREE',meta:{loads:{mz:200000}}}],segments:[{id:'S',startNodeId:'A',endNodeId:'B',type:'PIPE',material:'Carbon Steel',meta:{od_mm:100,wall_mm:5,modulusMPa:200000,thermalStrain:0}}]};
const I=Math.PI/64*(100**4-90**4),theta=200000*1000/(200000*I),displacement=200000*1000**2/(2*200000*I);
test('applied moment alias matches closed-form cantilever and opposite support moment',()=>{
 for(const linearSolver of ['dense','sparse']){
  const r=solveSpatialFrame(geometry,{tInstall:70,tOperate:70,accelerationMmS2:[0,0,0],linearSolver});
  assert.equal(r.status,'CALCULATED');close(r.nodeResults.B.displacement[5],theta);close(r.nodeResults.B.displacement[1],displacement);close(r.nodeResults.A.reaction[5],-200000);
  r.globalEquilibrium.forEach(v=>close(v,0,1e-6));
 }
 const p=solvePlanarFrame(geometry,{tInstall:70,tOperate:70});assert.equal(p.status,'CALCULATED');close(p.nodeResults.B.rzRad,theta);close(p.nodeResults.B.uyMm,displacement);close(p.nodeResults.A.mzNmm,-200000);
 assert.deepEqual(resolveNodalLoads({mz:100,x:5},{rz:0,y:2}),{rz:0,x:5,y:2});
 assert.throws(()=>resolveNodalLoads({mz:100,rz:200}),/Conflicting/);
});
test('missing primary case does not mislabel the separately calculated frame',()=>{
 const r=solveEngineeringProject({geometry,frameSettings:{tOperate:70,accelerationMmS2:[0,0,0]},primaryCase:'absent'});
 assert.equal(r.primaryCase,null);assert.equal(r.frame.status,'CALCULATED');assert.ok(r.warnings.some(w=>w.includes('absent')));
});
test('rack install temperature and line override precedence',()=>{
 const lines=[{id:'A',sizeNps:8,schedule:'40',material:'Carbon Steel',tOperate:300},{id:'B',sizeNps:8,schedule:'40',material:'Carbon Steel',tOperate:300,tInstall:70}];
 const r=solveRackLoopOrder(lines,{anchorDistanceFt:200,tInstall:100,allowableStressPsi:20000,constantsSource:'project'});
 close(r.lines.find(x=>x.id==='A').deltaIn,1.59);close(r.lines.find(x=>x.id==='B').deltaIn,1.82);
});
test('explicit matching default stays explicit; zero stays zero',()=>{
 assert.equal(inheritedValue({current:300,previous:300,next:400,explicit:true}),300);
 assert.equal(inheritedValue({current:300,previous:300,next:400}),400);
 assert.equal(inheritedValue({current:0,previous:300,next:400}),0);
 assert.equal(inheritedValue({current:300,previous:300,next:400,explicit:true,force:true}),400);
});
test('legacy override provenance survives project save and reopen',()=>{
 const ext=useExtendedStore.getState(),rack=usePipeRackStore.getState(),app=useAppStore.getState();
 try{
  const defaults=app.getResolvedEngineeringSettings();useExtendedStore.getState().updateInput('tOperate',defaults.defaultOperateTemp_F);usePipeRackStore.getState().updateGlobalSetting('tInstall',defaults.defaultInstallTemp_F);
  const snap=JSON.parse(JSON.stringify(exportPipeSolverProjectSnapshot()));assert.ok(snap.extended.legacyOverrides.includes('tOperate'));assert.ok(snap.pipeRack.globalSettings.defaultOverrides.includes('tInstall'));
  const opened=importPipeSolverProjectSnapshot(snap);assert.ok(opened.ok,opened.error);
  const next={...defaults,defaultOperateTemp_F:defaults.defaultOperateTemp_F+20};
  useExtendedStore.getState().pullDefaultsSnapshot(next,{previousSnapshot:defaults});
  assert.equal(useExtendedStore.getState().inputs.tOperate,defaults.defaultOperateTemp_F);
 }finally{useAppStore.setState(app,true);useExtendedStore.setState(ext,true);usePipeRackStore.setState(rack,true);}
});

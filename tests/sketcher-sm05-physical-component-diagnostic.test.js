import test from 'node:test';
import assert from 'node:assert/strict';
import {Worker} from 'node:worker_threads';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {professionalComponentCases,expandedPhysicalCases,componentComparison} from './fixtures/sm05/pinnedProfessionalComponentReferences.js';
import {runPtsPhysicalComponents,validatePtsPhysicalComponents,PTS_PHYSICAL_COMPONENT_INPUT,PTS_PHYSICAL_COMPONENT_TASK} from '../src/core/ptsIso3d/ptsPhysicalComponents.js';
import {runInWorker} from '../src/3d-analysis/run/runInWorker.js';
const cases=[...professionalComponentCases,...expandedPhysicalCases];
const ids={CONCENTRIC_REDUCER:['SB-17B','SB-17C','EB08-R01','EB08-R02'],CONNECTED_TEE_LEGS:['SB-19A','SB-19B','EB08-R03','EB08-R04'],RIGID_OWNER_MASS_CHAIN:['SB-20A','SB-20B','EB08-M01','EB08-M02','EB08-M03','EB08-M04','EB08-M05']};
const make=(family,id)=>{
 const b=cases.find(x=>x.id===id);
 return {schema:PTS_PHYSICAL_COMPONENT_INPUT,family,scope:{kind:'REFERENCE_FIXTURE',id},geometry:structuredClone(b.geometry),case:{accelerationMmS2:b.baseSettings.accelerationMmS2,nodeOverrides:b.baseSettings.nodeOverrides,pressure:{basis:'NONE',internalMPa:0,externalMPa:0}}};
};
const workerFactory=()=>{const w=new Worker(new URL('./fixtures/pts-iso3d/workerHarness.mjs',import.meta.url));return {set onmessage(fn){w.on('message',data=>fn({data}));},set onerror(fn){w.on('error',fn);},postMessage:data=>w.postMessage(data),terminate:()=>w.terminate()};};
const eq=(a,b,tol=1e-6)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<=Math.max(tol,Math.abs(b)*1e-8),a+' != '+b);
test('SM05 independent reference excerpt exact pinned source provenance',()=>{
 const text=readFileSync(new URL('./fixtures/sm05/pinnedProfessionalComponentReferences.js',import.meta.url));assert.equal(createHash('sha256').update(text).digest('hex'),'125ac098b35040a873dd0ba33844b3d7c3f15c75eba1650d09892562530f9752');
});
for(const [family,refs] of Object.entries(ids))test('SM05 '+family+' frozen independent component reference '+refs.length+' controls via actual Worker and inline',async()=>{
 let total=0;
 for(const [i,id] of refs.entries()){
  const request=make(family,id),b=cases.find(x=>x.id===id),copy=structuredClone(request);
  const r=i===0?await runInWorker(PTS_PHYSICAL_COMPONENT_TASK,request,{workerFactory}):await runPtsPhysicalComponents(request);
  assert.deepEqual(request,copy);assert.equal(r.status,'CALCULATED',JSON.stringify(r.diagnostics));assert.equal(r.engineeringQualified,false);assert.match(r.receipt.inputSha256,/^[a-f0-9]{64}$/);
  const checks=componentComparison(b,{results:r.physical});total+=checks.length;assert.equal(checks.filter(c=>c.passed).length,checks.length,JSON.stringify(checks.filter(c=>!c.passed)));
 }
 console.log(family+' matched '+total+' independent checks.');
});
function terminalPressure(p){
 const req=make('CONCENTRIC_REDUCER','SB-17C'),m=req.geometry.segments[0];
 req.family='STRAIGHT_TERMINAL_PRESSURE';req.scope.id='TERMINAL-'+p;
 m.type='PIPE';delete m.meta.outletOdMm;delete m.meta.outletWallMm;
 req.case.accelerationMmS2=[0,0,0];req.case.nodeOverrides={B:{loads:{x:0,y:0,z:0,rx:0,ry:0,rz:0}}};
 req.case.pressure={basis:'FRAME_OWNED_CLOSED_END',internalMPa:p,externalMPa:0,surfaceId:'CAP-B',actionId:'CAP-B-ONLY',segmentId:m.id,end:'END'};return req;
}
test('SM05 explicit terminal thrust owns axial pressure exactly once: independent Lamé and equilibrium',async()=>{
 for(const [p,normal] of [[2,[1,0,0]],[4,[0,-1,0]],[3,[0,0,1]]]){
  const req=terminalPressure(p),length=req.geometry.nodes[1].x;
  [req.geometry.nodes[1].x,req.geometry.nodes[1].y,req.geometry.nodes[1].z]=normal.map(v=>v*length);
  const r=await runInWorker(PTS_PHYSICAL_COMPONENT_TASK,req,{workerFactory});
  assert.equal(r.status,'CALCULATED',JSON.stringify(r.diagnostics));const m=req.geometry.segments[0],D=m.diameter,d=D-2*m.thickness,E=m.meta.modulusMPa,nu=m.meta.poisson,L=length,
   area=Math.PI*(D*D-d*d)/4,F=p*Math.PI*d*d/4,A=F/area,B=p*d*d*D*D/(4*(D*D-d*d)),refStrain=-2*nu*A/E,vm=Math.max(...[d/2,D/2].map(rad=>{const h=A+B/rad**2,rd=A-B/rad**2;return Math.sqrt(((A-h)**2+(h-rd)**2+(rd-A)**2)/2)}));
  const a=r.physical,el=a.elementResults[a.componentMesh[m.id]?.children[0]??m.id];normal.forEach((v,i)=>{eq(a.nodeResults.A.reaction[i],-F*v);eq(a.nodeResults.B.displacement[i],(A/E+refStrain)*L*v);eq(a.pressureThrusts[0].forceN[i],F*v);});assert.equal(a.pressureThrusts.length,1);assert.equal(el.pressure.axialMembraneMPa,0);eq(el.pressureStrain,refStrain,1e-12);eq(el.pressureCombinedPeak.result.governing.vonMisesMPa,vm);
 }
});
test('SM05 source and unsupported component pressure, geometry, mass ownership and junction law refusals',async()=>{
 const mutants=[
  [make('CONCENTRIC_REDUCER','SB-17B'),q=>q.scope.kind='CALC_WEIGHT_SNAPSHOT'],
  [make('CONCENTRIC_REDUCER','SB-17B'),q=>q.geometry.sourceModel={format:'uxml'}],
  [make('CONCENTRIC_REDUCER','SB-17B'),q=>q.geometry.segments[0].meta.outletWallMm=0],
  [make('CONCENTRIC_REDUCER','SB-17B'),q=>q.geometry.segments[0].meta.rigid=true],
  [make('CONCENTRIC_REDUCER','SB-17B'),q=>q.case.pressure.internalMPa=2],
  [make('CONNECTED_TEE_LEGS','SB-19A'),q=>q.geometry.nodes.find(x=>x.id==='B').x+=20],
  [make('CONNECTED_TEE_LEGS','SB-19B'),q=>q.geometry.junctions[0].stiffness[3]=0],
  [make('CONNECTED_TEE_LEGS','SB-19B'),q=>q.geometry.junctions[0].planeNormal=[0,1,0]],
  [make('CONNECTED_TEE_LEGS','SB-19B'),q=>q.case.pressure={basis:'CLOSED_END_EXTENSION',internalMPa:2,externalMPa:0}],
  [make('RIGID_OWNER_MASS_CHAIN','SB-20A'),q=>q.geometry.segments[1].meta.massScope='CHILD'],
  [make('RIGID_OWNER_MASS_CHAIN','SB-20A'),q=>delete q.geometry.segments[1].meta.massCenterOffsetMm],
  [make('RIGID_OWNER_MASS_CHAIN','SB-20A'),q=>q.geometry.segments[1].meta.fluidMassKg=100],
  [make('RIGID_OWNER_MASS_CHAIN','SB-20A'),q=>q.case.pressure.internalMPa=1],
  [terminalPressure(2),q=>q.case.pressure.end='START'],
  [terminalPressure(2),q=>q.case.pressure.externalMPa=.5],
  [terminalPressure(2),q=>q.case.nodeOverrides.B.loads.x=1],
  [terminalPressure(2),q=>q.case.pressure.massSource='guessed'],
  [terminalPressure(2),q=>q.case.pressureThrusts=[{nodeId:'B',forceN:[1,0,0]}]],
  [terminalPressure(2),q=>q.forceRun=true],
 ];
 for(const [q,mutate] of mutants){mutate(q);assert.equal(validatePtsPhysicalComponents(q).ok,false);const r=await runPtsPhysicalComponents(q);assert.equal(r.status,'NOT_QUALIFIED');assert.equal(r.physical,null);assert.equal(r.receipt,null);}
 const bad=terminalPressure(2);bad.case.pressure.end='START';const worker=await runInWorker(PTS_PHYSICAL_COMPONENT_TASK,bad,{workerFactory});assert.equal(worker.status,'NOT_QUALIFIED');
});
test('SM05 exact falsifier: pinned solver retains mechanical solution but withholds reducer pressure recovery',async()=>{
 const request=make('CONCENTRIC_REDUCER','SB-17B'),{solveSpatialFrameKernel}=await import('../src/vendors/pts-iso3d/src/iso3d/solvers/engine/frame/solveSpatialFrame.js');
 const r=solveSpatialFrameKernel(request.geometry,{accelerationMmS2:request.case.accelerationMmS2,thermalEnabled:false,nodeOverrides:request.case.nodeOverrides,pressure:{internalMPa:2,externalMPa:0,axialBasis:'CLOSED_END_EXTENSION'}});
 assert.equal(r.status,'PARTIAL');assert.ok(r.results.incompletePressureElements.length>0);assert.ok(r.warnings.some(x=>/tapered reducer unavailable/i.test(x)));
 request.case.pressure.internalMPa=2;const out=await runPtsPhysicalComponents(request);assert.equal(out.status,'NOT_QUALIFIED');assert.equal(out.physical,null);
});

test('SM05 exact falsifiers: tee junction and rigid-body results contain no local pressure proof',async()=>{
 const {solveSpatialFrameKernel}=await import('../src/vendors/pts-iso3d/src/iso3d/solvers/engine/frame/solveSpatialFrame.js');
 for(const [family,id,component] of [['CONNECTED_TEE_LEGS','SB-19B','TEE-J'],['RIGID_OWNER_MASS_CHAIN','SB-20A','V']]){
  const q=make(family,id),p={internalMPa:2,externalMPa:0,axialBasis:'CLOSED_END_EXTENSION'},r=solveSpatialFrameKernel(q.geometry,{accelerationMmS2:q.case.accelerationMmS2,thermalEnabled:false,nodeOverrides:q.case.nodeOverrides,pressure:p});
  const record=family==='CONNECTED_TEE_LEGS'?r.results.junctionResults[component]:r.results.rigidResults[component];
  assert.ok(record);assert.equal(record.pressure,undefined);assert.equal(record.pressureCombinedPeak,undefined);
  q.case.pressure={basis:'CLOSED_END_EXTENSION',internalMPa:2,externalMPa:0};const out=await runPtsPhysicalComponents(q);assert.equal(out.status,'NOT_QUALIFIED');assert.equal(out.physical,null);
 }
});

import test from 'node:test';import assert from 'node:assert/strict';
import {runMonotonicBilinearReference,validateMonotonicBilinearLaw,monotonicBilinearForce} from '../src/core/ptsIso3d/ptsBilinearReference.js';
import {runPtsIsoDiagnostic} from '../src/core/ptsIso3d/ptsIso3dApi.js';
import {runInWorker} from '../src/3d-analysis/run/runInWorker.js';
import {Worker} from 'node:worker_threads';
const worker=()=>{const w=new Worker(new URL('./fixtures/pts-iso3d/workerHarness.mjs',import.meta.url),{type:'module'}),p={postMessage:x=>w.postMessage(x),terminate:()=>w.terminate()};w.on('message',data=>p.onmessage?.({data}));w.on('error',e=>p.onerror?.(e));return p;};
const law={sourceCosines:[.7071068,.7071068,0],k1NPerMm:100,k2NPerMm:1,fyN:10,direction:'DOUBLE_ACTING'};
test('EF18 independent exact backbone sign, yield continuity and free direction',()=>{
 for(const direction of ['DOUBLE_ACTING','POSITIVE_FREE','NEGATIVE_FREE']){
  const q=validateMonotonicBilinearLaw({...law,direction});assert.equal(q.uy,.1);assert.equal(monotonicBilinearForce(q,-.05).reactionN,5);assert.equal(monotonicBilinearForce(q,-.1).reactionN,10);assert.equal(monotonicBilinearForce(q,-.2).reactionN,10.1);
  assert.equal(monotonicBilinearForce(q,.2).reactionN,direction==='DOUBLE_ACTING'?-10.1:0);
  assert.equal(q.normal[0]>0,direction!=='NEGATIVE_FREE');
 }
});
test('EF18 finite arbitrary normal contact solver and independent response agree for both yield signs and open directional supports',async()=>{
 let total=0;
 for(const direction of ['DOUBLE_ACTING','POSITIVE_FREE','NEGATIVE_FREE'])for(const sourceCosines of [[1,0,0],[0,1,0],[0,0,1],[.7071068,.7071068,0]]){
  const r=await runMonotonicBilinearReference({...law,direction,sourceCosines});assert.equal(r.status,'REFERENCE_VERIFIED',r.message);assert.equal(r.engineeringQualified,false);total+=r.rows.length;assert.equal(r.rows[0].branch,'YIELD_NEGATIVE');assert.equal(r.rows.at(-1).branch,direction==='DOUBLE_ACTING'?'YIELD_POSITIVE':'OPEN');
 }assert.equal(total,40);
});
test('EF18 actual worker same frozen trial input returns exactly the direct pinned solver result',async()=>{
 let count=0;
 const r=await runMonotonicBilinearReference(law,{solveTrial:async request=>{const d=await runPtsIsoDiagnostic(request),w=await runInWorker('pts-iso-solver-diagnostic',request,{workerFactory:worker});assert.deepEqual(d,w);count++;return d;}});assert.equal(r.status,'REFERENCE_VERIFIED',r.message);assert.equal(count,6);
});
test('EF18 unsupported zero or negative postyield stiffness and invalid normal refuse; rejected solver trial has no physical output',async()=>{
 for(const x of [{k2NPerMm:0},{k2NPerMm:-1},{k2NPerMm:200},{fyN:0},{sourceCosines:[1,1,1]},{direction:'UNKNOWN'}]){const r=await runMonotonicBilinearReference({...law,...x});assert.equal(r.status,'NOT_QUALIFIED');assert.deepEqual(r.rows,[]);}
 const r=await runMonotonicBilinearReference(law,{solveTrial:async()=>({status:'PARTIAL',result:{trial:true}})});assert.equal(r.status,'NOT_QUALIFIED');assert.deepEqual(r.rows,[]);
});
import {runMonotonicBilinearCase} from '../src/core/ptsIso3d/ptsBilinearReference.js';
test('EF18 coupled single increment: two simultaneous bilateral bilinear laws, skew direction and Coulomb friction agree with independent equilibrium',async()=>{
 const E=200000,D=100,t=5,L=1000,A=Math.PI/4*(D*D-(D-2*t)**2),beamK=E*A/L,mu=.3,P=100,near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7*Math.max(1,Math.abs(b)),a+' != '+b);
 const geometry={unit:'mm',nodes:[{id:'A',x:0,y:0,z:0,restraint:'ANCHOR'},{id:'B',x:L,y:0,z:0,restraint:'FREE'}],segments:[{id:'P',startNodeId:'A',endNodeId:'B',type:'PIPE',diameter:D,thickness:t,material:'Explicit steel',meta:{densityKgM3:7850,fluidDensityKgM3:0,insulationMm:0}}]};
 for(const q of [.05,.2,-.2])for(const order of [false,true]){
  const axes=[[1,0,0],[.6,0,.8]],params=[[100,1,10],[200,2,12]],reaction=axes.map((n,i)=>{const [a,b,f]=params[i],s=q*n[0],u=f/a;return -Math.sign(s)*(Math.abs(s)>u?f+b*(Math.abs(s)-u):a*Math.abs(s));});
  const sx=reaction.reduce((v,x,i)=>v+x*axes[i][0],0),sz=reaction.reduce((v,x,i)=>v+x*axes[i][2],0),N=P-sz,fr=-Math.sign(q)*mu*N,load=beamK*q-sx-fr;
  const laws=axes.map((n,i)=>({id:'BIL'+i,nodeId:'B',direction:'DOUBLE_ACTING',sourceCosines:n,k1NPerMm:params[i][0],k2NPerMm:params[i][1],fyN:params[i][2]}));if(order)laws.reverse();
  const r=await runMonotonicBilinearCase({geometry,settings:{modulusMPa:E,poisson:.3,accelerationMmS2:[0,0,0],thermalEnabled:false,pressureMPa:0,contacts:[{id:'REST',nodeId:'B',normal:[0,0,1],gapMm:0,frictionCoefficient:mu}],nodeOverrides:{B:{loads:{x:load,z:-P}}}},laws});
  assert.equal(r.status,'CALCULATED',r.message);assert.equal(r.engineeringQualified,false);const f=r.result.results,rest=f.contact.records.find(x=>x.id==='REST');assert.equal(rest.mode,'SLIP');near(rest.normalReactionN,N);near(rest.frictionGlobalN[0],fr);near(f.nodeResults.B.displacement[0],q);near(f.nodeResults.B.displacement[2],0);near(f.nodeResults.A.reaction[0],-beamK*q);
  for(let i=0;i<2;i++)near(r.lawChecks.find(x=>x.id==='BIL'+i).actualReactionN,reaction[i]);
 }
});
test('EF18 mixed-law wrapper refuses explicit friction disable and failed/nonconverged trial without physical results',async()=>{
 const geometry={nodes:[{id:'A'},{id:'B'}],segments:[]},laws=[{...law,id:'L',nodeId:'B'}],settings={contacts:[]};
 assert.equal((await runMonotonicBilinearCase({geometry,settings:{...settings,contactFriction:false},laws})).status,'NOT_QUALIFIED');
 const r=await runMonotonicBilinearCase({geometry,settings,laws},{solveTrial:async()=>({status:'PARTIAL',result:{fake:1}})});assert.equal(r.status,'NOT_QUALIFIED');assert.equal(r.result,null);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {ENGINE_SHA,digestText,coldInputText,compileLiveColdReference} from '../src/3d-analysis/rust/adapter.js';
import {prepareReference,runColdReference} from '../src/3d-analysis/rust/runColdReference.js';
import {canonicalPriorEvidenceJson} from '../src/vendors/cfdei-rust-v13/pipeStressPriorEvidence.js';
import {runInWorker} from '../src/3d-analysis/run/runInWorker.js';

const bytes=readFileSync(new URL('../src/vendors/cfdei-rust-v13/wasm-pkg-seq/fea_kernel_rs_bg.wasm',import.meta.url));
const E=200e9,L=2,od=.1143,t=.006,rho=7850,area=Math.PI/4*(od**2-(od-2*t)**2),I=Math.PI/64*(od**4-(od-2*t)**4),q=area*rho*9.80665;
export const liveCantilever=()=>({nodes:{A:{pos:[0,0,0],type:'anchor'},B:{pos:[L*1000,0,0],type:'free'}},segments:[{id:'P',startNode:'A',endNode:'B',type:'PIPE',length_mm:L*1000,pipe:{material:'A106-B',od_mm:od*1000,wall_mm:t*1000,materialDensity_kg_m3:rho},contents:{fluidDensity_kg_m3:0},insulation:{thickness_mm:0},component:{componentWeight_kg:0}}],fittingData:{},params:{E_psi:E/6894.757293168},loadCases:{includeFriction:true},weightDefaults:{enabled:false},verticalAxis:'Z'});
const review={formula:'W',evidenceRef:'Independent hand cantilever reference: E 200 GPa, rho 7850, dry, nominal wall.',poisson:.3};
const input=snapshot=>({origin:'LIVE_MODEL',snapshot,review,engine:'RUST'});
const accept=async i=>{const p=await prepareReference(i);assert.equal(p.status,'READY',JSON.stringify(p.issues));i.acceptedSpecSha256=await digestText(canonicalPriorEvidenceJson(p.spec));return p;};
const run=async i=>{await accept(i);return runColdReference(i,{wasmBytes:bytes});};
const near=(a,b,tol=1e-7)=>assert.ok(Math.abs(a-b)<=tol*Math.max(1,Math.abs(b)),`${a} != ${b}`);

test('raw frozen candidate bytes are independent and exact',()=>assert.equal(createHash('sha256').update(bytes).digest('hex'),ENGINE_SHA));
test('actual WASM cantilever matches independent signed gravity hand calculation, source unchanged',async()=>{
 const i=input(liveCantilever()),before=coldInputText(i.snapshot),r=await run(i);
 assert.equal(coldInputText(i.snapshot),before);
 assert.equal(r.status,'REFERENCE_CALCULATED');
 assert.equal(r.receipt.result.passesB313,null);
 assert.equal(r.receipt.engineeringQualified,false);
 assert.equal(r.projected.accepted,1);assert.equal(r.projected.rejected,0);
 const A=r.projected.nodeRows.find(x=>x.id==='A'),B=r.projected.nodeRows.find(x=>x.id==='B');
 near(A.reaction_N[2],q*L);near(A.moment_Nm[1],-q*L*L/2);near(B.displacement_mm[2],-q*L**4/(8*E*I)*1000);
 near(r.projected.massKg,area*rho*L);
 assert.ok(r.projected.equilibrium.forceRelative<1e-9&&r.projected.equilibrium.momentRelative<1e-9);
});
test('Y-up geometry preserves signed deflection and reaction axis',async()=>{
 const s=liveCantilever();s.verticalAxis='Y';const r=await run(input(s));const A=r.projected.nodeRows[0],B=r.projected.nodeRows[1];
 near(A.reaction_N[1],q*L);near(B.displacement_mm[1],-q*L**4/(8*E*I)*1000);
 near(A.moment_Nm[2],q*L*L/2);
});
test('ideal positive-friction prop closes and large gap stays open, no fabricated fallback',async()=>{
 const s=liveCantilever();Object.assign(s.nodes.B,{type:'rest',supportType:'rest',frictionFactor:.3,gap_mm:0});
 const r=await run(input(s));near(r.projected.nodeRows[1].reaction_N[2],3*q*L/8,1e-6);near(r.projected.nodeRows[1].displacement_mm[2],0);assert.ok(r.projected.contactHistory.at(-1).exactContacts.length===1);
 s.nodes.B.gap_mm=100;const open=await run(input(s));near(open.projected.nodeRows[1].reaction_N[2],0);near(open.projected.nodeRows[1].displacement_mm[2],-q*L**4/(8*E*I)*1000);
});
test('missing and mixed physical authority, invalid topology and unsupported law all HOLD exact row',async()=>{
 const cases=[
  ['density',s=>{s.segments[0].pipe.materialDensity_kg_m3=null;},'member'],
  ['missing gap',s=>{Object.assign(s.nodes.B,{type:'rest',gap_mm:null,frictionFactor:.3});},'node'],
  ['duplicate endpoint',s=>{s.segments[0].endNode='A';},'member'],
  ['mixed material',s=>{s.nodes.C={pos:[3000,0,0],type:'free'};s.segments.push({...structuredClone(s.segments[0]),id:'P2',startNode:'B',endNode:'C',length_mm:1000,pipe:{...s.segments[0].pipe,material:'OTHER'}});},'member'],
  ['E override',s=>{s.segments[0].modulusMPa=10;},'member'],
  ['finite normal law',s=>{Object.assign(s.nodes.B,{type:'rest',gap_mm:0,frictionFactor:.3,normalStiffnessNPerMm:100});},'node'],
  ['bad coordinate',s=>{s.nodes.A.pos[0]=null;},'node'],
  ['stale source',s=>{s.sketcherOutOfDate=true;},'case'],
  ['source review preview',s=>{s.importPreview=true;},'case'],
  ['imported source law custody',s=>{s.sourceOrientationReceipt={sourceFrame:{verticalAxis:'Z'}};},'case'],
 ];
 for(const [name,f,kind] of cases){const s=liveCantilever();f(s);const p=compileLiveColdReference(s,review,'test');assert.equal(p.status,'HOLD',name);assert.ok(p.issues.some(x=>x.kind===kind),JSON.stringify(p.issues));}
});
test('full OPE cannot be selected; tampered accepted input cannot execute',async()=>{
 const i=input(liveCantilever());i.review={...review,formula:'OPE'};assert.equal((await prepareReference(i)).status,'HOLD');
 i.review=review;await accept(i);i.snapshot.segments[0].pipe.wall_mm=7;
 await assert.rejects(runColdReference(i,{wasmBytes:bytes}),/changed or was not explicitly accepted/);
});
test('new worker route never falls back onto UI thread or legacy on failure',async()=>{
 await assert.rejects(runInWorker('rust-v13-cold-reference',{}, {workerFactory:()=>{throw Error('test crash');}}),/no fallback/);
});
test('legacy comparison is diagnostic, no automatic numerical PASS or code fallback',async()=>{
 const i=input(liveCantilever());i.engine='COMPARE_BOTH';const r=await run(i);
 assert.equal(r.status,'REFERENCE_CALCULATED');assert.equal(r.comparison.status,'DIAGNOSTIC_ONLY',JSON.stringify(r.comparison));assert.equal(r.receipt.result.passesB313,null);
 assert.equal(r.comparison.matchedNodes,2);assert.equal(r.comparison.matchedMembers,1);near(r.comparison.displacement.maxAbsolute,0);near(r.comparison.nominalStress.maxAbsolute,0);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {ENGINE_SHA,digestText,coldInputText,compileLiveColdReference,POSITIVE_CLEARANCE_FRICTION_WARNING} from '../src/3d-analysis/rust/adapter.js';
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

// Independent Euler-Bernoulli hand equations: distributed W and upward tip H.
// Verified cold-hanger contract takes a nonnegative upward H magnitude (not a signed downward input).
const springInput=(rate,preload,formula='W+H',axis='Z',extraRestraint)=>{
 const s=liveCantilever();
 s.verticalAxis=axis;
 Object.assign(s.nodes.B,{type:'spring',supportType:'spring',spring_N_per_mm:rate,spring_preload_N:preload,...(extraRestraint?{restraint:extraRestraint}:{})});
 return {...input(s),review:{...review,formula}};
};
const tipFlex=L**3/(3*E*I),weightTip=-q*L**4/(8*E*I);
const checkVector=(actual,expected,tol=1e-7)=>{assert.equal(actual.length,expected.length);actual.forEach((v,j)=>near(v,expected[j],tol));};
const assertSpring=async (input,rate,preload,axis='Z')=>{
 const p=await accept(input),r=await runColdReference(input,{wasmBytes:bytes});
 const [root,tip]=r.projected.nodeRows,lawIndex=p.spec.supports.findIndex(s=>s.kind==='spring_hanger');
 const row=r.projected.supportRows.find(s=>s.nodeId===tip.id&&s.id===p.mapping.supportIds[lawIndex]);
 const raw=r.receipt.result.caseResults[0];
 const rawSupport=raw.supportReactions.find(s=>s.supportIndex===lawIndex);
 const delta=(weightTip+preload*tipFlex)/(1+rate*1000*tipFlex);
 const supportForce=preload-rate*1000*delta;
 const vy=axis==='Y';
 const vertical=value=>[0,vy?value:0,vy?0:value];
 const bend=value=>[0,vy?0:value,vy?-value:0];
 checkVector(root.reaction_N,vertical(q*L-supportForce));
 checkVector(root.moment_Nm,bend(supportForce*L-q*L**2/2));
 checkVector(root.displacement_mm,[0,0,0]);
 checkVector(root.rotation_rad,[0,0,0]);
 checkVector(tip.displacement_mm,vertical(delta*1000));
 checkVector(tip.rotation_rad,bend(q*L**3/(6*E*I)-supportForce*L**2/(2*E*I)));
 checkVector(tip.reaction_N,vertical(rate===0?0:supportForce));
 checkVector(tip.moment_Nm,[0,0,0]);
 checkVector(tip.appliedH_N,vertical(rate===0?supportForce:0));
 checkVector(tip.appliedH_moment_Nm,[0,0,0]);
 assert.equal(row.classification,rate===0?'APPLIED_H_LOAD':'REACTION_ON_PIPE');
 assert.equal(row.appliedH,rate===0);
 checkVector(row.force_N,vertical(supportForce));
 checkVector(rawSupport.forceN,[0,supportForce,0]); // solver axes are always Y-up.
 checkVector(rawSupport.momentNm,[0,0,0]);
 // Raw receipt still binds the complete law and actual kernel result; projection does not rewrite it.
 assert.equal(r.receipt.spec.supports[lawIndex].coldLoadN,preload);
 assert.equal(r.receipt.spec.supports[lawIndex].springRateNm,rate*1000);
 const {receiptSha256,...body}=r.receipt;
 assert.equal(receiptSha256,await digestText(canonicalPriorEvidenceJson(body)));
 checkVector(r.projected.equilibrium.force_N,[0,0,0]);
 checkVector(r.projected.equilibrium.moment_Nm,[0,0,0]);
 assert.equal(raw.memberEndForces.length,1);
 assert.equal(raw.memberEndForces[0].localEndForces.length,12);
 const f=raw.memberEndForces[0].localEndForces;
 assert.ok(f.every(Number.isFinite));
 // One horizontal member in the native X/Y plane: local end shear and end bending
 // must preserve applied H; in particular an upward tip H is not lost from raw FEA.
 checkVector(f,[0,q*L-supportForce,0,0,0,q*L**2/2-supportForce*L,0,supportForce,0,0,0,0]);
 return {p,r};
};

test('zero-rate live W+H is an external load, not a restraint; raw mechanics/receipt conserved',async()=>{
 await assertSpring(springInput(0,500),0,500);
});
test('Y-up axis and sign reversal remain correct for zero-rate applied H',async()=>{
 await assertSpring(springInput(0,500,'W+H','Y'),0,500,'Y');
});
test('weight-only and explicit zero preload do not create a restraint or nonzero H',async()=>{
 await assertSpring(springInput(0,500,'W'),0,0);
 await assertSpring(springInput(0,0),0,0);
});
test('finite spring retains a true support reaction and W excludes only its preload',async()=>{
 for(const axis of ['Y','Z']){
  await assertSpring(springInput(25,500,'W+H',axis),25,500,axis);
  await assertSpring(springInput(25,500,'W',axis),25,0,axis);
 }
});
test('reviewed explicit rotation restraint at the same node is not suppressed with zero-rate H',async()=>{
 const i=springInput(0,500,'W+H','Z',{ry:true}),p=await accept(i);
 const r=await runColdReference(i,{wasmBytes:bytes}),[root,tip]=r.projected.nodeRows;
 const M=500*L/2-q*L**2/6;
 const delta=weightTip+500*tipFlex-M*L**2/(2*E*I);
 checkVector(tip.rotation_rad,[0,0,0]);
 checkVector(tip.displacement_mm,[0,0,delta*1000]);
 checkVector(tip.reaction_N,[0,0,0]);
 checkVector(tip.appliedH_N,[0,0,500]);
 checkVector(tip.moment_Nm,[0,M,0]);
 checkVector(root.moment_Nm,[0,500*L-q*L**2/2-M,0]);
 assert.deepEqual(r.projected.supportRows.filter(s=>s.nodeId===tip.id).map(s=>s.classification).sort(),['APPLIED_H_LOAD','REACTION_ON_PIPE']);
 assert.equal(p.spec.supports.filter(s=>s.nodeIndex===1).length,2);
});
test('negative preload, omitted preload/rate and negative rate are rejected by existing exact physical law',async()=>{
 for(const [rate,load] of [[0,-500],[null,500],[0,null],[-1,500]]){
  const result=await prepareReference(springInput(rate,load));
  assert.equal(result.status,'HOLD');
  assert.ok(result.issues.some(i=>i.id==='B'&&i.field==='support'));
 }
});

test('inclined beam independent compliance distinguishes open, frictionless, Coulomb slip and stick with signed friction',async()=>{
 // Author a 45-degree isolated cantilever. Its axial and bending tip compliance
 // define the exact 2x2 global flexibility; no solver output is used as an oracle.
 for(const c of [Math.SQRT1_2,-Math.SQRT1_2]){
  const s=Math.SQRT1_2,ax=L/(E*area),flex=L**3/(3*E*I);
  const xx=ax*c*c+flex*s*s,xz=(ax-flex)*s*c,zz=ax*s*s+flex*c*c;
  const axW=-q*s*L**2/(2*E*area),bendW=-q*c*L**4/(8*E*I);
  const dx=c*axW-s*bendW,dz=s*axW+c*bendW,det=xx*zz-xz*xz;
  const stickX=(-zz*dx+xz*dz)/det,stickZ=(xz*dx-xx*dz)/det;
  for(const [mu,gap,mode] of [[.2,20,'OPEN'],[0,0,'NORMAL'],[.05,0,'SLIP'],[.2,0,'STICK']]){
   const inPlane=liveCantilever();
   Object.assign(inPlane.nodes.B,{pos:[c*L*1000,0,s*L*1000],type:'rest',supportType:'rest',gap_mm:gap,frictionFactor:mu});
   const r=await run(input(inPlane)),[root,tip]=r.projected.nodeRows;
   const contact=r.projected.contactHistory.filter(x=>x.accepted).at(-1).exactContacts[0];
   const isOpen=mode==='OPEN',slipSign=Math.sign(stickX);
   const rz=isOpen?0:mode==='STICK'?stickZ:-dz/(zz+xz*mu*slipSign);
   const rx=isOpen?0:mode==='STICK'?stickX:mu*slipSign*rz;
   const expectedX=dx+xx*rx+xz*rz,expectedZ=dz+xz*rx+zz*rz;
   checkVector(tip.displacement_mm,[expectedX*1000,0,expectedZ*1000],1e-9);
   checkVector(tip.reaction_N,[rx,0,rz]);
   checkVector(root.reaction_N,[-rx,0,q*L-rz]);
   near(root.moment_Nm[1],-q*c*L**2/2-L*s*rx+L*c*rz);
   near(tip.rotation_rad[1],q*c*L**3/(6*E*I)-(-s*rx+c*rz)*L**2/(2*E*I));
   assert.equal(contact.status,mode);
   near(contact.normalForceN,rz);
   assert.ok(Math.abs(rx)<=mu*rz+1e-7);
   if(mode==='SLIP'){
    assert.ok(rx*expectedX<0,'friction must oppose sliding');near(Math.abs(rx),mu*rz);
    assert.ok(contact.slipOppositionResidualN<1e-7);
   }
   if(!isOpen){assert.ok(contact.normalClosureResidualM<1e-9);assert.ok(contact.coulombResidualN<1e-7);}
   assert.ok(r.projected.equilibrium.forceRelative<1e-9&&r.projected.equilibrium.momentRelative<1e-9);
  }
 }
});

test('optional exact W+H alone may evaluate legacy preview caused exclusively by explicit zero-rate H',async()=>{
 const {authoredMechanicsHolds,AUTHORED_MECHANICS_HOLD_MESSAGE}=await import('../src/3d-analysis/store/authoredMechanicsHold.js');
 const i=springInput(0,500),s=i.snapshot;
 Object.assign(s,{inputInvalidation:AUTHORED_MECHANICS_HOLD_MESSAGE,importPreview:true});
 const legacy=authoredMechanicsHolds(s);
 assert.equal(legacy.length,1);
 assert.match(legacy[0],/invalid installed spring input/);
 const p=await prepareReference(i);
 assert.equal(p.status,'READY',JSON.stringify(p.issues));
 assert.ok(p.warnings.some(w=>w.includes('Legacy installed-spring preview is retained')));
 await assertSpring(i,0,500);
 assert.deepEqual(authoredMechanicsHolds(s),legacy,'optional route does not clear the legacy hold');
 // Deliberately exercise actual, independent invalidation and source-hold causes.
 const mutations=[
  ['W-only preview',(s,i)=>{i.review.formula='W';}],
  ['stale upstream',s=>{s.sketcherOutOfDate=true;}],
  ['unrelated invalidation',s=>{s.inputInvalidation='Engineering inputs changed. Run again.';}],
  ['explicit preview without legacy reason',s=>{s.inputInvalidation=null;}],
  ['compatibility preview',s=>{s.compatibility={mode:'preview'};}],
  ['source critical hold',s=>{s.sourceCriticalHolds=['Independent source mechanics unresolved'];}],
  ['source archive required',s=>{s.sourceArchiveRequired=true;}],
  ['source custody witness',s=>{s.sourceCustodyWitness={expected:[]};}],
  ['source orientation',s=>{s.sourceOrientationReceipt={sourceFrame:{verticalAxis:'Z'}};}],
  ['unrelated neutral exchange hold',s=>{s.segments[0].rawProperties={neutralExchangeHold:'mechanics unavailable'};}],
  ['unrelated import diagnostic',s=>{s.importDiagnostics=[{code:'ANALYSIS_SOURCE_CRITICAL_HOLD',message:'original source unresolved'}];}],
  ['missing H',s=>{s.nodes.B.spring_preload_N=null;}],
  ['negative H',s=>{s.nodes.B.spring_preload_N=-500;}],
  ['missing rate',s=>{s.nodes.B.spring_N_per_mm=null;}],
  ['negative rate',s=>{s.nodes.B.spring_N_per_mm=-1;}],
  ['no underlying zero-rate hold',s=>{s.nodes.B.spring_N_per_mm=5;}],
 ];
 for(const [name,mutate] of mutations){
  const mutated=structuredClone(i);mutate(mutated.snapshot,mutated);
  const invalid=await prepareReference(mutated);
  assert.equal(invalid.status,'HOLD',name);
 }
});


test('positive clearance and effective friction alone produce a nonblocking history warning with exact accepted fractions',async()=>{
 const cases=[
  [.05,.3,true,'W','STICK',true],
  [20,.3,true,'W','OPEN',true],
  [0,.3,true,'W','STICK',false],
  [.05,0,true,'W','NORMAL',false],
  [.05,.3,false,'W','NORMAL',false],
  [.05,.3,true,'W+H','STICK',true]
 ];
 for(const [gap,mu,friction,formula,contact,warn] of cases){
  const s=liveCantilever();
  Object.assign(s.nodes.B,{pos:[L*1000*Math.SQRT1_2,0,L*1000*Math.SQRT1_2],type:'rest',supportType:'rest',gap_mm:gap,frictionFactor:mu});
  s.loadCases.includeFriction=friction;
  const i={...input(s),review:{...review,formula}},before=coldInputText(s),p=await accept(i);
  assert.equal(p.warnings.includes(POSITIVE_CLEARANCE_FRICTION_WARNING),warn);
  const r=await runColdReference(i,{wasmBytes:bytes});
  assert.equal(r.status,'REFERENCE_CALCULATED');
  assert.equal(r.warnings.includes(POSITIVE_CLEARANCE_FRICTION_WARNING),warn);
  assert.equal(r.inputSha256,i.acceptedSpecSha256);
  assert.equal(coldInputText(s),before);
  assert.equal(r.projected.contactHistory.at(-1).exactContacts[0].status,contact);
  const history=r.projected.contactHistory.filter(h=>h.accepted).map(h=>h.fraction);
  assert.equal(history.length,r.projected.accepted);
  assert.equal(history.at(-1),1);
  assert.deepEqual(r.projected.contactHistory,r.receipt.result.caseHistory);
  assert.ok(!Object.hasOwn(r.receipt,'warnings'));
  const {receiptSha256,...body}=r.receipt;
  assert.equal(await digestText(canonicalPriorEvidenceJson(body)),receiptSha256);
 }
});

// Shared authored analytical falsifiers; run the actual pinned application solver once.
import test from 'node:test';
import assert from 'node:assert/strict';
export function registerSignedBenchmarkFalsifiers({makeSignedBenchmark,makeReferenceTemplate,compareSignedBenchmark,run,L,root,tip,member}){
 const E=200e9,D=.1143,t=.006,rho=7850,d=D-2*t,A=Math.PI/4*(D*D-d*d),I=Math.PI/64*(D**4-d**4),q=A*rho*9.80665;
 let promise;
 const candidate=async()=>makeSignedBenchmark(await (promise??=run()));
 const close=(got,want,tol=1e-7)=>assert.ok(Math.abs(got-want)<=tol*Math.max(1,Math.abs(want)),got+' != '+want);
 const row=(c,scope,id,quantity,end=null)=>{const r=c.rows.find(x=>x.scope===scope&&x.id===id&&x.quantity===quantity&&x.end===end);assert.ok(r,JSON.stringify({scope,id,quantity,end}));return r;};
 const original=(c,rows,rotation=[[1,0,0],[0,1,0],[0,0,1]])=>({...makeReferenceTemplate(c),sourceRef:'Authored independent Euler-Bernoulli hand calculation, dry uniform cantilever',referenceFrame:'Hand-calculation right handed frame',frameReviewed:true,rotationToNative:rotation,rows});
 const ref=(r,values,unit=r.unit,sense=1)=>({targetKey:r.key,sourceRecord:r.scope+' '+r.id+' '+r.quantity+(r.end??''),basis:r.basis,unit,sense,values});
 test('C11 actual WASM independent signed cantilever force, moment, displacement, and member start/end actions',async()=>{
  const c=await candidate(),force=row(c,'node',root,'reactionForce'),moment=row(c,'node',root,'reactionMoment'),disp=row(c,'node',tip,'displacement');
  const startForce=row(c,'member',member,'endForce','start'),startMoment=row(c,'member',member,'endMoment','start'),endForce=row(c,'member',member,'endForce','end'),stress=row(c,'member',member,'nominalStress');
  const r=compareSignedBenchmark(c,original(c,[ref(force,[0,q*L,0]),ref(moment,[0,0,q*L*L/2]),ref(disp,[0,-q*L**4/(8*E*I),0]),ref(startForce,[0,q*L,0]),ref(startMoment,[0,0,q*L*L/2]),ref(endForce,[0,0,0]),ref(stress,[q*L*L*D/(4*I)*1e-6])]));
  assert.equal(r.comparedRows,7);assert.equal(r.status,'DIAGNOSTIC_ONLY');for(const x of r.rows)x.delta.forEach(v=>close(v,0,1e-6));
 });
 test('C11 proper nontrivial frame rotation and explicit kN, kNm, mm conversion',async()=>{
  const c=await candidate(),f=row(c,'node',root,'reactionForce'),m=row(c,'node',root,'reactionMoment'),d=row(c,'node',tip,'displacement');
  const r=compareSignedBenchmark(c,original(c,[ref(f,[0,0,q*L/1000],'kN'),ref(m,[0,-q*L*L/2000,0],'kNm'),ref(d,[0,0,-1000*q*L**4/(8*E*I)],'mm')],[[1,0,0],[0,0,1],[0,-1,0]]));
  assert.equal(r.comparedRows,3);for(const x of r.rows)x.delta.forEach(v=>close(v,0,1e-6));
 });
 test('C11 signed reversal not hidden by magnitudes; explicit opposite-action convention',async()=>{
  const c=await candidate(),f=row(c,'node',root,'reactionForce');
  const bad=compareSignedBenchmark(c,original(c,[ref(f,[0,-q*L,0])]));
  assert.equal(bad.signReversalComponents,1);close(bad.rows[0].delta[1],2*q*L);assert.equal(bad.rows[0].percentOfReference[0],null);
  const reversed=compareSignedBenchmark(c,original(c,[ref(f,[0,-q*L,0],'N',-1)]));close(reversed.rows[0].delta[1],0);
 });
 test('C11 mismatched case, receipt hash or original identity cannot compare',async()=>{
  const c=await candidate(),f=row(c,'node',root,'reactionForce'),r=original(c,[ref(f,[0,q*L,0])]);
  for(const patch of [{caseFormula:'W+H'},{candidateReceiptSha256:'0'.repeat(64)},{sourceRef:''},{frameReviewed:false}]){
   const result=compareSignedBenchmark(c,{...r,...patch});assert.equal(result.comparedRows,0);assert.equal(result.missingRows,c.rows.length);
  }
 });
 test('C11 duplicate, missing and unmatched source rows never become zero or verified',async()=>{
  const c=await candidate(),f=row(c,'node',root,'reactionForce'),d=row(c,'node',tip,'displacement'),m=row(c,'node',root,'reactionMoment');
  const item=ref(f,[0,q*L,0]),r=compareSignedBenchmark(c,original(c,[item,item,ref(d,[0,null,0]),{...item,targetKey:'unmatched'},ref(m,[0,0,q*L*L/2])]));
  assert.equal(r.comparedRows,1);assert.equal(r.rows[0].targetKey,m.key);assert.equal(r.warnings.length-c.warnings.length,4);
 });
 test('C11 reject reflection, scale-as-rotation, absent sign and mismatched action/units',async()=>{
  const c=await candidate(),f=row(c,'node',root,'reactionForce'),r=ref(f,[0,q*L,0]);
  for(const rot of [[[1,0,0],[0,1,0],[0,0,-1]],[[2,0,0],[0,1,0],[0,0,1]]])assert.equal(compareSignedBenchmark(c,original(c,[r],rot)).comparedRows,0);
  for(const patch of [{basis:'SECTION_CUT'},{unit:'Nm'},{sense:null}])assert.equal(compareSignedBenchmark(c,original(c,[{...r,...patch}])).comparedRows,0);
 });
 test('C11 blank template does not leak candidate magnitudes; comparison does not mutate source receipt',async()=>{
  const native=await(promise??=run()),before=JSON.stringify(native),c=makeSignedBenchmark(native),copy=JSON.stringify(c),t=makeReferenceTemplate(c);
  assert.ok(t.rows.every(r=>r.values.every(x=>x===null)&&r.sense===null&&!r.sourceRecord));
  assert.equal(compareSignedBenchmark(c,t).comparedRows,0);assert.equal(JSON.stringify(native),before);assert.equal(JSON.stringify(c),copy);
  assert.equal(native.engineeringQualified,false);assert.equal(native.result.passesB313,null);
 });
}

// Independent Euler-Bernoulli / axial stiffness + scalar Coulomb play operator.
// The frozen C27 mixed history is two disconnected cantilevers; solve each
// physical contact reference without importing any production solver.
import assert from 'node:assert/strict';
import test from 'node:test';
import {fallbackFixture} from './contact-event-fallback.mjs';
const L=1000,E=200000,D=100,t=5,A=Math.PI/4*(D*D-(D-2*t)**2),I=Math.PI/64*(D**4-(D-2*t)**4),ka=E*A/L,kb=3*E*I/L**3;
const clamp=(v,lo,hi)=>Math.min(hi,Math.max(lo,v)),lerp=(a,b,f)=>a+(b-a)*f;
const load=(s,node)=>['x','z'].map(dof=>s.settings.nodeLoadTerms.find(x=>x.nodeId===node&&x.dof===dof).value);
const law=(c)=>({normal:Fz=>Math.max(0,(-Fz-kb*c.gapMm)*c.normalStiffnessNPerMm/(kb+c.normalStiffnessNPerMm)),ke:1/(1/ka+1/c.tangentialStiffnessNPerMm)});
function scalar(loads,c){
 const {normal,ke}=law(c),cap=Fz=>c.frictionCoefficient*normal(Fz),free=Fx=>Fx/ka;
 let p=free(loads[0][0]),work=0;
 const row=F=>{const [Fx,Fz]=F,R=normal(Fz),f=R>0?clamp(-ke*(free(Fx)-p),-cap(Fz),cap(Fz)):0;return {R,f,x:(Fx+f)/ka,z:(Fz+R)/kb,p:free(Fx)+f/ke,rootX:-(Fx+f),rootZ:-(Fz+R),rootMy:L*(Fz+R),work};};
 const rows=[row(loads[0])],events=[];
 for(let i=1;i<loads.length;i++){
  const a=loads[i-1],b=loads[i],cuts=[0,1],f=(-kb*c.gapMm-a[1])/(b[1]-a[1]);
  if(f>0&&f<1){cuts.splice(1,0,f);events.push({step:i,fraction:f,id:c.id,kind:b[1]<a[1]?'SEAT':'LIFT_OFF'});}
  const q=f=>a.map((v,j)=>lerp(v,b[j],f));
  for(let j=1;j<cuts.length;j++){
   const l=cuts[j-1],r=cuts[j];
   if(!normal(q((l+r)/2)[1])){p=free(q(r)[0]);continue;}
   const bound=(s,sign)=>free(q(s)[0])+sign*cap(q(s)[1])/ke;
   p=clamp(p,bound(l,-1),bound(l,1));
   let target=p,root=null;
   for(const sign of [-1,1]){
    const start=bound(l,sign),end=bound(r,sign);
    if((sign===-1&&end>p)||(sign===1&&end<p)){root=l+(r-l)*(p-start)/(end-start);target=end;break;}
   }
   if(root!==null){root=clamp(root,l,r);work+=(cap(q(root)[1])+cap(q(r)[1]))/2*Math.abs(target-p);p=target;}
   if(normal(q(r)[1])<1e-9)p=free(q(r)[0]);
  }
  const e=row(b);rows.push(e);p=e.p;
 }
 return {rows,events};
}
export function mixedReference(input){
 const contacts=input.baseSettings.contacts;
 const paths=Object.fromEntries(contacts.map(c=>[c.id,scalar(input.steps.map(s=>load(s,c.nodeId)),c)]));
 return {paths,events:Object.values(paths).flatMap(p=>p.events).sort((a,b)=>a.step-b.step||a.fraction-b.fraction)};
}
const near=(a,b,t,label)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<=t,label+': '+a+' vs '+b+' (tol '+t+')');
function checkFrame(frame,input,expected,label,counts){
 assert.equal(frame.status,'CALCULATED');assert.ok(frame.results.contact.converged);
 for(const c of input.baseSettings.contacts){
  const q=frame.results.contact.records.find(v=>v.id===c.id),u=frame.results.nodeResults[c.nodeId].displacement,anchor=c.nodeId==='B'?'A':'C',r=frame.results.nodeResults[anchor].reaction,e=expected[c.id];
  for(const [actual,target,t,key] of [[q.normalReactionN,e.R,1e-5,'force'],[q.frictionGlobalN[0],e.f,1e-5,'force'],[u[0],e.x,1e-7,'disp'],[u[2],e.z,1e-7,'disp'],[q.plasticReferenceMm[0],e.p,1e-7,'ref'],[r[0],e.rootX,1e-5,'force'],[r[2],e.rootZ,1e-5,'force'],[r[4],e.rootMy,.01,'moment']]){
   counts[key]=Math.max(counts[key]??0,Math.abs(actual-target));near(actual,target,t,label+'/'+c.id+'/'+key);
  }
  near(u[1],0,1e-7,label+' lateral');assert.ok(q.normalReactionN>=-1e-8&&Math.hypot(...q.frictionGlobalN)<=q.frictionLimitN+1e-8,label+' no tensile contact or cone violation');
 }
}
const atStep=(ref,i)=>Object.fromEntries(Object.entries(ref.paths).map(([id,p])=>[id,p.rows[i]]));
const insert=(input,i,f)=>{const x=structuredClone(input),a=x.steps[i-1].settings.nodeLoadTerms,b=x.steps[i].settings.nodeLoadTerms;x.steps.splice(i,0,{id:'probe',settings:{nodeLoadTerms:a.map((v,j)=>({...v,value:lerp(v.value,b[j].value,f)}))}});return x;};
function checkHistory(run,input,ref,label,counts){const before=structuredClone(input),h=run(input);assert.equal(h.status,'CALCULATED',h.warnings.join('; '));assert.deepEqual(input,before);assert.equal(h.results.steps.length,input.steps.length);for(const [i,s] of h.results.steps.entries())checkFrame(s.frame,input,atStep(ref,i),label+' '+s.id,counts);return h;}
export function c31MixedTests(app,run){
 const label=app+' C31';
 test(label+' K1 frozen mixed signed requested checkpoints and plastic references',()=>{
  const input=fallbackFixture(),ref=mixedReference(input),counts={force:0,disp:0,ref:0,moment:0},h=checkHistory(run,input,ref,label,counts);assert.equal(h.results.lastConvergedStep,'s5');
  near(h.results.steps[3].frame.results.contact.records.find(q=>q.id==='shoe').frictionGlobalN[0],-944.8823386759688,1e-5,label+' sealed s3');
  console.log('C31_QUANTITATIVE '+app+' '+JSON.stringify({checkpoints:6,contactCheckpoints:12,...counts}));
 });
 test(label+' K2 actual ordered seat/release proofs for all six physical boundaries',()=>{
  const input=fallbackFixture(),ref=mixedReference(input),h=run(input),observed=h.results.steps.flatMap((s,i)=>(s.contactEventReceipt?.events??[]).map(e=>({...e,step:i,frame:s.contactEventReceipt.acceptedEventFrames.find(q=>q.fraction===e.fraction)?.frame})));
  assert.equal(observed.length,ref.events.length);assert.equal(observed.length,6);for(const [i,e] of observed.entries()){
   const target=ref.events[i];assert.equal(e.step,target.step);assert.equal(e.id,target.id);assert.equal(e.kind,target.kind);near(e.fraction,target.fraction,1e-7,label+' boundary fraction');near(e.clearanceMm,0,1e-9,label+' gap');near(e.normalReactionN,0,1e-8,label+' normal');near(Math.hypot(...e.frictionGlobalN),0,1e-8,label+' tangential');assert.ok(e.frame);
   const interval=insert(input,e.step,e.fraction),exact=atStep(mixedReference(interval),e.step);
   checkFrame(e.frame,input,exact,label+' actual intermediate equilibrium',{});
  }
  assert.equal(h.results.steps[3].contactEventReceipt.events.length,2);assert.ok(h.results.steps[3].contactEventReceipt.probeCalls<=80);assert.ok(!h.results.steps.some(s=>s.contactEventReceipt?.status==='UNRESOLVED'));
 });
 test(label+' K3 physical signed result invariant under intermediate user load checkpoints',()=>{
  const input=fallbackFixture(),ref=mixedReference(input),fine=structuredClone(input);fine.steps=[];
  for(let i=0;i<input.steps.length;i++){
   if(i){const mid=insert(input,i,.5).steps[i];fine.steps.push({...mid,id:'mid'+i});}fine.steps.push(input.steps[i]);
  }
  const a=checkHistory(run,input,ref,label+' coarse',{}),b=checkHistory(run,fine,mixedReference(fine),label+' fine',{});
  for(const [i,s] of a.results.steps.entries())checkFrame(b.results.steps.find(q=>q.id===s.id).frame,input,atStep(ref,i),label+' subdivision invariant',{});
 });
 test(label+' K4 mirror of signed tangential forces and contact ID permutation',()=>{
  const input=fallbackFixture();input.baseSettings.contacts.reverse();for(const s of input.steps)for(const v of s.settings.nodeLoadTerms)if(v.dof==='x')v.value=-v.value;
  checkHistory(run,input,mixedReference(input),label+' mirrored',{});
 });
 test(label+' K5 sparse/direct structural parity for signed mixed load sequence',()=>{
  const input=fallbackFixture();input.baseSettings.linearSolver='sparse';checkHistory(run,input,mixedReference(input),label+' sparse',{});
 });
 test(label+' G1 genuine exhausted normal probe budget does not publish attempted state',()=>{
  const input=fallbackFixture();input.baseSettings.contactMaxIterations=8;const before=structuredClone(input),h=run(input);assert.deepEqual(input,before);assert.equal(h.status,'CALCULATED',h.warnings.join('; '));const s=h.results.steps[3];assert.equal(h.results.lastConvergedStep,'s5');assert.equal(s.status,'CALCULATED');
  const receipt=s.contactEventReceipt;assert.equal(receipt.status,'UNRESOLVED');assert.equal(receipt.probeCalls,8);assert.ok(receipt.attemptedEvents.length>=1);assert.ok(!receipt.events?.length&&!receipt.acceptedEventFrames?.length);assert.match(h.warnings.join('; '),/original requested-increment equilibrium\/reference policy retained/);
  const c=input.baseSettings.contacts.find(c=>c.id==='shoe'),prev=h.results.steps[2].frame.results.nodeResults.B.displacement[0],{normal,ke}=law(c),[Fx,Fz]=load(input.steps[3],'B'),cap=c.frictionCoefficient*normal(Fz),fallbackF=clamp(-ke*(Fx/ka-prev),-cap,cap);
  near(s.frame.results.contact.records.find(q=>q.id==='shoe').frictionGlobalN[0],fallbackF,1e-5,label+' no attempted reference committed');
 });
 test(label+' G2 repeated runs identical; invalid normal on next step retains entire accepted prefix',()=>{
  const input=fallbackFixture(),a=run(input),b=run(structuredClone(input));assert.deepEqual(a,b);const bad=structuredClone(input);bad.steps[4].settings.contacts=structuredClone(bad.baseSettings.contacts);bad.steps[4].settings.contacts[1].normal=[0,1,0];const stopped=run(bad);assert.equal(stopped.results.lastConvergedStep,'s3');assert.deepEqual(stopped.results.steps.slice(0,4),a.results.steps.slice(0,4));assert.equal(stopped.results.totalDissipationNmm,a.results.steps[3].totalDissipationNmm);assert.ok(!stopped.results.steps[4].contactEventReceipt?.acceptedEventFrames);
 });
}

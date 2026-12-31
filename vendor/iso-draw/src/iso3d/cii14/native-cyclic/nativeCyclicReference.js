import {CYCLIC_BILINEAR_BASIS,validateCyclicInput,cyclicWrenchOK} from '../cyclicBilinearFrame.js';
export const NATIVE_CYCLIC_METHOD='NATIVE_RUST_CONDENSED';
export const NATIVE_CYCLIC_SHA256='8d062e5a789e880577e63f58144010c6821cf9e21d0f6a999e01ba15f1696394';
const wasmUrl=new URL('./authored_cyclic_condensed.wasm',import.meta.url);
const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
const finite=Number.isFinite;
const near=(a,b,abs=1e-7,rel=1e-8)=>finite(a)&&finite(b)&&Math.abs(a-b)<=abs+rel*Math.max(Math.abs(a),Math.abs(b));
const hex=buffer=>Array.from(new Uint8Array(buffer),x=>x.toString(16).padStart(2,'0')).join('');
const shaBytes=async x=>hex(await crypto.subtle.digest('SHA-256',x));
const canonical=x=>JSON.stringify(x,(_k,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
const sha=async x=>shaBytes(new TextEncoder().encode(canonical(x)));
const branches=['OPEN','ELASTIC','YIELD_POSITIVE','YIELD_NEGATIVE','LINEAR_EQUAL_SLOPES'];
async function browserWasm(){const res=await fetch(wasmUrl);if(!res.ok)throw Error('Separate native cyclic WASM unavailable ('+res.status+').');return res.arrayBuffer();}
export async function solveNativeCyclicMatrix({C,q0,laws,loadFactors,iterationLimit},getWasm=browserWasm){
 const n=laws.length,m=loadFactors.length,outputLen=2+10*n*m;
 if(!n||n>512||!m||m>100000||outputLen>5e6)throw Error('Native condensed workload exceeds ABI memory scope; use the existing frame route or a smaller authored history.');
 const wasm=await getWasm();
 if(await shaBytes(wasm)!==NATIVE_CYCLIC_SHA256)throw Error('Separate Rust cyclic WASM digest mismatch.');
 const {instance}=await WebAssembly.instantiate(wasm,{});
 const x=instance.exports;
 const data=Float64Array.from([n,m,iterationLimit,...C.flat(),...q0,...laws.flatMap(l=>[l.k1,l.k2,l.fy,l.bilateral?1:0]),...loadFactors]);
 const p=x.alloc_f64(data.length),o=x.alloc_f64(outputLen);
 try{
  new Float64Array(x.memory.buffer,p,data.length).set(data);
  const code=x.cyclic_solve(p,data.length,o,outputLen),a=new Float64Array(x.memory.buffer,o,outputLen).slice();
  if(code<0)throw Error('Native condensed kernel rejected invalid numeric input (code '+code+').');
  if(!Number.isInteger(a[0])||a[0]<0||a[0]>m||(code===0&&a[0]!==m))throw Error('Invalid native history length.');
  return {code,acceptedSteps:a[0],failedStep:a[1],history:Array.from({length:a[0]},(_,step)=>Array.from({length:n},(_,i)=>{
   const [qMm,reactionN,k,plasticDisplacementMm,backstressN,dissipationNmm,branch,settlementMm,yieldResidualN,iterations]=a.slice(2+10*(step*n+i),2+10*(step*n+i+1));
   if(!branches[branch]||![qMm,reactionN,k,plasticDisplacementMm,backstressN,dissipationNmm,settlementMm,yieldResidualN,iterations].every(finite))throw Error('Nonfinite or unrecognized native history row.');
   return {qMm,reactionN,tangentNPerMm:k||laws[i].k1,activeTangentNPerMm:k,plasticDisplacementMm,backstressN,dissipationNmm,branch:branches[branch],settlementMm,yieldResidualN,iterations};
  }))};
 }finally{x.free_f64(p,data.length);x.free_f64(o,outputLen);}
}
function loadTerms(laws,forces){
 return laws.flatMap((l,i)=>l.normal.map((v,j)=>({nodeId:l.nodeId,dof:['x','y','z'][j],value:v*forces[i],mode:'ADD'}))).filter(t=>t.value!==0);
}
function actualDisplacements(r,laws){
 return laws.map(l=>{const u=r.nodeResults?.[l.nodeId]?.displacement?.slice(0,3);if(!u||u.length!==3||!u.every(finite))throw Error('Authored node displacement missing from spatial frame.');return dot(l.normal,u);});
}
function verifyFrame(out){
 const f=out?.result,r=f?.results;
 if(out?.status!=='CALCULATED'||r?.contactConverged!==true||!finite(f.loadScale)||!finite(r.freeResidualMax)||Math.abs(r.freeResidualMax)>1e-6*Math.max(1,f.loadScale)||!cyclicWrenchOK(r.equilibriumWrench))throw Error('Actual spatial frame or dimensioned equilibrium did not converge.');
 return f;
}
export async function runNativeCyclicReference(input,{solveTrial,getWasm}={}){
 const body={schema:'authored-cyclic-rust-condensed/v1',method:NATIVE_CYCLIC_METHOD,lawBasis:CYCLIC_BILINEAR_BASIS,engineeringQualified:false,sourceRelease:'BLOCKED',nativeKernelSha256:NATIVE_CYCLIC_SHA256,inputSha256:await sha(input),loadFactors:input.loadFactors,history:[],status:'REFERENCE_REJECTED',unilateralSeparationBasis:'Reverse yield integrated to zero support force before opening; no tensile reaction or post-separation plastic flow.',reactionBasis:'Native coupled solution; signed support forces applied to actual linear spatial frame for recovery and displacement/wrench verification.'};
 const finish=async(reason=null)=>{const result={...body,reason,acceptedSteps:body.history.length};return {...result,resultSha256:await sha(result)};};
 try{
  const laws=validateCyclicInput(input),{geometry,settings,loadFactors,iterationLimit}=input;
  if(typeof solveTrial!=='function')throw Error('Actual frame solver is required.');
  // Exact static condensation is valid only with a linear surrounding frame;
  // preserve other contacts and offer the existing nonlinear-frame route.
  if(settings.contacts.some(c=>c.bilateral!==true||c.frictionCoefficient!==0||c.gapMm!==0||(c.settlementMm??0)!==0))throw Error('Native condensed method needs a linear surrounding frame; existing unilateral, gapped, settled or frictional contact remains available in the existing precision-frame method.');
  const trial=async(factor,forces)=>{
   const request={methodId:'spatial-frame-3d',input:{geometry,settings:{...settings,includeNodeLoads:true,nodeLoadTerms:loadTerms(laws,forces),incrementalContact:true,modalAnalysis:false,caseMechanicalFactor:1,caseThermalFactor:0,accelerationMmS2:settings.accelerationMmS2.map(v=>v*factor)}}};
   return verifyFrame(await solveTrial(request));
  };
  const zeros=laws.map(()=>0),fzero=await trial(0,zeros),u0=actualDisplacements(fzero.results,laws);
  if(u0.some(v=>!near(v,0,1e-8,0)))throw Error('Nonzero unloaded displacement prevents exact linear condensation.');
  const base=await trial(1,zeros),q0=actualDisplacements(base.results,laws);
  const columns=[];
  for(let j=0;j<laws.length;j++){
   const forces=zeros.map((_,i)=>i===j?1:0),f=await trial(0,forces);
   columns.push(actualDisplacements(f.results,laws).map((v,i)=>v-u0[i]));
  }
  const C=laws.map((_,i)=>columns.map(c=>c[i]));
  if(C.some((row,i)=>!(row[i]>0)||row.some((v,j)=>!near(v,C[j][i],1e-11,1e-7))))throw Error('Frame influence matrix failed positive direct flexibility/reciprocity; check authored DOFs and model.');
  body.influence={matrixMmPerN:C,gravityDisplacementMm:q0,unloadedDisplacementMm:u0,calibration:'Actual precision frame, zero load, unit gravity, one signed unit force per authored normal; no fitted stiffness.'};
  const native=await solveNativeCyclicMatrix({C,q0,laws,loadFactors,iterationLimit},getWasm);
  let p=zeros;
  for(const [i,rows] of native.history.entries()){
   const frame=await trial(loadFactors[i],rows.map(r=>r.reactionN)),q=actualDisplacements(frame.results,laws);
   const lawChecks=rows.map((r,j)=>{
    const l=laws[j],stress=l.k1*(q[j]-r.plasticDisplacementMm);
    const constitutiveResidualN=r.branch==='OPEN'?Math.max(0,r.plasticDisplacementMm-q[j])*l.k1:stress+r.reactionN;
    return {...r,id:l.id,nodeId:l.nodeId,normal:l.normal,actualReactionN:r.reactionN,frameRecoveredQMm:q[j],displacementResidualMm:q[j]-r.qMm,forceResidualN:constitutiveResidualN,plasticIncrementMm:r.plasticDisplacementMm-p[j],active:r.branch!=='OPEN'};
   });
   if(lawChecks.some(r=>!near(r.frameRecoveredQMm,r.qMm,1e-7,1e-8)||!near(r.forceResidualN,0,1e-5,0)||r.yieldResidualN>1e-5))return finish('Step '+(i+1)+': recovered frame displacement or constitutive force disagrees; prior accepted states retained.');
   p=rows.map(r=>r.plasticDisplacementMm);
   body.history.push({step:i+1,loadFactor:loadFactors[i],iterations:Math.max(...rows.map(r=>r.iterations)),lawChecks,equilibrium:frame.results.equilibriumWrench,frame});
  }
  if(native.code!==0)return finish('Native consistent equilibrium iteration budget exhausted at step '+native.failedStep+'; previous accepted states retained.');
  body.status='REFERENCE_CALCULATED';return finish();
 }catch(e){return finish(e.message);}
}

import {scalableAffineUniqueness,affineBranchNoise,selectScalableBranch} from './affineContactActiveSet.js';
import {recoverAffineCompliance,dot3,add3,scale3,norm3,near3,validContactFrame,nodeDisplacement,finite3,tangent3} from './affineContactCompliance.js';
const OPEN=0,STICK=1,POS=2,NEG=3,NORMAL=4;
const active=b=>b!==OPEN,slip=b=>b===POS||b===NEG,sign=b=>b===POS?1:-1;
const kind=b=>['OPEN','STICK','SLIP_POSITIVE','SLIP_NEGATIVE','NORMAL'][b];
const fracNoise=128*Number.EPSILON;
const near=(a,b,t)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=t;
// Small mixed normal/tangential equilibrium system with row-scaled partial
// pivoting. An inadmissible/singular branch is never accepted.
function linearSolve(A,b){
 const M=A.map((r,i)=>{const scale=Math.max(...r.map(Math.abs));return [...r,b[i]].map(v=>v/scale);});
 const n=b.length;
 for(let k=0;k<n;k++){
  let p=k;for(let i=k+1;i<n;i++)if(Math.abs(M[i][k])>Math.abs(M[p][k]))p=i;
  if(!Number.isFinite(M[p][k])||Math.abs(M[p][k])<=64*Number.EPSILON)return null;
  [M[k],M[p]]=[M[p],M[k]];
  for(let i=k+1;i<n;i++){const s=M[i][k]/M[k][k];for(let j=k;j<=n;j++)M[i][j]-=s*M[k][j];}
 }
 const x=Array(n).fill(0);
 for(let i=n-1;i>=0;i--)x[i]=(M[i][n]-M[i].slice(i+1,n).reduce((s,v,j)=>s+v*x[i+1+j],0))/M[i][i];
 return x.every(Number.isFinite)?x:null;
}
const modes=contacts=>contacts.reduce((r,c)=>r.flatMap(row=>(c.frictionCoefficient>0?[OPEN,STICK,POS,NEG]:[OPEN,NORMAL]).map(b=>[...row,b])),[[]]);
function branchAt(c,C,br,p,t){
 const n=c.length,U=C.free(t),A=[],rhs=[];
 const forceRow=(i,d)=>[...C.CN[i].map(v=>dot3(d,v)),...C.CT[i].map(v=>dot3(d,v))];
 for(let i=0;i<n;i++){
  const row=active(br[i])?forceRow(i,C.normals[i]):Array(2*n).fill(0);
  row[i]+=active(br[i])?(c[i].normalStiffnessNPerMm==null?0:1/c[i].normalStiffnessNPerMm):1;
  A.push(row);rhs.push(active(br[i])?c[i].settlementMm-c[i].gapMm-dot3(C.normals[i],U[i]):0);
 }
 for(let i=0;i<n;i++){
  const row=br[i]===STICK?forceRow(i,C.tangents[i]):Array(2*n).fill(0);
  row[n+i]+=br[i]===STICK?1/c[i].tangentialStiffnessNPerMm:1;
  if(slip(br[i]))row[i]=-sign(br[i])*c[i].frictionCoefficient;
  A.push(row);rhs.push(br[i]===STICK?p[i]-dot3(C.tangents[i],U[i]):0);
 }
 const x=linearSolve(A,rhs);if(!x)return null;
 const r=x.slice(0,n),f=x.slice(n),u=C.displacement(t,r,f);
 const next=c.map((d,i)=>br[i]===STICK?p[i]:dot3(C.tangents[i],u[i])+(slip(br[i])?f[i]/d.tangentialStiffnessNPerMm:0));
 return {r,f,u,p:next,gap:c.map((d,i)=>dot3(u[i],C.normals[i])-(d.settlementMm-d.gapMm))};
}
function sameState(a,b,tolN,tolU){
 return a.r.every((v,i)=>near(v,b.r[i],tolN)&&near(a.f[i],b.f[i],tolN)&&near(a.p[i],b.p[i],tolU)&&near3(a.u[i],b.u[i],tolU));
}
function interval(c,br,a,b,tolN,tolU){
 let fraction=1;
 // Roundoff scaled to structural/contact state, capped by the authored
 // verification tolerances. Do not accept a negative physical margin merely
 // because the user selected a loose contact tolerance.
 const {u:noiseU,n:noiseN}=affineBranchNoise(c,a,b,tolN,tolU);
 const restrict=(x,y,noise)=>{
  if(x< -noise)return false;
  const v=Math.abs(x)<=noise?0:x,w=Math.abs(y)<=noise?0:y;
  if(w<0){if(v<=0)return false;fraction=Math.min(fraction,v/(v-w));}
  return true;
 };
 for(let i=0;i<c.length;i++){
  if(active(br[i])?!restrict(a.r[i],b.r[i],noiseN):!restrict(a.gap[i],b.gap[i],noiseU))return 0;
  if(br[i]===STICK){
   for(const s of [-1,1])if(!restrict(c[i].frictionCoefficient*a.r[i]+s*a.f[i],c[i].frictionCoefficient*b.r[i]+s*b.f[i],noiseN))return 0;
  }else if(slip(br[i])){
   const d=sign(br[i])*(b.p[i]-a.p[i]),round=256*Number.EPSILON*Math.max(Number.MIN_VALUE,Math.abs(a.p[i]),Math.abs(b.p[i]));
   if(d>round)return 0;
  }
 }
 return fraction;
}
function reference(C,state,i,b){
 return active(b)?add3(C.anchors[i],scale3(C.tangents[i],state.p[i])):state.u[i];
}
function actualState(frame,c,C){
 const rows=new Map(frame?.results?.contact?.records?.map(r=>[r.id,r])??[]);
 if(rows.size!==c.length)return null;
 const rs=c.map(d=>rows.get(d.id)),u=c.map(d=>nodeDisplacement(frame,d));
 if(rs.some(r=>!r||!finite3(r.frictionGlobalN))||!u.every(finite3))return null;
 return {r:rs.map(r=>r.normalReactionN),f:rs.map((r,i)=>dot3(r.frictionGlobalN,C.tangents[i])),u,
  p:rs.map((r,i)=>dot3(r.active&&finite3(r.plasticReferenceMm)?r.plasticReferenceMm:u[i],C.tangents[i])),rs};
}
// Explicit affine leg, unilateral normal law (finite; or ≤3 ideal/mixed),
// proven collinear slip subspace. Null leaves the legacy continuation policy entirely unchanged.
export function solveAffineContactPath({previous,previousReceipt,mapped,settings,interpolate,solve}){
 if(!interpolate||!validContactFrame(previous)||!mapped.some(c=>c.frictionCoefficient>0)||
    mapped.length>3&&mapped.some(c=>c.normalStiffnessNPerMm==null)||
    mapped.some(c=>c.bilateral||c.normalStiffnessNPerMm!=null&&!(c.normalStiffnessNPerMm>0)||c.frictionCoefficient>0&&!(c.tangentialStiffnessNPerMm>0)))return null;
 const c=mapped,tolN=settings.contactToleranceN??1e-6,tolU=settings.contactToleranceMm??1e-7,budget=settings.contactMaxIterations??80;
 if(!Number.isInteger(budget)||budget<3+6*c.length+2||!(tolN>0)||!(tolU>0))return null;
 let probes=0;
 const inspect=(at,contacts)=>{if(probes>=budget)return null;probes++;try{return solve(at,contacts);}catch{return null;}};
 try{
  const C=recoverAffineCompliance({contacts:c,previous,interpolate,inspect});
  if(!C)return null;
  const scalable=c.length>3,uniqueness=scalable?scalableAffineUniqueness(c,C):null;
  if(scalable&&!uniqueness)return null;
  let evaluations=0;
  let state=actualState(previous,c,C),accepted=previous,start=0,refs=null,oldBranch=null;
  if(!state)return null;
  const priorSegments=previousReceipt?.coverage==='CERTIFIED_AFFINE_COLLINEAR_CONTACT_PATH'?previousReceipt.segments?.at(-1)?.contacts:[];
  const initial=state.rs.map((r,i)=>{
   const prev=priorSegments?.find(d=>d.id===c[i].id);
   if(prev&&prev.tangentDirection&&near3(prev.tangentDirection,C.tangents[i],1e-10))return ['OPEN','STICK','SLIP_POSITIVE','SLIP_NEGATIVE','NORMAL'].indexOf(prev.branch);
   return r.active?(c[i].frictionCoefficient>0?(r.mode==='SLIP'?(state.f[i]>0?POS:NEG):STICK):NORMAL):OPEN;
  });
  const work=new Map(c.map(d=>[d.id,0])),events=[],tangentialEvents=[],acceptedEventFrames=[],segments=[],all=scalable?null:modes(c);
  // Real all-contact equilibrium at every accepted midpoint/boundary.
  // At cap equality the static solver may label STICK; the physical
  // directional mode is retained separately. If the incremental solve
  // fails, verify the same predicted physically-admissible equilibrium
  // using the predicted plastic reference; never accept a guessed state.
  function checkpoint(at,predict,from,br){
   const configs=[c.map((d,i)=>({...d,referenceDisplacementMm:reference(C,from,i,br[i])})),
    c.map((d,i)=>({...d,referenceDisplacementMm:reference(C,predict,i,br[i])}))];
   for(const mapped of configs){
    const frame=inspect(interpolate(at),mapped);
    if(!validContactFrame(frame))continue;
    const q=actualState(frame,c,C);
    if(!q||!sameState(q,predict,tolN,tolU))continue;
    if(q.rs.some((r,i)=>!near3(r.frictionGlobalN,scale3(C.tangents[i],predict.f[i]),tolN)||
      Math.abs(predict.r[i])>tolN&&c[i].frictionCoefficient>0&&(!finite3(r.plasticReferenceMm)||!near3(tangent3(r.plasticReferenceMm,C.normals[i]),reference(C,predict,i,br[i]),tolU))))continue;
    return {frame,mapped};
   }
   return null;
  }
  while(start<1){
   let best=null,ambiguous=false;
   if(scalable){
    best=selectScalableBranch({contacts:c,initial:oldBranch??initial,at:(br,toEnd)=>branchAt(c,C,br,state.p,toEnd?1:start),
     admissible:a=>sameState(a,state,tolN,tolU),interval:(br,a,b)=>interval(c,br,a,b,tolN,tolU),tolN,tolU});
    evaluations+=best?.evaluated??0;
   }else for(const br of all){
    const a=branchAt(c,C,br,state.p,start),b=branchAt(c,C,br,state.p,1);
    if(!a||!b||!sameState(a,state,tolN,tolU))continue;
    const fraction=interval(c,br,a,b,tolN,tolU);
    if(!(fraction>fracNoise))continue;
    if(best){
     const common=start+(1-start)*Math.min(fraction,best.fraction)*.5;
     const x=branchAt(c,C,br,state.p,common),y=branchAt(c,C,best.br,state.p,common);
     if(!x||!y||!sameState(x,y,tolN,tolU)){ambiguous=true;break;}
    }
    if(!best||fraction>best.fraction)best={br,a,b,fraction};
   }
   if(!best||ambiguous)return null;
   const {br,a,fraction}=best,end=fraction>=1-fracNoise?1:start+(1-start)*fraction;
   if(!(end>start))return null;
   const b=branchAt(c,C,br,state.p,end),mid=branchAt(c,C,br,state.p,(start+end)/2);
   if(!b||!mid||!checkpoint((start+end)/2,mid,a,br))return null;
   const next=checkpoint(end,b,a,br);if(!next)return null;
   const old=oldBranch??initial,normalEvents=[],legWork=Array(c.length).fill(0);
   for(let i=0;i<c.length;i++){
    if(active(old[i])!==active(br[i])){
     const q=actualState(accepted,c,C),clearance=dot3(q.u[i],C.normals[i])-(c[i].settlementMm-c[i].gapMm);
     if(Math.abs(clearance)>tolU||Math.abs(q.r[i])>tolN||norm3(q.rs[i].frictionGlobalN)>tolN)return null;
     events.push({id:c[i].id,kind:active(br[i])?'SEAT':'LIFT_OFF',fraction:start,bracket:[start,start],clearanceMm:clearance,normalReactionN:q.r[i],frictionGlobalN:q.rs[i].frictionGlobalN,referenceDisplacementMm:q.u[i]});
     normalEvents.push(c[i].id);
    }
    if(old[i]!==br[i]&&active(old[i])&&active(br[i])&&c[i].frictionCoefficient>0){
     const q=actualState(accepted,c,C),r=q.rs[i];
     tangentialEvents.push({id:c[i].id,fraction:start,from:kind(old[i]),to:kind(br[i]),tangentDirection:C.tangents[i],frictionN:q.f[i],normalReactionN:q.r[i],frictionGlobalN:r.frictionGlobalN,plasticReferenceMm:r.plasticReferenceMm,displacementMm:q.u[i],equilibriumStatus:accepted.status,contactConverged:accepted.results.contact.converged});
    }
    if(slip(br[i])){
     const d=-.5*(a.f[i]+b.f[i])*(b.p[i]-a.p[i]);
     if(!Number.isFinite(d)||d< -256*Number.EPSILON*Math.max(Number.MIN_VALUE,Math.abs(a.f[i]*a.p[i]),Math.abs(b.f[i]*b.p[i])))return null;
     legWork[i]=Math.max(0,d);work.set(c[i].id,work.get(c[i].id)+legWork[i]);
    }
   }
   if(normalEvents.length)acceptedEventFrames.push({fraction:start,eventIds:normalEvents,frame:accepted});
   segments.push({from:start,to:end,contacts:c.map((d,i)=>({id:d.id,branch:kind(br[i]),tangentDirection:C.tangents[i],frictionN:[a.f[i],b.f[i]],plasticReferenceAlongMm:[a.p[i],b.p[i]],plasticWorkNmm:legWork[i]}))});
   state=b;accepted=next.frame;refs=next.mapped;oldBranch=br;start=end;
  }
  return {frame:accepted,mapped:refs,continuousWork:work,eventReceipt:{status:'BRACKETED_NORMAL_EVENTS',coverage:'CERTIFIED_AFFINE_COLLINEAR_CONTACT_PATH',
   workBasis:'PIECEWISE_AFFINE_COULOMB_PLASTIC_WORK',probeCalls:probes,budget,events,acceptedEventFrames,tangentialEvents,segments,
   ...(scalable?{scalableBranchProof:{...uniqueness,branchEvaluations:evaluations,enumeratedCartesianProduct:false}}:{})},warnings:[]};
 }catch{return null;}
}

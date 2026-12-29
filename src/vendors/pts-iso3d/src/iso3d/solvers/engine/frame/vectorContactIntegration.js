const norm=v=>Math.hypot(v[0],v[1]),sub=(a,b)=>a.map((v,i)=>v-b[i]);
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1],cross=(a,b)=>a[0]*b[1]-a[1]*b[0];
function solve2(H,g,lambda=0){
 const a=H[0][0]+lambda,b=H[0][1],d=H[1][1]+lambda,det=a*d-b*b;
 if(!(det>0))throw Error('Singular tangent compliance');
 return [(d*g[0]-b*g[1])/det,(a*g[1]-b*g[0])/det];
}
/** Moreau incremental return map in the recovered SPD complementary-energy
 * metric. Positive multiplier lambda enforces the Coulomb disk boundary and
 * dp=-lambda f follows the actual friction direction. */
function advance(H,p,free,cap){
 const g=sub(p,free),trial=solve2(H,g),mag=norm(trial);
 if(mag<=cap)return {f:trial,p,slip:0};
 let lo=0,hi=norm(g)/cap,lambda=(hi+lo)/2,f;
 // Derivative of ||(H+lambda I)^-1 g|| is strictly negative for SPD
 // compliance. Newton steps inside a monotone bracket remain robust for
 // the highly anisotropic axial versus flexural compliance of piping.
 for(let k=0;k<64;k++){
  f=solve2(H,g,lambda);const m=norm(f);
  if(Math.abs(m-cap)<=128*Number.EPSILON*Math.max(cap,m))break;
  if(m>cap)lo=lambda;else hi=lambda;
  const derivative=-dot(f,solve2(H,f,lambda))/m;
  const next=lambda-(m-cap)/derivative;
  lambda=next>lo&&next<hi?next:(lo+hi)/2;
 }
 f=solve2(H,g,lambda);const m=norm(f);
 if(!Number.isFinite(m)||Math.abs(m-cap)>512*Number.EPSILON*Math.max(m,cap))throw Error('Tangent disk return map did not converge');
 const dp=f.map(x=>-lambda*x);
 return {f,p:p.map((x,i)=>x+dp[i]),slip:lambda*m};
}
/** Finite subincrement estimate on one complete affine leg. A changing cap
 * integrates as mean cap × plastic arc increment. Refinement differences,
 * not a scalar exact label, determine the numerical estimate's scope. */
function integrate(C,n){
 let p=[...C.p],f=[...C.f],work=0,slipSubsteps=0,rotatingSlipSubsteps=0,lastMode='STICK',mid;
 let oldCap=C.cap(0);
 for(let i=1;i<=n;i++){
  const t=i/n,cap=C.cap(t),q=advance(C.H,p,C.free(t),cap);
  if(q.slip>0){
   work+=.5*(oldCap+cap)*q.slip;slipSubsteps++;
   if(norm(f)>0&&Math.abs(cross(f,q.f))>128*Number.EPSILON*norm(f)*norm(q.f))rotatingSlipSubsteps++;
  }
  p=q.p;f=q.f;oldCap=cap;lastMode=q.slip>0?'SLIP':'STICK';
  if(i===n/2)mid={fraction:.5,p:[...p],f:[...f],work,mode:lastMode};
 }
 return {subdivisions:n,mid,end:{fraction:1,p:[...p],f:[...f],work,mode:lastMode},slipSubsteps,rotatingSlipSubsteps};
}
const delta=(a,b)=>Math.max(...sub(a,b).map(Math.abs));
function estimateDifference(a,b,C,tolN,tolU){
 // Internal numerical refinement objective, not a new configurable
 // structural/contact tolerance: target 0.1% of local nonzero response,
 // with small-component floors at 0.001% of physical path scales.
 const forceScale=Math.max(C.cap(0),C.cap(1)),lengthScale=Math.max(norm(C.p),norm(C.free(0)),norm(C.free(1)),norm(sub(C.free(1),C.free(0))));
 const workScale=forceScale*lengthScale;
 const differences=[a.mid,a.end].map((x,i)=>{
  const y=[b.mid,b.end][i];
  const df=delta(x.f,y.f),dp=delta(x.p,y.p),dw=Math.abs(x.work-y.work);
  const errF=Math.max(...y.f.map((v,j)=>Math.abs(v-x.f[j])/Math.max(tolN,1e-3*Math.abs(v),1e-5*forceScale)));
  const errP=Math.max(...y.p.map((v,j)=>Math.abs(v-x.p[j])/Math.max(tolU,1e-3*Math.abs(v),1e-5*lengthScale)));
  const errW=dw/Math.max(tolN*tolU,1e-3*Math.abs(y.work),1e-5*workScale);
  return {fraction:y.fraction,maxTangentForceDifferenceN:df,maxPlasticReferenceDifferenceMm:dp,plasticWorkDifferenceNmm:dw,scaledDifference:Math.max(errF,errP,errW)};
 });
 return {coarse:a.subdivisions,fine:b.subdivisions,differences,scaledMax:Math.max(...differences.map(d=>d.scaledDifference))};
}
export function estimateVectorContactLeg(C,tolN,tolU){
 const levels=[],comparisons=[];let before=null,last=null;
 // At least two consecutive refinement comparisons, independent of the
 // structural solve budget. Limit arithmetic work and decline unsupported
 // paths instead of returning an unproved estimate as convergence.
 for(let n=16;n<=32768;n*=2){
  const a=integrate(C,n);
  if(!Number.isFinite(a.end.work)||a.end.work<0)throw Error('Nonfinite plastic work');
  const level={subdivisions:n,mid:a.mid,end:a.end,slipSubsteps:a.slipSubsteps,rotatingSlipSubsteps:a.rotatingSlipSubsteps};
  levels.push(level);
  if(last){
   const d=estimateDifference(last,a,C,tolN,tolU);
   comparisons.push(d);
   if(before&&d.scaledMax<=1&&before.scaledMax<=2)return {path:a,levels,comparisons};
   before=d;
  }
  last=a;
 }
 return null;
}

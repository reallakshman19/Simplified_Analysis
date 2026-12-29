/** Independent analytical 2D Euler–Bernoulli flexibility oracle, signed gravity
 * and one or two explicit finite kinematic-hardening support springs.
 * Geometry is real 3D frame data; oracle enumerates compatible elastic/open/
 * yielded branch equations, no solver output or production return-map imported.
 * C22: opening after deep compression integrates reverse yield to zero force;
 * previous pre-C22 oracle retained p on opening and reported K1 as tangent.
 */
export const cyclicBenchmark=Object.freeze({E:200000,L:2000,D:114.3,t:6,rho:7850,g:9.80665,poisson:.3,k1:1000,k2:100,fy:30});
const {E,L,D,t,rho,g,poisson,k1,k2,fy}=cyclicBenchmark;
const area=Math.PI/4*(D*D-(D-2*t)**2),I=Math.PI/64*(D**4-(D-2*t)**4),massKg=area*L*rho/1e9,w=massKg*g/L;
export const cyclicFactors=[0,.1,1,2,1.95,1,0,-1,-2,-1.95,0,1];
export function cyclicFixture({direction='DOUBLE_ACTING',coupled=false,reverseNormal=false,loadFactors=cyclicFactors,iterationLimit=32}={}){
 const x=coupled?[0,L/2,L]:[0,L],ids=coupled?['A','C','B']:['A','B'];
 const geometry={unit:'mm',nodes:x.map((a,i)=>({id:ids[i],x:a,y:0,z:0,restraint:i===0?'ANCHOR':'FREE'})),segments:x.slice(1).map((a,i)=>({id:'P'+i,startNodeId:ids[i],endNodeId:ids[i+1],type:'PIPE',diameter:D,thickness:t,material:'Carbon Steel',meta:{pipe:{od_mm:D,wall_mm:t},massKg:massKg*(a-x[i])/L,fluidDensityKgM3:0,insulationMm:0,explicitModulusOverride:true,modulusMPa:E,poisson,densityKgM3:rho}}))};
 const laws=(coupled?['C','B']:['B']).map((nodeId,i)=>({id:'LAW-'+nodeId,nodeId,direction,sourceCosines:[0,0,reverseNormal?-1:1],k1NPerMm:k1*(coupled&&i===0?1.2:1),k2NPerMm:k2*(coupled&&i===0?1.5:1),fyN:fy*(coupled&&i===0?.7:1),cyclicBasis:'EXPLICIT_KINEMATIC_HARDENING'}));
 const settings={linearSolver:'sparse',thermalEnabled:false,pressureMPa:0,includeNodeLoads:false,includeMovements:false,accelerationMmS2:[0,0,-1000*g],contacts:[]};
 return {geometry,settings,laws,loadFactors:[...loadFactors],iterationLimit};
}
const branchOptions=['OPEN','ELASTIC','YIELD_NEGATIVE','YIELD_POSITIVE'];
const compliance=(x,a)=>Math.min(x,a)**2*(3*Math.max(x,a)-Math.min(x,a))/(6*E*I);
const free=(x,f)=>-f*w*x*x*(6*L*L-4*L*x+x*x)/(24*E*I);
function linearSolve(A,b){
 if(b.length===1)return [b[0]/A[0][0]];
 const d=A[0][0]*A[1][1]-A[0][1]*A[1][0];return [(b[0]*A[1][1]-b[1]*A[0][1])/d,(A[0][0]*b[1]-A[1][0]*b[0])/d];
}
export function cyclicOracle(input){
 const law=input.laws.map(l=>({id:l.id,x:input.geometry.nodes.find(n=>n.id===l.nodeId).x,k:l.k1NPerMm,t:l.k2NPerMm,fy:l.fyN,n:l.sourceCosines[2]*(l.direction==='NEGATIVE_FREE'?-1:1),bilat:l.direction==='DOUBLE_ACTING'}));
 const C=law.map(l=>law.map(r=>l.n*r.n*compliance(l.x,r.x)));
 let p=law.map(()=>0),diss=law.map(()=>0);
 return input.loadFactors.map(f=>{
  const u0=law.map(l=>l.n*free(l.x,f));
  const separation=law.map((l,i)=>Math.max(p[i],-l.fy/(l.k*l.t/(l.k-l.t))));
  const candidates=law.length===1?branchOptions.map(b=>[b]):branchOptions.flatMap(a=>branchOptions.map(b=>[a,b]));
  let accepted;
  for(const b of candidates){
   // On each kinematic branch the restoring stress is affine in q; solve
   // coupled frame flexibility and then independently check branch inequalities.
   const slopes=b.map((v,i)=>v==='OPEN'?0:v==='ELASTIC'?law[i].k:law[i].t);
   const intercept=b.map((v,i)=>v==='OPEN'?0:v==='ELASTIC'?-law[i].k*p[i]:(v==='YIELD_POSITIVE'?1:-1)*law[i].fy*(1-law[i].t/law[i].k));
   const q=linearSolve(C.map((r,i)=>r.map((c,j)=>(i===j?1:0)+c*slopes[j])),u0.map((u,i)=>u-C[i].reduce((s,c,j)=>s+c*intercept[j],0)));
   const stress=q.map((u,i)=>slopes[i]*u+intercept[i]),next=q.map((u,i)=>b[i]==='OPEN'?separation[i]:b[i]==='ELASTIC'?p[i]:u-stress[i]/law[i].k);
   if(!b.every((v,i)=>{
    const l=law[i],H=l.k*l.t/(l.k-l.t),xi=stress[i]-H*next[i],dp=next[i]-p[i];
    const tolerance=1e-7;
    if(v==='OPEN')return !l.bilat&&q[i]>=separation[i]-tolerance;
    if(!l.bilat&&(stress[i]>tolerance||q[i]>separation[i]+tolerance))return false;
    if(v==='ELASTIC')return Math.abs(xi)<=l.fy+tolerance;
    return v==='YIELD_POSITIVE'?dp>tolerance&&Math.abs(xi-l.fy)<=tolerance:dp< -tolerance&&Math.abs(xi+l.fy)<=tolerance;
   }))continue;
   accepted={branches:b,q,stress,next,slopes};break;
  }
  if(!accepted)throw Error('No analytical compatible kinematic branch');
  const {branches,q,stress,next,slopes}=accepted;
  diss=diss.map((d,i)=>d+law[i].fy*Math.abs(next[i]-p[i]));p=next;
  const R=stress.map((v,i)=>-v*law[i].n),rootZ=massKg*g*f-R.reduce((s,v)=>s+v,0),rootMomentY=-massKg*g*f*L/2+R.reduce((s,v,i)=>s+v*law[i].x,0);
  return {f,rootZ,rootMomentY,laws:law.map((l,i)=>({id:l.id,branch:branches[i],qMm:q[i],reactionN:-stress[i],tangentNPerMm:slopes[i],plasticDisplacementMm:p[i],backstressN:l.k*l.t/(l.k-l.t)*p[i],dissipationNmm:diss[i]}))};
 });
}

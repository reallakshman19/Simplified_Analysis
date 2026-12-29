/**
 * Independent signed Euler-Bernoulli beam flexibility and affine contact
 * equilibrium fixture, C22. No app solver or constitutive return map imported.
 * Force unknowns include real added surrounding unilateral gap contacts.
 */
const E=200000,L=2000,D=114.3,t=6,rho=7850,g=9.80665;
const A=Math.PI/4*(D*D-(D-2*t)**2),I=Math.PI/64*(D**4-(D-2*t)**4);
const mass=A*L*rho/1e9,w=mass*g/L;
export const paths=[
 [0,.1,2,1.95,1,0,-1,-2,-1.95,0,2],
 [0,4,3.9,2.5,1,0,-2,0,3],
 [0,-2,2.5,0,-2,2.5,0,-1.5],
 [0,1.5,-1.5,1.5,-1.5,0,.3,-.3,2],
 [0,.05,.2,3.5,3.45,0,-3.5,0,1.8,-1.8,0,2.2],
];
export const variants=[
 {id:'bilateral-single',directions:['DOUBLE_ACTING'],stations:[L]},
 {id:'bilateral-coupled',directions:['DOUBLE_ACTING','DOUBLE_ACTING'],stations:[L/2,L]},
 {id:'unilateral-deep',directions:['POSITIVE_FREE'],stations:[L]},
 {id:'unilateral-negative-coupled',directions:['NEGATIVE_FREE','NEGATIVE_FREE'],stations:[L/2,L]},
 {id:'coupled-finite-gap',directions:['DOUBLE_ACTING','POSITIVE_FREE'],stations:[L/3,L],external:{x:2*L/3,gapMm:.07,settlementMm:.01,k:650}},
 {id:'coupled-ideal-gap',directions:['POSITIVE_FREE','DOUBLE_ACTING'],stations:[L/3,L],external:{x:2*L/3,gapMm:.08,settlementMm:0,k:null}},
];
export const cyclicC22Cases=variants.flatMap(v=>paths.map((path,j)=>({id:v.id+'-'+(j+1),variant:v,path})));
export function c22Fixture({variant,path},iterationLimit=32){
 const x=[0,...new Set([...variant.stations,...(variant.external?[variant.external.x]:[])])].sort((a,b)=>a-b),nodes=x.map((v,i)=>({id:i===0?'A':'N'+i,x:v,y:0,z:0,restraint:i===0?'ANCHOR':'FREE'}));
 const at=a=>nodes.find(n=>n.x===a).id;
 const segments=x.slice(1).map((a,i)=>({id:'P'+i,startNodeId:nodes[i].id,endNodeId:nodes[i+1].id,type:'PIPE',diameter:D,thickness:t,material:'Carbon Steel',meta:{pipe:{od_mm:D,wall_mm:t},massKg:mass*(a-x[i])/L,fluidDensityKgM3:0,insulationMm:0,explicitModulusOverride:true,modulusMPa:E,poisson:.3,densityKgM3:rho}}));
 const laws=variant.stations.map((a,i)=>({id:'LAW-'+i,nodeId:at(a),direction:variant.directions[i],sourceCosines:[0,0,1],k1NPerMm:i===0?1000:1250,k2NPerMm:i===0?100:170,fyN:i===0?30:21,cyclicBasis:'EXPLICIT_KINEMATIC_HARDENING'}));
 const e=variant.external,contacts=e?[{id:'SURROUNDING-GAP',nodeId:at(e.x),normal:[0,0,1],bilateral:false,gapMm:e.gapMm,settlementMm:e.settlementMm,frictionCoefficient:0,...(e.k==null?{}:{normalStiffnessNPerMm:e.k})}]:[];
 return {geometry:{unit:'mm',nodes,segments},settings:{linearSolver:'sparse',accelerationMmS2:[0,0,-1000*g],thermalEnabled:false,pressureMPa:0,includeNodeLoads:false,includeMovements:false,contacts},laws,loadFactors:[...path],iterationLimit};
}
const compliance=(x,a)=>Math.min(x,a)**2*(3*Math.max(x,a)-Math.min(x,a))/(6*E*I);
const free=(x,f)=>-f*w*x*x*(6*L*L-4*L*x+x*x)/(24*E*I);
function linear(A,b){
 const n=b.length,M=A.map((r,i)=>[...r,b[i]]);
 for(let j=0;j<n;j++){
  let p=j;for(let i=j+1;i<n;i++)if(Math.abs(M[i][j])>Math.abs(M[p][j]))p=i;
  if(Math.abs(M[p][j])<1e-14)return null;
  [M[j],M[p]]=[M[p],M[j]];
  for(let i=j+1;i<n;i++){const c=M[i][j]/M[j][j];for(let k=j;k<=n;k++)M[i][k]-=c*M[j][k];}
 }
 const q=Array(n).fill(0);for(let i=n-1;i>=0;i--)q[i]=(M[i][n]-q.slice(i+1).reduce((s,v,j)=>s+v*M[i][i+1+j],0))/M[i][i];return q;
}
const combinations=lists=>lists.reduce((acc,items)=>acc.flatMap(row=>items.map(v=>[...row,v])),[[]]);
export function c22Oracle(input){
 const station=id=>input.geometry.nodes.find(n=>n.id===id).x;
 const laws=input.laws.map(l=>({kind:'LAW',id:l.id,x:station(l.nodeId),n:l.sourceCosines[2]*(l.direction==='NEGATIVE_FREE'?-1:1),k1:l.k1NPerMm,k2:l.k2NPerMm,fy:l.fyN,bilateral:l.direction==='DOUBLE_ACTING',H:l.k1NPerMm*l.k2NPerMm/(l.k1NPerMm-l.k2NPerMm)}));
 const surrounding=input.settings.contacts.map(c=>({kind:'CONTACT',id:c.id,x:station(c.nodeId),n:c.normal[2],plane:(c.settlementMm??0)-c.gapMm,k:c.normalStiffnessNPerMm??null}));
 const rows=[...laws,...surrounding],C=rows.map(a=>rows.map(b=>a.n*b.n*compliance(a.x,b.x)));
 let plastic=laws.map(()=>0),energy=laws.map(()=>0);
 const sets=rows.map(r=>r.kind==='CONTACT'?['OPEN','NORMAL']:r.bilateral?['ELASTIC','YIELD_NEGATIVE','YIELD_POSITIVE']:['OPEN','ELASTIC','YIELD_NEGATIVE','YIELD_POSITIVE']);
 return input.loadFactors.map(f=>{
  const d=rows.map(r=>r.n*free(r.x,f)),opening=laws.map((l,i)=>Math.max(plastic[i],-l.fy/l.H));
  let solution;
  for(const modes of combinations(sets)){
   // Solve in forces, not displacements, so an ideal surrounding contact
   // can impose q=plane directly without fictitious stiffness.
   const mat=[],rhs=[];
   for(const [i,r] of rows.entries()){
    const b=modes[i],identity=rows.map((_,j)=>i===j?1:0);
    if(b==='OPEN'){mat.push(identity);rhs.push(0);continue;}
    if(r.kind==='CONTACT'){
     if(r.k==null){mat.push(C[i]);rhs.push(r.plane-d[i]);}
     else{mat.push(identity.map((v,j)=>v+r.k*C[i][j]));rhs.push(r.k*(r.plane-d[i]));}
    }else{
     const elastic=b==='ELASTIC',k=elastic?r.k1:r.k2;
     const intercept=elastic?-r.k1*plastic[i]:(b==='YIELD_POSITIVE'?1:-1)*r.fy*(1-r.k2/r.k1);
     mat.push(identity.map((v,j)=>v+k*C[i][j]));rhs.push(-k*d[i]-intercept);
    }
   }
   const R=linear(mat,rhs);if(!R)continue;
   const q=d.map((a,i)=>a+C[i].reduce((s,b,j)=>s+b*R[j],0));
   const p=laws.map((l,i)=>modes[i]==='OPEN'?opening[i]:modes[i]==='ELASTIC'?plastic[i]:q[i]+R[i]/l.k1);
   const valid=rows.every((r,i)=>{
    const mode=modes[i],tol=1e-7;
    if(r.kind==='CONTACT')return mode==='OPEN'?q[i]>=r.plane-tol:R[i]>=-tol && (r.k==null?Math.abs(q[i]-r.plane)<=tol:q[i]<=r.plane+tol);
    const xi=-R[i]-r.H*p[i],dp=p[i]-plastic[i];
    if(mode==='OPEN')return q[i]>=opening[i]-tol;
    if(!r.bilateral&&(R[i]<-tol||q[i]>opening[i]+tol))return false;
    if(mode==='ELASTIC')return Math.abs(xi)<=r.fy+tol;
    return mode==='YIELD_POSITIVE'?dp>tol&&Math.abs(xi-r.fy)<=tol:dp< -tol&&Math.abs(xi+r.fy)<=tol;
   });
   if(valid){solution={modes,R,q,p};break;}
  }
  if(!solution)throw Error('No independent affine equilibrium at factor '+f);
  const {modes,R,q,p}=solution;
  energy=energy.map((v,i)=>v+laws[i].fy*Math.abs(p[i]-plastic[i]));plastic=p;
  const globalR=R.map((v,i)=>v*rows[i].n);
  const rootZ=mass*g*f-globalR.reduce((s,v)=>s+v,0),rootMomentY=-mass*g*f*L/2+globalR.reduce((s,v,i)=>s+v*rows[i].x,0);
  return {factor:f,rootZ,rootMomentY,displacements:Object.fromEntries(input.geometry.nodes.map(n=>[n.id,free(n.x,f)+globalR.reduce((s,v,i)=>s+compliance(n.x,rows[i].x)*v,0)])),
   laws:laws.map((l,i)=>({id:l.id,branch:modes[i],qMm:q[i],reactionN:R[i],tangentNPerMm:modes[i]==='OPEN'?0:modes[i]==='ELASTIC'?l.k1:l.k2,plasticDisplacementMm:p[i],backstressN:l.H*p[i],dissipationNmm:energy[i]})),
   contacts:surrounding.map((r,i)=>({id:r.id,mode:modes[laws.length+i],qMm:q[laws.length+i],normalReactionN:R[laws.length+i]}))};
 });
}

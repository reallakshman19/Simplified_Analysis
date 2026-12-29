/** Independently derived closed cantilever compliance and diagonal Coulomb
 * inclusion. No application or solver imports. Length mm / force N / E MPa.
 * u_i = F_i * compliance, p_i = free_i +(C_i+1/k_t)*f_i.
 * At positive bearing, return mapping minimizes complementary energy
 * over a tangent friction disk. Solve the diagonal multiplier equation:
 * f_i=(p_i-free_i)/(H_i+lambda), lambda>=0, ||f||<=mu*R.
 * Refined signed vectors and work use subincrements of a prescribed affine
 * action trajectory. Work is cap times incremental plastic arc-length;
 * convergence independently measured at two fine mesh refinements. */
const mag=v=>Math.hypot(...v),add=(a,b)=>a.map((x,i)=>x+b[i]),scale=(v,k)=>v.map(x=>x*k),sub=(a,b)=>a.map((x,i)=>x-b[i]),lerp=(a,b,t)=>a.map((x,i)=>x+(b[i]-x)*t);
export function c37Cases(){
 const cases=[];
 for(let j=0;j<6;j++)for(const mirror of [1,-1]){
  const L=800+70*j,D=90+4*j,w=5+.5*j,E=192000+1700*j;
  const A=Math.PI*(D**2-(D-2*w)**2)/4,I=Math.PI*(D**4-(D-2*w)**4)/64;
  const cx=L/(E*A),cy=L**3/(3*E*I),kn=6200+370*j,kt=9500+550*j,mu=.32+.045*j,g=.18+.03*j;
  const C=[cx,cy],H=C.map(x=>x+1/kt);
  const geometry={unit:'mm',nodes:[{id:'A',x:0,y:0,z:0,restraint:'ANCHOR'},{id:'B',x:L,y:0,z:0,meta:{massKg:100}}],
   segments:[{id:'AB',startNodeId:'A',endNodeId:'B',type:'PIPE',diameter:D,thickness:w,material:'Carbon Steel',meta:{massKg:0,modulusMPa:E,poisson:.3,fluidDensityKgM3:0,insulationThicknessMm:0,insulationDensityKgM3:0,stiffnessFactor:1}}]};
  // Tangential elastic demand is specified in multiples of initial Coulomb cap.
  // Non-proportional polygonal and reversing trajectories remain well away from
  // opening; two tangent components physically change across each history.
  const R=1600+250*j,baseCap=mu*R;
  const demands=[
   [0,0,1],[2.8,1.1,1.03],[1.35,3.5,.82],[-2.7,2.2,1.14],[-3.0,-1.55,.94],[1.9,-3.15,1.06],[3.2,2.45,.87],[-.6,-2.9,1.2],[0,0,1.1]
  ].map(([a,b,n])=>[mirror*(a+(.08*j)*(b===0?0:1)),b*(1+.035*j),n]);
  const loads=demands.map(([a,b,n])=>[baseCap*a*H[0]/C[0],baseCap*b*H[1]/C[1],(-g-n*R/kn)/cy-n*R]);
  const input={geometry,baseSettings:{thermalEnabled:false,pressureMPa:0,includeNodeLoads:false,includeMovements:false,
   contacts:[{id:'vector-shoe',nodeId:'B',normal:[0,0,1],bilateral:false,normalStiffnessNPerMm:kn,tangentialStiffnessNPerMm:kt,gapMm:g,frictionCoefficient:mu}],
   accelerationMmS2:[0,0,0],caseMechanicalFactor:1,caseThermalFactor:0,contactToleranceN:1e-8,contactToleranceMm:1e-9,linearSolver:'dense'},
   steps:loads.map((F,i)=>({id:'step-'+i,settings:{accelerationMmS2:scale(F,10)}}))};
  cases.push({id:'vector-'+j+'-'+(mirror>0?'forward':'mirror'),L,D,w,E,C,H,kn,kt,mu,g,loads,input});
 }
 return cases;
}
export function c37Reference(c,subdivisions){
 let p=[0,0],old=[0,0],oldCap=0,work=0,rotations=0,slipSteps=0,prevF=[0,0],result=[];
 const bearing=F=>(-c.g-c.C[1]*F[2])/(c.C[1]+1/c.kn);
 for(let i=0;i<c.loads.length;i++){
  const from=c.loads[Math.max(0,i-1)],to=c.loads[i],n=i===0?1:subdivisions;
  let stageWork=0,f=[0,0],u=[0,0],R;
  for(let k=1;k<=n;k++){
   const F=lerp(from,to,k/n);
   R=bearing(F);const cap=c.mu*R;
   if(!(cap>0))throw Error('Reference left positive normal branch');
   const free=[F[0]*c.C[0],F[1]*c.C[1]],g=sub(p,free),trial=g.map((x,j)=>x/c.H[j]);
   f=trial;
   if(mag(trial)>cap){
    // An independent scalar bisection of complementary energy stationarity.
    let l=0,h=mag(g)/cap;
    for(let m=0;m<48;m++){
     const mid=(l+h)/2;
     if(Math.hypot(g[0]/(mid+c.H[0]),g[1]/(mid+c.H[1]))>cap)l=mid;else h=mid;
    }
    f=g.map((x,j)=>x/(h+c.H[j]));
    const next=add(free,f.map((x,j)=>x*c.H[j])),dp=sub(next,p);
    const ds=mag(dp);
    stageWork+=.5*(i===0?2*cap:oldCap+cap)*ds;
    if(ds>1e-12){slipSteps++;if(mag(prevF)>0&&Math.abs(prevF[0]*f[1]-prevF[1]*f[0])/(mag(prevF)*mag(f))>1e-7)rotations++;}
    p=next;
   }
   const loadT=F.slice(0,2);
   u=add(loadT,f).map((x,j)=>x*c.C[j]);
   oldCap=cap;prevF=f;
  }
  work+=stageWork;
  const load=to.slice(),uZ=c.C[1]*(load[2]+R);
  const net=[load[0]+f[0],load[1]+f[1],load[2]+R];
  result.push({id:'step-'+i,normalReactionN:R,frictionGlobalN:[...f,0],displacementMm:[...u,uZ],plasticReferenceMm:[...p,0],
   anchorReaction:[-net[0],-net[1],-net[2],0,c.L*net[2],-c.L*net[1]],incrementalWorkNmm:stageWork,totalWorkNmm:work});
 }
 return {id:c.id,subdivisions,rotations,slipSteps,result};
}

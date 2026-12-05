// Independent BM-02 reference: energy integration of axial, torsional, and two Hermite
// bending strains; consistent loads by quadrature; Cholesky, not production elimination.
// Fixed reference basis: 100 to 300 F, CS E=28.3 Mpsi, differential expansion 1.59 in/100ft.
// No imports from production calculation modules. All coordinates and masses from fixture.
export function independentSpatial(model,settings){
 const N=model.nodes.length*6,idx=new Map(model.nodes.map((n,i)=>[n.id,i])),zero=n=>Array(n).fill(0),mat=n=>Array.from({length:n},()=>zero(n));
 const K=mat(N),F=zero(N),es=[],fixed=new Map(),springs=zero(N);
 const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],norm=v=>v.map(a=>a/Math.hypot(...v)),mv=(a,b)=>a.map(r=>dot(r,b));
 const defaultE=28300000*.006894757293168,defaultEps=1.59/1200;
 const gp=[[-.8611363115940526,.3478548451374538],[-.3399810435848563,.6521451548625461],[.3399810435848563,.6521451548625461],[.8611363115940526,.3478548451374538]];
 const sect=(d,t)=>({A:Math.PI*t*(d-t),I:Math.PI/8*t*(d-t)*(d*d-2*d*t+2*t*t),bore:Math.PI*(d/2-t)**2,Z:Math.PI/4*t*(d-t)*(d*d-2*d*t+2*t*t)/d});
 let totalMass=0;
 for(const el of model.segments){
  const a=idx.get(el.startNodeId),b=idx.get(el.endNodeId),p=el.meta,n1=model.nodes[a],n2=model.nodes[b],d=[n2.x-n1.x,n2.y-n1.y,n2.z-n1.z],L=Math.hypot(...d),x=norm(d),y=norm(cross(Math.abs(x[2])<.95?[0,0,1]:[0,1,0],x)),z=cross(x,y),R=[x,y,z];
  const E=p.modulusMPa??defaultE,G=E/(2*(1+(settings.poisson??.3))),eps=p.thermalStrain??defaultEps;
  const s=sect(p.od_mm,p.wall_mm),s2=el.type==='REDUCER'?sect(p.outletOdMm,p.outletWallMm):s;
  const A=2/(1/s.A+1/s2.A),I=2/(1/s.I+1/s2.I),fac=p.stiffnessFactor??settings.componentFactors?.[el.type]??1;
  const metal=p.massKg??(s.A+s2.A)/2*L*(p.densityKgM3??settings.densityKgM3)/1e9,fluid=(s.bore+s2.bore)/2*L*(p.fluidDensityKgM3??settings.fluidDensityKgM3)/1e9,ins=Math.PI*(p.insulationMm??settings.insulationMm)*(p.od_mm+(p.insulationMm??settings.insulationMm))*L*(p.insulationDensityKgM3??settings.insulationDensityKgM3)/1e9,mass=metal+fluid+ins;totalMass+=mass;
  const q=mv(R,settings.accelerationMmS2.map(g=>g*mass/1000/L));
  const k=mat(12),f=zero(12);
  const ax=zero(12),tor=zero(12);ax[0]=-1/L;ax[6]=1/L;tor[3]=-1/L;tor[9]=1/L;
  const put=(indices,vals)=>{const a=zero(12);indices.forEach((i,j)=>a[i]=vals[j]);return a;};
  for(const [g,w] of gp){
   const t=(g+1)/2,J=w*L/2;
   const curv=[(-6+12*t)/L**2,(-4+6*t)/L,(6-12*t)/L**2,(-2+6*t)/L];
   const h=[1-3*t*t+2*t**3,L*(t-2*t*t+t**3),3*t*t-2*t**3,L*(-t*t+t**3)];
   const by=put([1,5,7,11],curv),bz=put([2,4,8,10],[curv[0],-curv[1],curv[2],-curv[3]]);
   const nx=put([0,6],[1-t,t]),ny=put([1,5,7,11],h),nz=put([2,4,8,10],[h[0],-h[1],h[2],-h[3]]);
   for(let i=0;i<12;i++){
    f[i]+=J*(E*A*fac*eps*ax[i]+q[0]*nx[i]+q[1]*ny[i]+q[2]*nz[i]);
    for(let j=0;j<12;j++)k[i][j]+=J*fac*(E*A*ax[i]*ax[j]+2*G*I*tor[i]*tor[j]+E*I*(by[i]*by[j]+bz[i]*bz[j]));
   }
  }
  const T=mat(12);for(let p=0;p<4;p++)for(let i=0;i<3;i++)for(let j=0;j<3;j++)T[3*p+i][3*p+j]=R[i][j];
  const ii=[...Array.from({length:6},(_,i)=>6*a+i),...Array.from({length:6},(_,i)=>6*b+i)];
  for(let i=0;i<12;i++){
   for(let l=0;l<12;l++)F[ii[i]]+=T[l][i]*f[l];
   for(let j=0;j<12;j++)for(let l=0;l<12;l++)for(let m=0;m<12;m++)K[ii[i]][ii[j]]+=T[l][i]*k[l][m]*T[m][j];
  }
  es.push({id:el.id,ii,T,k,f,mass});
 }
 const keys=['x','y','z','rx','ry','rz'];
 for(let i=0;i<model.nodes.length;i++){
  const n=model.nodes[i],p=settings.nodeOverrides?.[n.id]??{},r=n.meta.sketcherSupport?.restraint??{},m=n.meta.massKg??0;totalMass+=m;
  keys.forEach((key,j)=>{const d=6*i+j;F[d]+=(p.loads?.[key]??(j>=3?p.loads?.['m'+key[1]]:undefined)??0)+(j<3?m*settings.accelerationMmS2[j]/1000:0);springs[d]=p.springs?.[key]??0;if(r[key]||p.movement?.[key]!==undefined)fixed.set(d,p.movement?.[key]??0);});
 }
 const u=zero(N);for(const [i,v] of fixed)u[i]=v;
 const free=Array.from({length:N},(_,i)=>i).filter(i=>!fixed.has(i)),scale=free.map(i=>Math.sqrt(K[i][i]+springs[i]));
 const B=free.map((i,a)=>free.map((j,b)=>(K[i][j]+(i===j?springs[i]:0))/scale[a]/scale[b]));
 const rhs=free.map((i,a)=>(F[i]-[...fixed].reduce((s,[j,v])=>s+K[i][j]*v,0))/scale[a]);
 const C=mat(free.length);
 for(let i=0;i<C.length;i++)for(let j=0;j<=i;j++){
  let v=B[i][j];for(let k=0;k<j;k++)v-=C[i][k]*C[j][k];
  C[i][j]=i===j?Math.sqrt(v):v/C[j][j];
 }
 const y=zero(C.length),x=zero(C.length);
 for(let i=0;i<C.length;i++){let v=rhs[i];for(let j=0;j<i;j++)v-=C[i][j]*y[j];y[i]=v/C[i][i];}
 for(let i=C.length-1;i>=0;i--){let v=y[i];for(let j=i+1;j<C.length;j++)v-=C[j][i]*x[j];x[i]=v/C[i][i];u[free[i]]=x[i]/scale[i];}
 const reactions=mv(K,u).map((v,i)=>fixed.has(i)?v-F[i]:-springs[i]*u[i]);
 const expected={totalMassKg:totalMass};
 model.nodes.forEach((n,i)=>{for(let j=0;j<6;j++){expected['node.'+n.id+'.displacement.'+j]=u[6*i+j];if(fixed.has(6*i+j)||springs[6*i+j])expected['node.'+n.id+'.reaction.'+j]=reactions[6*i+j];}});
 for(const e of es){const q=mv(e.k,mv(e.T,e.ii.map(i=>u[i]))).map((v,i)=>v-e.f[i]);q.forEach((v,j)=>expected['element.'+e.id+'.localEndForces.'+j]=v);expected['element.'+e.id+'.mass.totalKg']=e.mass;}
 return expected;
}

// Independent exact chord/straight flexibility by virtual work. Units N, mm, MPa.
// DOF order Bx,By,Bmz,Cx,Cy,Cmz. No production mechanics imports.
export const d={D:508,t:6.35,R:762,E:200000,nu:.3,kt:175000,angle:2};
export const systems=[{id:'SHORT-OFF',L:300,correction:false,basis:'CLOSED_END_EXTENSION'},{id:'MEDIUM-ON',L:762,correction:true,basis:'CLOSED_END_EXTENSION'},{id:'LONG-OPEN',L:1500,correction:true,basis:'OPEN_END'}];
export const stages=[
 {P:0,t:0,F:[100,-1200,0,200,-1000,0]},
 {P:2,t:.0006,F:[1200,-30000,2400000,1800,-50000,0]},
 {P:4,t:.0006,F:[1200,1800,2400000,2500,-50000,0]},
 {P:4,t:0,F:[-1200,-30000,0,-2500,20000,0]},
 {P:2,t:.0006,F:[-1200,-30000,-2400000,-1800,-50000,0]},
 {P:0,t:0,F:[0,-1200,0,0,-1000,0]}
];
const sum=x=>x.reduce((a,b)=>a+b,0),dot=(a,b)=>sum(a.map((v,i)=>v*b[i])),mv=(A,b)=>A.map(r=>dot(r,b));
function solve(M,y){
 const A=M.map((r,i)=>[...r,y[i]]),n=y.length;
 for(let i=0;i<n;i++){
  const k=A.reduce((best,r,j)=>j>=i&&Math.abs(r[i])>Math.abs(A[best][i])?j:best,i);
  [A[i],A[k]]=[A[k],A[i]];const v=A[i][i];if(Math.abs(v)<1e-15)return null;
  for(let j=i;j<=n;j++)A[i][j]/=v;
  for(let k=0;k<n;k++)if(k!==i){const f=A[k][i];for(let j=i;j<=n;j++)A[k][j]-=f*A[i][j];}
 }return A.map(r=>r[n]);
}
export function buildFlex(system,stage){
 const {D,t,R,E,nu,angle}=d,a=D/2-t,b=D/2,A=Math.PI*(b*b-a*a),I=Math.PI*(b**4-a**4)/4,rm=(D-t)/2,h=t*R/rm**2;
 const k=Math.max(1,1.65/h/(1+6*(system.correction?stage.P:0)/E*(rm/t)**(7/3)*(R/rm)**(1/3)));
 const ep=((system.basis==='CLOSED_END_EXTENSION'?1:0)-2*nu)*stage.P*a*a/(b*b-a*a)/E,eps=ep+stage.t;
 const count=Math.ceil(90/angle),pts=Array.from({length:count+1},(_,i)=>[R*Math.sin(i*Math.PI/2/count),R*(1-Math.cos(i*Math.PI/2/count))]);
 pts.push([R,R+system.L]);const stations=[pts[count],pts[count+1]],C=Array.from({length:6},()=>Array(6).fill(0));
 for(let e=0;e<=count;e++){
  const x=pts[e],y=pts[e+1],dx=y.map((v,i)=>v-x[i]),L=Math.hypot(...dx),tangent=dx.map(v=>v/L);
  const n=stations.flatMap((_,j)=>e===count&&j===0?[0,0,0]:[...tangent,0]);
  const m=p=>stations.flatMap(([sx,sy],j)=>e===count&&j===0?[0,0,0]:[p[1]-sy,sx-p[0],1]),u=m(x),v=m(y),f=e<count?k:1;
  for(let i=0;i<6;i++)for(let j=0;j<6;j++)C[i][j]+=L*n[i]*n[j]/(E*A)+L*f/(E*I)*(u[i]*u[j]/3+v[i]*v[j]/3+(u[i]*v[j]+v[i]*u[j])/6);
 }
 return {C,k,ep,count,stations,free:stations.flatMap(([x,y])=>[eps*x,eps*y,0])};
}
export function enumerateStage(system,mu,stage,plastic=[0,0],work=0,step=0,kt=d.kt){
 const indices=[0,1,3,4],options=mu?['OPEN','STICK','POS','NEG']:['OPEN','NORMAL'];
  const q=buildFlex(system,stage),C=q.C,u0=mv(C,stage.F).map((v,i)=>v+q.free[i]),H=indices.map(i=>indices.map(j=>C[i][j])),cand=[];
  for(const m0 of options)for(const m1 of options){
   const modes=[m0,m1],M=[],rhs=[];
   for(let j=0;j<2;j++){
    const i=2*j,m=modes[j],eq=(row,value)=>{M.push(row);rhs.push(value);},unit=k=>Array.from({length:4},(_,l)=>Number(l===k));
    if(m==='OPEN'){eq(unit(i),0);eq(unit(i+1),0);continue;}
    eq(H[i+1],-u0[indices[i+1]]);
    if(m==='NORMAL')eq(unit(i),0);
    else if(m==='STICK')eq(H[i].map((v,l)=>v+(l===i?1/kt:0)),plastic[j]-u0[indices[i]]);
    else eq(unit(i).map((v,l)=>v+(l===i+1?(m==='POS'?-mu:mu):0)),0);
   }
   const r=solve(M,rhs);if(!r)continue;
   const force=[r[0],r[1],0,r[2],r[3],0],u=mv(C,force).map((v,i)=>v+u0[i]),p=[u[0]+r[0]/kt,u[3]+r[2]/kt];
   if(!modes.every((m,j)=>{const f=r[2*j],N=r[2*j+1],gap=u[3*j+1],dp=p[j]-plastic[j];return N>=-1e-7&&gap>=-1e-8&&Math.abs(f)<=mu*Math.max(0,N)+1e-7&&(m==='OPEN'||Math.abs(gap)<1e-8)&&(m!=='POS'||dp<=1e-9)&&(m!=='NEG'||dp>=-1e-9);}))continue;
   const inc=modes.map((m,j)=>m==='POS'||m==='NEG'?-r[2*j]*(p[j]-plastic[j]):0);
   cand.push({modes,r,u,p,inc,force});
  }
 return cand.map(({modes,r,u,p,inc,force})=>{
  const nextWork=work+sum(inc);
  const F=stage.F.map((v,i)=>v+force[i]),root=[-F[0]-F[3],-F[1]-F[4],0,0,0,-sum(q.stations.map(([x,y],i)=>F[3*i+2]+x*F[3*i+1]-y*F[3*i]))];
  return {step:'STEP'+(step+1),P:stage.P,thermal:stage.t,pressure:q.ep,k:q.k,count:q.count,mode:modes.map(m=>m==='POS'||m==='NEG'?'SLIP':m),normal:[r[1],r[3]],friction:[r[0],r[2]],u:[u[0],u[3]],z:[u[1],u[4]],rotation:[u[2],u[5]],plastic:[...p],increment:inc,work:nextWork,energy:[r[0]**2/(2*kt),r[2]**2/(2*kt)],anchor:root,branches:cand.length};
 });
}

export function reference(system,mu,history=stages,kt=d.kt){
 let plastic=[0,0],work=0;
 return history.map((stage,step)=>{const candidates=enumerateStage(system,mu,stage,plastic,work,step,kt);if(candidates.length!==1)throw Error(system.id+' step '+(step+1)+' branches '+candidates.length);const e=candidates[0];plastic=e.plastic;work=e.work;return e;});
}

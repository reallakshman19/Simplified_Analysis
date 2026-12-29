// First Fourier harmonic of a rotational solid. u_z and u_r use cosine,
// u_theta uses sine. Reuse one factorization for both bending directions
// and two statically equivalent transverse end traction distributions.
import {distributedPolynomial} from './distributedLoads.js';
const cross=([a,b,c],[x,y,z])=>[b*z-c*y,c*x-a*z,a*y-b*x];
const dot=(a,b)=>a.reduce((v,x,i)=>v+x*b[i],0);
const unit=v=>v.map(x=>x/Math.hypot(...v));
const sub=(a,b)=>a.map((v,i)=>v-b[i]);
export function solidForces(e,r){
 if(e?.localEndForces?.length===12){
  const q=distributedPolynomial(e.distributedLoad,e.distributedVariation);
  return {ends:[e.localEndForces.slice(0,6),e.localEndForces.slice(6)],
   q:t=>q.map(([a,b,c])=>a+t*(b+c*t))};
 }
 if(!r?.mass?.centerMm||!r.mass.force)return null;
 const axis=sub(r.endPointMm,r.startPointMm),offset=sub(r.mass.centerMm,r.startPointMm);
 if(Math.hypot(...sub(offset,axis.map(x=>x/2)))>1e-5)return null;
 const u=unit(axis),v=unit(cross(u,Math.abs(u[0])<.8?[1,0,0]:[0,1,0]));
 const resolve=f=>[u,v,cross(u,v)].map(a=>dot(a,f));
 const F=r.forceAtRootN,M=r.momentAtRootNmm,W=r.mass.force;
 const far=sub(F,W),couple=sub(sub(M,cross(offset,W)),cross(axis,far));
 return {ends:[[...resolve(F),...resolve(M)].map(x=>-x),[...resolve(far),...resolve(couple)]],weight:resolve(W)};
}
function system(n,w,count){
 const K=Array.from({length:n},()=>new Float64Array(w));
 const loads=Array.from({length:count},()=>new Float64Array(n));
 function factor(fixed){
  for(const v of loads)v.fill(0,0,fixed);
  for(let i=fixed;i<n;i++){
   const row=K[i],lo=Math.max(fixed,i-w+1);
   for(let j=lo;j<=i;j++){
    let a=row[i-j];
    for(let k=lo;k<j;k++)a-=row[i-k]*K[j][j-k];
    if(i===j){
     if(!(a>0))throw Error('Singular harmonic system');
     row[0]=Math.sqrt(a);
    }else row[i-j]=a/K[j][0];
   }
   for(const v of loads){
    let x=v[i];
    for(let k=lo;k<i;k++)x-=row[i-k]*v[k];
    v[i]=x/row[0];
   }
  }
  for(const v of loads)for(let i=n-1;i>=fixed;i--){
   let x=v[i];
   for(let j=i+1;j<Math.min(i+w,n);j++)x-=K[j][j-i]*v[j];
   v[i]=x/K[i][0];
  }
 }
 return {K,loads,factor};
}
function strains({B}){
 const out=[];
 for(let i=0;i<8;i+=2){
  const [dz,,,dr]=B[i],h=B[i+1][2];
  out.push([dz,0,0,dr,-h,0],[0,dr,h,dz,0,-h],[0,0,h,0,dz,dr-h]);
 }
 return out;
}
function mul([a,b,c,d,e,f],g,l){
 const p=l*(a+b+c);
 return [p+2*g*a,p+2*g*b,p+2*g*c,g*d,g*e,g*f];
}
export function harmonicSolid(points,profile,m,g,l,forces){
 const stride=m+1,n=profile.length*stride,L=profile.at(-1).z;
 const bend=system(3*n,3*(stride+2),4),twist=system(n,stride+2,1);
 function traction(id,Vy,Vz,w,face){
  for(let j=0;j<4;j++){
   const v=bend.loads[j],s=w*(j%2?Vz:Vy);
   if(j<2||!face)v[id*3+1]+=s;
   v[id*3+2]-=j<2||!face?s:2*s;
  }
 }
 for(const i of [0,profile.length-1,...(forces.weight?[(profile.length-1)/2]:[])]){
  const p=profile[i];
  if(!p)throw Error('Center mass requires even axial mesh divisions.');
  const {inner:a,outer:b}=p,A=Math.PI*(b*b-a*a),I=Math.PI*(b**4-a**4)/4;
  const mid=i!==0&&i!==profile.length-1;
  const [,Vy,Vz,T=0,My=0,Mz=0]=mid?forces.weight:forces.ends[i?1:0];
  for(let j=0;j<m;j++)for(const x of [-1/Math.sqrt(3),1/Math.sqrt(3)]){
   const y=(1+x)/2,dr=(b-a)/m,r=a+(j+y)*dr;
   for(let k=0;k<2;k++){
    const id=i*stride+j+k,w=(k?y:1-y)*dr*r/2;
    traction(id,Vy,Vz,w/A,!mid);
    for(let q=0;q<4;q++)bend.loads[q][3*id]+=w*r*(q%2?My:-Mz)/I;
    twist.loads[0][id]+=w*r*T/(2*I);
   }
  }
 }
 for(const point of points){
  const {ids,weight:w,r,inner:a,outer:b,z}=point;
  const B=strains(point),dofs=[];
  for(let i=0;i<4;i++){
   const id=ids[2*i]/2;
   dofs.push(3*id,3*id+1,3*id+2);
   if(forces.q){
    const [,y,t]=forces.q(z/L);
    traction(id,y,t,w*point.B[2*i+1][2]*r/(Math.PI*(b*b-a*a)),false);
   }
   for(let j=0;j<4;j++){
    const col=ids[2*j]/2;
    if(id>=col)twist.K[id][id-col]+=w*g*(B[3*i+2][4]*B[3*j+2][4]+B[3*i+2][5]*B[3*j+2][5]);
   }
  }
  for(let i=0;i<12;i++){
   const row=dofs[i],d=mul(B[i],g,l);
   for(let j=0;j<12;j++)if(row>=dofs[j]){
    let a=0;
    for(let k=0;k<6;k++)a+=d[k]*B[j][k];
    bend.K[row][row-dofs[j]]+=w*a;
   }
  }
 }
 bend.factor(2);twist.factor(1);
 return point=>{
  const B=strains(point),tau=[0,0];
  const planes=bend.loads.map((u,k)=>{
   const e=[0,0,0,0,0,0];
   for(let i=0;i<4;i++){
    const id=point.ids[2*i]/2;
    if(!k)for(let j=0;j<2;j++)tau[j]+=g*twist.loads[0][id]*B[3*i+2][4+j];
    for(let j=0;j<3;j++)for(let r=0;r<6;r++)e[r]+=u[3*id+j]*B[3*i+j][r];
   }
   return mul(e,g,l);
  });
  return {planes,tau};
 };
}

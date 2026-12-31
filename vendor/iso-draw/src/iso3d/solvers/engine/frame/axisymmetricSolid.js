// Small-strain axisymmetric isoparametric Q4 solids in (z,r). Unit radian.
// Homogeneous prescribed tractions only. E scales displacements inversely
// and cancels from stresses, so solve with E=1. One axial datum removes drift.
import {harmonicSolid} from './harmonicSolid.js';
const gauss=[-1/Math.sqrt(3),1/Math.sqrt(3)];
function solve(K,b){
 const n=b.length,w=K[0].length;
 // Lower-band Cholesky. Eliminate the axial datum at index 0.
 for(let i=1;i<n;i++){
  const row=K[i];
  for(let j=Math.max(1,i-w+1);j<=i;j++){
   let a=row[i-j];
   for(let k=Math.max(1,i-w+1);k<j;k++)a-=row[i-k]*K[j][j-k];
   if(i===j){
    if(!(a>0))throw Error('Singular local solid mesh');
    row[0]=Math.sqrt(a);
   }else{
    row[i-j]=a/K[j][0];
    b[i]-=row[i-j]*b[j];
   }
  }
  b[i]/=row[0];
 }
 b[0]=0;
 for(let i=n-1;i>0;i--){
  for(let j=i+1;j<Math.min(n,i+w);j++)b[i]-=K[j][j-i]*b[j];
  b[i]/=K[i][0];
 }
 return b;
}

export function axisymmetricSolid(profile,layers,nu,pi,po,axialN,visit,forces){
 if(!Number.isInteger(layers)||layers<2||layers>16||profile.length<2||profile.length>401||
   ![nu,pi,po,axialN].every(Number.isFinite)||nu<0||nu>.48||pi<0||po<0)
  throw Error('Check mesh, pressure and material inputs');
 const stride=2*(layers+1),n=stride*profile.length;
 const K=Array.from({length:n},()=>new Float64Array(stride+4)),rhs=new Float64Array(n);
 const g=.5/(1+nu),lambda=2*g*nu/(1-2*nu);
 const D=([z,r,h,s])=>{
  const v=lambda*(z+r+h);
  return [2*g*z+v,2*g*r+v,2*g*h+v,g*s];
 };
 const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]+a[3]*b[3];
 const radius=(p,j)=>p.inner+(p.outer-p.inner)*j/layers;
 const samples=[];
 const delta=forces?new Float64Array(n):null;
 for(let i=0;i<profile.length;i++){
  const a=profile[i],b=profile[i+1];
  if(![a.z,a.inner,a.outer].every(Number.isFinite)||!(a.outer>a.inner&&a.inner>0)||b&&!(b.z>a.z))
   throw Error('Profile requires increasing stations and positive bore and wall');
  if(!i||!b){
   const traction=(pi*a.inner**2-po*a.outer**2+axialN/Math.PI)/(a.outer**2-a.inner**2)*(i?1:-1);
   for(let j=0;j<layers;j++){
    const r=radius(a,j),R=radius(a,j+1),id=i*stride+2*j;
    rhs[id]+=traction*(R-r)*(2*r+R)/6;
    rhs[id+2]+=traction*(R-r)*(r+2*R)/6;
   }
  }
  if(forces&&(!i||!b||forces.weight&&2*i===profile.length-1)){
   const axial=!i?forces.ends[0][0]+axialN:!b?forces.ends[1][0]-axialN:forces.weight[0];
   const traction=axial/(Math.PI*(a.outer**2-a.inner**2));
   for(let j=0;j<layers;j++){
    const r=radius(a,j),R=radius(a,j+1),id=i*stride+2*j;
    delta[id]+=traction*(R-r)*(2*r+R)/6;
    delta[id+2]+=traction*(R-r)*(r+2*R)/6;
   }
  }
  if(!b)break;
  const dz=b.z-a.z;
  for(const [j,p] of [[0,pi],[layers,-po]]){
   const r=radius(a,j),R=radius(b,j);
   for(const [index,w] of [[i,2*r+R],[i+1,r+2*R]]){
    const id=index*stride+2*j;
    rhs[id]-=p*w*(R-r)/6;
    rhs[id+1]+=p*w*dz/6;
   }
  }
  for(let j=0;j<layers;j++){
   const base=i*stride+2*j;
   const ids=[0,1,stride,stride+1,2,3,stride+2,stride+3].map(x=>base+x);
   for(const xi of gauss)for(const eta of gauss){
    const t=(xi+1)/2,y=(eta+1)/2,ra=radius(a,j+y),rb=radius(b,j+y);
    const r=ra+t*(rb-ra),dr=((1-t)*(a.outer-a.inner)+t*(b.outer-b.inner))/layers;
    const B=[];
    for(const l of [0,1])for(const k of [0,1]){
     const u=k?t:1-t,v=l?y:1-y;
     const Nr=(l?1:-1)*u/dr,Nz=((k?1:-1)*v-(rb-ra)*Nr)/dz;
     B.push([Nz,0,0,Nr],[0,Nr,u*v/r,Nz]);
    }
    const weight=r*dz*dr/4;
    for(let m=0;m<8;m++){
     const d=D(B[m]),row=ids[m];
     for(let q=0;q<8;q++)if(row>=ids[q])K[row][row-ids[q]]+=weight*dot(d,B[q]);
    }
    if(forces?.q){
     const z=a.z+t*dz;
     const inner=a.inner+t*(b.inner-a.inner),outer=a.outer+t*(b.outer-a.outer);
     const q=forces.q(z/profile.at(-1).z)[0]/(Math.PI*(outer**2-inner**2));
     for(let k=0;k<8;k+=2)delta[ids[k]]+=weight*q*r*B[k+1][2];
    }
    samples.push({weight,B,ids,z:a.z+t*dz,r,inner:a.inner+t*(b.inner-a.inner),outer:a.outer+t*(b.outer-a.outer)});
   }
  }
 }
 const u=solve(K,rhs);
 if(delta){
  delta[0]=0;
  const w=K[0].length;
  for(let i=1;i<n;i++){
   for(let j=Math.max(1,i-w+1);j<i;j++)delta[i]-=K[i][i-j]*delta[j];
   delta[i]/=K[i][0];
  }
  for(let i=n-1;i>0;i--){
   for(let j=i+1;j<Math.min(n,i+w);j++)delta[i]-=K[j][j-i]*delta[j];
   delta[i]/=K[i][0];
  }
 }
 const harmonic=forces?harmonicSolid(samples,profile,layers,g,lambda,forces):null;
 for(const point of samples){
  const strain=[0,0,0,0];
  for(let m=0;m<8;m++)for(let k=0;k<4;k++)strain[k]+=point.B[m][k]*u[point.ids[m]];
  const stress=D(strain);
  if(!stress.every(Number.isFinite))throw Error('Nonfinite local stress');
  let corrected;
  if(delta){
   for(let m=0;m<8;m++)for(let k=0;k<4;k++)strain[k]+=point.B[m][k]*delta[point.ids[m]];
   corrected=D(strain);
  }
  visit(point,stress,harmonic?.(point),corrected);
 }
}

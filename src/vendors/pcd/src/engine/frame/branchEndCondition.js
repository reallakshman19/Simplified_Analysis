import {cross,dot,matrix,matMul,mv,transpose} from './stiffness3d.js';
const unit=v=>{const n=Math.hypot(...v);return v.map(x=>x/n);};
const scale=(v,f)=>v.map(x=>x*f);
export function branchEndGeometry(member,delta){
 const d=member.meta?.sourceTeeEnd;if(!d)return null;
 const vec=v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite);
 if(member.type!=='PIPE'||!['START','END'].includes(d.end)||!vec(d.offsetMm)||!vec(d.referenceY)||
   !Number.isFinite(d.spring_NmmPerRad)||d.spring_NmmPerRad<=0)throw Error(member.id+': invalid source tee end condition.');
 const axis=unit(delta),sign=d.end==='START'?1:-1,offset=sign*dot(d.offsetMm,axis);
 if(!(offset>0&&offset<Math.hypot(...delta)-1e-5)||Math.hypot(...cross(axis,d.offsetMm))>1e-6||
   Math.hypot(...cross(axis,d.referenceY))<1e-9)throw Error(member.id+': source tee offset or local spring axis does not fit the branch span.');
 return {d,base:d.end==='START'?0:6,offset:sign*offset,length:Math.hypot(...delta)-offset,planeNormal:cross(axis,d.referenceY)};
}
// LFEA static condensation specialized to the single declared RY spring.
// Preserve the centerline joint DOFs; the local elastic end moves to the
// surface. Apply H^T K H and H^T f only after condensation.
export function compileBranchEnd(g,K,mechanical,full,runStrain){
 const {base,offset}=g,i=base+4,col=K.map(row=>row[i]),denom=K[i][i]+g.d.spring_NmmPerRad;
 const k=K.map((row,j)=>row.map((v,n)=>v-col[j]*col[n]/denom));
 const condense=f=>f.map((v,j)=>v-col[j]*f[i]/denom);
 const H=matrix(12);for(let j=0;j<12;j++)H[j][j]=1;
 H[base+1][base+5]=offset;H[base+2][base+4]=-offset;
 const HT=transpose(H),free=Array(12).fill(0);free[base]=offset*runStrain;
 const thermalOffset=mv(k,free);
 const atSurface=condense(full).map((v,j)=>v-thermalOffset[j]);
 return {kl:matMul(matMul(HT,k),H),pm:mv(HT,condense(mechanical)),pl:mv(HT,atSurface),
   length:g.length,base,offset,d:g.d,thermalLengthMm:g.length+Math.abs(offset)};
}
export function branchSurfaceWrench(joint,g){
 const at=[...joint],i=g.base;
 const lever=cross([g.offset,0,0],joint.slice(i,i+3));for(let j=0;j<3;j++)at[i+3+j]-=lever[j];
 return at;
}

// Sparse equilibrium of actual transmitted wrench subspaces. This is the
// same complementary force formulation, not a displacement-stiffness model.
import {zeros,norm,cross,sub,add,scale} from './vector.js';
import {memberEndLoad} from './rootedForest.js';
export function sparseReleasedEquilibrium(c,tol){
 const n=c.members.length*6+c.supports.length,m=c.nodes.length*6,L=c.Lref,rows=Array.from({length:m},()=>new Map()),d=zeros(m),columns=[];
 const put=(i,j,v)=>{if(v!==0)rows[i].set(j,(rows[i].get(j)??0)+v);};
 c.nodes.forEach((node,i)=>(node.load??zeros(6)).forEach((v,j)=>d[6*i+j]=-v/(j<3?1:L)));
 for(const e of c.members){
  const basis=e.m.junction?.wrenchBasis;
  const vectors=basis==null?Array.from({length:6},(_,i)=>Array.from({length:6},(_,j)=>i===j?1:0)):basis.map(w=>{const a=w.map((v,i)=>i<3?v:v/L);return scale(a,1/norm(a));});
  for(const v of vectors){const col=columns.length;columns.push(v.flatMap((x,i)=>x===0?[]:[[6*e.i+i,x]]));const F=v.slice(0,3),M=v.slice(3),moment=scale(cross(sub(e.b,e.a),F),1/L);
   v.forEach((x,i)=>put(6*e.ai+i,col,x));[...scale(F,-1),...sub(moment,M)].forEach((x,i)=>put(6*e.bi+i,col,x));}
  memberEndLoad(e).forEach((v,i)=>d[6*e.bi+i]-=v/(i<3?1:L));
 }
 c.supports.forEach((s,j)=>{put(6*s.i+s.d,columns.length,1);columns.push([[6*c.members.length+j,1]]);});
 const equilibriumNonzeros=rows.reduce((s,r)=>s+r.size,0),rhs=d.slice(),nc=columns.length,adj=Array.from({length:nc},()=>new Set()),used=new Set(),piv=[],ops=[];
 rows.forEach((r,i)=>{for(const j of r.keys())adj[j].add(i);});
 for(let j=0;j<nc;j++){
  let p=-1,mag=tol;for(const i of adj[j])if(!used.has(i)&&Math.abs(rows[i].get(j)??0)>mag){mag=Math.abs(rows[i].get(j));p=i;}
  if(p<0)continue;used.add(p);piv.push([p,j]);const a=rows[p],v=a.get(j);
  for(const i of [...adj[j]]){if(used.has(i))continue;const r=rows[i],f=r.get(j)/v;rhs[i]-=f*rhs[p];ops.push([p,i,f]);
   for(const [k,x] of a){const y=(r.get(k)??0)-f*x;if(k===j||y===0){r.delete(k);adj[k].delete(i);}else{r.set(k,y);adj[k].add(i);}}
  }
 }
 const loadNorm=d.reduce((s,v)=>Math.max(s,Math.abs(v)),1),inconsistent=rhs.some((v,i)=>!used.has(i)&&Math.abs(v)>tol*loadNorm);
 const rank=piv.length,pivotSet=new Set(piv.map(x=>x[1])),free=Array.from({length:nc},(_,i)=>i).filter(i=>!pivotSet.has(i));
 const expand=y=>{const x=zeros(n);columns.forEach((col,j)=>{if(y[j]!==0)col.forEach(([i,v])=>x[i]+=v*y[j]);});return x;};
 const project=x=>columns.map(col=>col.reduce((s,[i,v])=>s+v*x[i],0));
 function back(initial,part){const y=zeros(nc);if(initial!==null)y[initial]=1;for(let k=piv.length-1;k>=0;k--){const [i,j]=piv[k],r=rows[i];let v=part?rhs[i]:0;for(const [h,a] of r)if(h!==j)v-=a*y[h];y[j]=v/r.get(j);}return y;}
 function displacement(gradient){const g=project(gradient).map(v=>-v),u=zeros(m);
  for(const [i,j] of piv){const r=rows[i],v=g[j]/r.get(j);u[i]=v;for(const [k,a] of r)if(k!==j)g[k]-=a*v;}
  for(let k=ops.length-1;k>=0;k--){const [p,i,f]=ops[k];u[p]-=f*u[i];}return u;
 }
 return {rank,rowCount:m,inconsistent,particular:()=>expand(back(null,true)),basis:()=>free.map(j=>expand(back(j,false))),displacement,residual:x=>{const r=d.map(v=>-v);for(const e of c.members){const w=x.slice(e.i*6,e.i*6+6),F=w.slice(0,3),M=w.slice(3);w.forEach((v,i)=>r[e.ai*6+i]+=v);[...scale(F,-1),...sub(scale(cross(sub(e.b,e.a),F),1/L),M)].forEach((v,i)=>r[e.bi*6+i]+=v);}c.supports.forEach((s,j)=>r[6*s.i+s.d]+=x[6*c.members.length+j]);return r;},diagnostics:{equilibriumNonzeros,eliminationNonzeros:rows.reduce((s,r)=>s+r.size,0),eliminationOperations:ops.length}};
}

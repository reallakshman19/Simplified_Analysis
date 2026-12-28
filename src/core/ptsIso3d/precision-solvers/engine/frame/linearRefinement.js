// Compensated evaluation of the original assembled equations. Never enforce equilibrium by editing reactions.
export function productError(a,b,p=a*b){
 const c=134217729*a,ah=c-(c-a),al=a-ah,d=134217729*b,bh=d-(d-b),bl=b-bh;
 return ((ah*bh-p)+ah*bl+al*bh)+al*bl;
}
function add(sum,correction,v){const t=sum+v;return [t,correction+(Math.abs(sum)>=Math.abs(v)?(sum-t)+v:(v-t)+sum)];}
export function compensatedRow(row,u,sparse,initial=0){
 let s=initial,c=0;for(const [j,v] of (sparse?row:row.entries())){const p=v*u[j],t=s+p;c+=(Math.abs(s)>=Math.abs(p)?(s-t)+p:(p-t)+s)+productError(v,u[j],p);s=t;}return s+c;
}
export function frameProduct(K,u,sparse){return K.map(row=>compensatedRow(row,u,sparse));}
function residual(K,rhs,u,spring,free,scale,sparse){
 const values=free.map((i,k)=>{let s=rhs[i],c=0;for(const [j,v] of (sparse?K[i]:K[i].entries())){const p=-v*u[j];[s,c]=add(s,c,p);c+=productError(-v,u[j],p);}[s,c]=add(s,c,-spring[i]*u[i]);return (s+c)/scale[k];});
 return {values,norm:values.reduce((m,v)=>Math.max(m,Math.abs(v)),0)};
}
// Reuse the existing scaled factorization, at most two correction solves.
// An update is retained only when the measured scaled free residual decreases.
export function refineFactoredSolution({K,rhs,spring,free,u,factor,sparse}){
 let current=u,check=residual(K,rhs,current,spring,free,factor.scale,sparse),initial=check.norm,steps=0;
 const rhsScale=free.reduce((m,i,k)=>Math.max(m,Math.abs(rhs[i]/factor.scale[k])),0);
 for(let attempt=0;attempt<2&&check.norm>8*Number.EPSILON*Math.max(1,rhsScale);attempt++){
  const dx=factor.solve([...check.values]),candidate=[...current];free.forEach((i,k)=>candidate[i]+=dx[k]/factor.scale[k]);
  const next=residual(K,rhs,candidate,spring,free,factor.scale,sparse);
  if(!Number.isFinite(next.norm)||next.norm>=check.norm)break;
  current=candidate;check=next;steps++;
 }
 return {u:current,refinement:{acceptedSteps:steps,initialScaledResidual:initial,finalScaledResidual:check.norm}};
}

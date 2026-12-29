// Constrained contact-free compliance from real equilibrium solves. Only a
// proven invariant collinear tangent subspace of a fixed linear operator is
// eligible for continuous-work certification.
export const dot3=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
export const sub3=(a,b)=>a.map((v,i)=>v-b[i]);
export const add3=(a,b)=>a.map((v,i)=>v+b[i]);
export const scale3=(a,k)=>a.map(v=>v*k);
export const norm3=v=>Math.hypot(...v);
export const tangent3=(v,n)=>sub3(v,scale3(n,dot3(v,n)));
export const near3=(a,b,t)=>norm3(sub3(a,b))<=t;
export const mix3=(a,b,t)=>add3(a,scale3(sub3(b,a),t));
export const validContactFrame=f=>f?.status==='CALCULATED'&&f.results?.contact?.converged===true;
export const nodeDisplacement=(frame,c)=>frame?.results?.nodeResults?.[c.nodeId]?.displacement?.slice(0,3);
export const finite3=v=>v?.length===3&&v.every(Number.isFinite);
const axes=['x','y','z'],unit=i=>axes.map((_,j)=>i===j?1:0);
const round=(...v)=>4096*Number.EPSILON*Math.max(Number.MIN_VALUE,...v.flat(Infinity).map(Math.abs));
const column=(C,i,j,d)=>C[j].reduce((v,col,k)=>add3(v,scale3(col[i],d[k])),[0,0,0]);
export function recoverAffineCompliance({contacts,previous,interpolate,inspect}){
 const frames=[0,.5,1].map(t=>inspect(interpolate(t),[]));
 if(frames.some(f=>!validContactFrame(f)||f.results.contact.records.length))return null;
 const [a,m,b]=frames.map(f=>contacts.map(c=>nodeDisplacement(f,c)));
 if(![a,m,b].every(us=>us.every(finite3)))return null;
 if(a.some((u,i)=>!near3(m[i],mix3(u,b[i],.5),round(u,m[i],b[i]))))return null;
 // ADD terms act after author-specified REPLACE/ADD terms. This is a
 // numerical force perturbation, not a contact parameter or solver default.
 const viable=[0,.5,1].filter(t=>(interpolate(t).caseMechanicalFactor??1)>0);
 if(viable.length<2)return null;
 const old=new Map(previous.results.contact.records.map(r=>[r.id,r]));
 const load=Math.max(1024,...[...old.values()].map(r=>Math.abs(r.normalReactionN)+norm3(r.frictionGlobalN??[0,0,0])));
 const columnsAt=t=>{
  const at=interpolate(t),factor=at.caseMechanicalFactor??1,base=t===0?a:t===.5?m:b,C=[];
  for(const c of contacts){
   const xyz=[];
   for(const dof of axes){
    const f=inspect({...at,nodeLoadTerms:[...(at.nodeLoadTerms??[]),{nodeId:c.nodeId,dof,value:load/factor,mode:'ADD'}]},[]);
    if(!validContactFrame(f)||f.results.contact.records.length)return null;
    const u=contacts.map(d=>nodeDisplacement(f,d));if(!u.every(finite3))return null;
    xyz.push(u.map((v,i)=>scale3(sub3(v,base[i]),1/load)));
   }
   C.push(xyz);
  }
  return C;
 };
 const c0=columnsAt(viable[0]),c1=columnsAt(viable.at(-1));
 if(!c0||!c1)return null;
 for(let j=0;j<contacts.length;j++)for(let k=0;k<3;k++)for(let i=0;i<contacts.length;i++){
  const x=c0[j][k][i],y=c1[j][k][i];
  if(!near3(x,y,round(x,y,scale3(a[i],1/load),scale3(b[i],1/load))))return null;
  // Betti reciprocity verifies the constrained linear structural response.
  for(let l=0;l<3;l++){const q=c0[i][l][j][k];if(Math.abs(x[l]-q)>round(x,q,scale3(a[i],1/load),scale3(a[j],1/load)))return null;}
 }
 const normals=contacts.map(c=>c.normal),CN=contacts.map((_,i)=>contacts.map((_,j)=>column(c0,i,j,normals[j])));
 const tangents=[],anchors=[];
 for(const [i,c] of contacts.entries()){
  const n=normals[i],ref=c.referenceDisplacementMm,prior=nodeDisplacement(previous,c),rec=old.get(c.id);
  if(!rec||!finite3(prior)||!finite3(ref)||!finite3(rec.frictionGlobalN))return null;
  const vectors=[tangent3(sub3(a[i],ref),n),tangent3(sub3(b[i],ref),n),tangent3(sub3(prior,ref),n)];
  const scaledNormal=CN[i].map(v=>scale3(tangent3(v,n),load));
  vectors.push(...scaledNormal,scale3(tangent3(rec.frictionGlobalN,n),1/load));
  const biggest=vectors.reduce((x,y)=>norm3(x)>=norm3(y)?x:y),axis=unit([0,1,2].reduce((x,y)=>Math.abs(n[x])<=Math.abs(n[y])?x:y));
  const v=norm3(biggest)>round(a[i],b[i],ref,prior,scaledNormal)?biggest:tangent3(axis,n);
  const k=[0,1,2].reduce((x,y)=>Math.abs(v[x])>=Math.abs(v[y])?x:y),t=scale3(v,Math.sign(v[k])/norm3(v));
  tangents.push(t);anchors.push(sub3(tangent3(ref,n),scale3(t,dot3(t,ref))));
 }
 const CT=contacts.map((_,i)=>contacts.map((_,j)=>column(c0,i,j,tangents[j])));
 // Verify omitted tangential component using floating-point roundoff, not
 // a possibly loose engineering contact tolerance.
 for(let i=0;i<contacts.length;i++){
  if(!(contacts[i].frictionCoefficient>0))continue;
  const n=normals[i],t=tangents[i],ref=contacts[i].referenceDisplacementMm;
  const orth=v=>sub3(tangent3(v,n),scale3(t,dot3(v,t)));
  for(const u of [a[i],m[i],b[i],nodeDisplacement(previous,contacts[i])])if(norm3(orth(sub3(u,ref)))>round(u,ref))return null;
  for(const d of [...CN[i],...CT[i]])if(norm3(orth(d))>round(d,scale3(a[i],1/load),scale3(b[i],1/load)))return null;
  const f=old.get(contacts[i].id).frictionGlobalN;
  if(norm3(orth(f))>round(f))return null;
 }
 const free=t=>a.map((v,i)=>mix3(v,b[i],t));
 const displacement=(t,r,f)=>free(t).map((u,i)=>contacts.reduce((v,_,j)=>add3(v,add3(scale3(CN[i][j],r[j]),scale3(CT[i][j],f[j]))),u));
 return {normals,tangents,anchors,CN,CT,free,displacement};
}

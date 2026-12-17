// Coupled equilibrium for finite tangential compliance on bilateral holds.
// The normal-only constrained frame is linear. Measure both displacement and
// signed reaction influence columns on that same frame, including off-diagonal
// terms. Solve f = -project_disk(k * (u-u_ref), mu * |normal(f)|).
const dot=(a,b)=>a.reduce((s,x,j)=>s+x*b[j],0);
const maxAbs=a=>a.reduce((m,v)=>Math.max(m,Math.abs(v)),0);
function pivotSolve(A,b){
 const n=b.length,a=A.map((r,i)=>[...r,b[i]]);
 const scales=A.map(r=>maxAbs(r));
 for(let i=0;i<n;i++){
  let p=i;
  for(let j=i+1;j<n;j++)if(Math.abs(a[j][i])/scales[j]>Math.abs(a[p][i])/scales[p])p=j;
  if(!(Math.abs(a[p][i])>1e-13*scales[p]))return null;
  [a[i],a[p]]=[a[p],a[i]];[scales[i],scales[p]]=[scales[p],scales[i]];
  for(let j=i+1;j<n;j++){
   const z=a[j][i]/a[i][i];if(z===0)continue;
   for(let k=i+1;k<=n;k++)a[j][k]-=z*a[i][k];
  }
 }
 const x=Array(n).fill(0);
 for(let i=n-1;i>=0;i--){let v=a[i][n];for(let j=i+1;j<n;j++)v-=a[i][j]*x[j];x[i]=v/a[i][i];}
 return x.every(Number.isFinite)?x:null;
}

export function solveCoupledBilateral({contacts,load,linear,fixed,tolerance,maxIterations}){
 const blocks=[],rows=[];
 for(const c of contacts){
  if(!(c.mu>0))continue;
  const channels=c.tangentRows.map((row,j)=>({row,j})).filter(({row})=>!(row.length===1&&fixed.has(row[0][0])));
  if(!channels.length)continue;
  blocks.push({c,start:rows.length,size:channels.length});
  rows.push(...channels.map(({row,j})=>({row,ref:c.ref[j],j,contact:c})));
 }
 if(!rows.length)return null;
 let base;
 try {base=linear(load);}catch(error){
  // If tangent restraint is needed for rank, leave it to the existing
  // active-set solver; a normal-only influence matrix cannot be formed.
  if(!/singular|unrestrained|zero-stiffness|ill-conditioned/i.test(error.message))throw error;
  return null;
 }
 if(contacts.some(c=>base.redundant.includes(c.id+':n')))return null;
 const measure=(s,row)=>row.reduce((a,[d,v])=>a+v*s.u[d],0);
 const N=s=>blocks.map(({c})=>s.multipliers.get(c.id+':n')??0);
 const n0=N(base),u0=rows.map(r=>measure(base,r.row)-r.ref),C=rows.map(()=>[]),B=blocks.map(()=>[]);
 // Use a load perturbation commensurate with the base RHS to reduce cancellation.
 const probe=Math.max(1,maxAbs(load.filter((_,i)=>i%6<3)),maxAbs(n0));
 for(const {row} of rows){
  const rhs=[...load];for(const [d,v] of row)rhs[d]+=probe*v;
  const s=linear(rhs),normal=N(s);
  rows.forEach((r,i)=>C[i].push((measure(s,r.row)-measure(base,r.row))/probe));
  blocks.forEach((_,i)=>B[i].push((normal[i]-n0[i])/probe));
 }
 const n=rows.length;
 function evaluate(f,jacobian,uOverride,nOverride){
  const r=Array(n),A=jacobian?Array.from({length:n},()=>Array(n)):null,modes=[];
  for(let i=0;i<blocks.length;i++){
   const {c,start,size}=blocks[i],normal=nOverride?.[i]??n0[i]+dot(B[i],f),cap=c.mu*Math.abs(normal);
   const p=Array.from({length:size},(_,j)=>c.kt*(uOverride?.[start+j]??(u0[start+j]+dot(C[start+j],f))));
   const length=Math.hypot(...p),sliding=length>cap;
   modes.push(sliding?'SLIP':'STICK');
   const e=p.map(v=>length?v/length:0);
   for(let j=0;j<size;j++){
    const m=start+j;
    r[m]=f[m]+(sliding?cap*e[j]:p[j]);
    if(!A)continue;
    for(let k=0;k<n;k++){
     let deriv=c.kt*C[m][k];
     if(sliding)deriv=c.mu*Math.sign(normal)*B[i][k]*e[j]+cap/length*(deriv-e[j]*e.reduce((s,x,l)=>s+x*c.kt*C[start+l][k],0));
     A[m][k]=Number(m===k)+deriv;
    }
   }
  }
  return {r,A,modes,max:maxAbs(r),merit:Math.hypot(...r)};
 }
 const initialNormalN=[...n0];
 const trace=()=>({initialNormalN,normalInfluence:B,tangentDofs:rows.map(r=>({nodeId:r.contact.nodeId,axis:r.row[0][0]%6})),contactIds:blocks.map(({c})=>c.nodeId)});
 let f=Array(n).fill(0),state=evaluate(f,true),iterations=0,verified=null,refreshes=0;
 while(iterations<maxIterations){
  iterations++;
  if(state.max<=tolerance){
   const applied=[...load];rows.forEach(({row},i)=>{for(const [d,v] of row)applied[d]+=v*f[i];});
   const s=linear(applied),normal=N(s),u=rows.map(r=>measure(s,r.row)-r.ref);
   const check=evaluate(f,false,u,normal);
   if(check.r.every(Number.isFinite)&&check.max<=tolerance){
    verified={s,applied,modes:check.modes,normal,lawResidualN:check.max};break;
   }
   // Re-anchor the affine intercept at the actual solve (round-off), retaining
   // the same Jacobian. The final check always uses reassembled frame results.
   if(refreshes++>=4)break;
   u.forEach((x,i)=>{u0[i]=x-dot(C[i],f);});
   normal.forEach((x,i)=>{n0[i]=x-dot(B[i],f);});
   state=evaluate(f,true);
  }
  const step=pivotSolve(state.A,state.r.map(v=>-v));
  if(!step)break;
  let next=null;
  for(let a=1;a>=1/4096;a/=2){
   const trial=f.map((x,i)=>x+a*step[i]),q=evaluate(trial,false);
   if(q.merit<state.merit){next=trial;break;}
  }
  if(!next)break;
  f=next;state=evaluate(f,true);
 }
 const witness={algorithm:'COUPLED_BILATERAL_FORCE_DISK',iterations,linearInfluenceColumns:n,accepted:Boolean(verified),lawResidualN:verified?.lawResidualN??state.max};
 if(!verified)return {witness,...trace()};
 const forceById=new Map(contacts.map(c=>[c.id,{force:[0,0],mode:'NORMAL'}]));
 blocks.forEach(({c},j)=>{forceById.get(c.id).mode=verified.modes[j];});
 rows.forEach(({j,contact},i)=>{forceById.get(contact.id).force[j]=f[i];});
 return {...verified,forceById,witness,...trace()};
}

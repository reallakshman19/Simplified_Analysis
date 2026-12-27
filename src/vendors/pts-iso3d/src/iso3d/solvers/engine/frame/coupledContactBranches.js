// Recovery for a repeating two-contact finite-friction active set.
// The existing constrained frame solver supplies all cross-contact sensitivities.
// Direction candidates are not a completeness proof for arbitrary spatial slip.
// Accept only a fully admissible actual equilibrium; never accept a forced mode.
const norm=v=>Math.hypot(...v),mul=(v,s)=>v.map(x=>x*s),sub=(a,b)=>a.map((v,i)=>v-b[i]);
export function admissibleFiniteBranch(records,tolN,tolU){
 return records.every(q=>{
  const N=q.normalReactionN,gap=q.clearanceMm,f=q.frictionN,cap=q.frictionLimitN,p=q.slipMm;
  if(![N,gap,cap,...f,...p].every(Number.isFinite))return false;
  if(!q.active)return gap>=-tolU&&Math.abs(N)<=tolN&&norm(f)<=tolN;
  if(N< -tolN||Math.abs(gap)>tolU||norm(f)>cap+tolN)return false;
  if(q.mode==='STICK')return norm(p)<=tolU;
  if(q.mode!=='SLIP')return norm(f)<=tolN;
  const m=norm(p);return m>0&&norm(sub(f,mul(p,-cap/m)))<=tolN;
 });
}
function directions(q){
 const out=[];
 for(const v of [q.frictionN,mul(q.slipMm,-1),[1,0],[-1,0],[0,1],[0,-1]]){
  if(norm(v)<=1e-12)continue;const u=mul(v,1/norm(v));
  if(!out.some(w=>norm(sub(w,u))<1e-10))out.push(u);
 }return out;
}
function solveMagnitudes(base,response,mu){
 const n=base.length;if(n===0)return [];
 const A=base.map((_,i)=>base.map((_,j)=>Number(i===j)-mu[i]*response[j][i])),b=base.map((v,i)=>mu[i]*v);
 if(n===1)return Math.abs(A[0][0])>1e-12?[b[0]/A[0][0]]:null;
 const [[a,c],[e,g]]=A,det=a*g-c*e;
 if(Math.abs(det)<=1e-12*Math.max(1,Math.abs(a*g),Math.abs(c*e)))return null;
 return [(g*b[0]-c*b[1])/det,(a*b[1]-e*b[0])/det];
}
export function recoverCoupledContactBranch({contacts,records,evaluate,tolN,tolU,budget}){
 // This implementation addresses the demonstrated two-contact, rigid-normal,
 // finite-friction cycle. Other contact models retain the existing algorithm.
 if(contacts.length!==2||contacts.some(c=>c.kt==null||!c.mu||c.stiffness!=null)||budget<=0)return {result:null,attempts:0};
 const old=contacts.map(c=>({active:c.active,mode:c.mode,slip:[...c.slip]}));
 const candidates=records.map(q=>[...directions(q).map(dir=>({mode:'SLIP',dir})),{mode:'STICK'},{mode:'OPEN'}]);
 // Try simultaneous sliding first, then other active sets. No mode is forced.
 const branches=candidates[0].flatMap(a=>candidates[1].map(b=>[a,b])).sort((a,b)=>b.filter(x=>x.mode==='SLIP').length-a.filter(x=>x.mode==='SLIP').length);
 let attempts=0;
 const restore=()=>contacts.forEach((c,i)=>Object.assign(c,old[i]));
 for(const branch of branches){
  if(attempts>=budget)break;attempts++;
  contacts.forEach((c,i)=>Object.assign(c,{active:branch[i].mode!=='OPEN',mode:branch[i].mode,slip:[0,0]}));
  try{
   const base=evaluate(),sliding=branch.map((b,i)=>b.mode==='SLIP'?i:-1).filter(i=>i>=0);
   if(base.redundant.length)continue;
   const n0=sliding.map(i=>base.records[i].normalReactionN);
   // Each unit tangential force changes every active normal reaction.
   const scale=Math.max(1,...n0.map(Math.abs)),response=sliding.map(i=>{
    contacts[i].slip=mul(branch[i].dir,scale);let q;
    try{q=evaluate();}finally{contacts[i].slip=[0,0];}
    return sliding.map((j,k)=>(q.records[j].normalReactionN-n0[k])/scale);
   });
   const magnitudes=solveMagnitudes(n0,response,sliding.map(i=>contacts[i].mu));
   if(!magnitudes||magnitudes.some(v=>!Number.isFinite(v)||v< -tolN))continue;
   sliding.forEach((i,j)=>contacts[i].slip=mul(branch[i].dir,Math.max(0,magnitudes[j])));
   const result=evaluate();
   if(!result.redundant.length&&admissibleFiniteBranch(result.records,tolN,tolU))return {result,attempts};
  }catch(error){/* incompatible trial: try another physically admissible branch */}
 }
 restore();return {result:null,attempts};
}

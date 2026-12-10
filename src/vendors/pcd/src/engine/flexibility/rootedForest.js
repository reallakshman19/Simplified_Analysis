// Exact equilibrium of a rooted physical tree with one fully prescribed support per component.
import {add,sub,scale,cross,zeros} from './vector.js';
import {distributedWrench} from './physicalMember.js';
import {memberRecord,motionFromStart,motionFromEnd} from './recovery.js';
export function memberEndLoad(el){
 const {path,q,variation,points}=el,end=path.point(path.L),w=distributedWrench(path,q,variation,path.L,end);
 let F=w.slice(0,3),M=w.slice(3);
 for(const p of points){F=add(F,p.forceN);M=add(M,add(p.momentNmm,cross(sub(path.point(p.stationMm),end),p.forceN)));}
 return [...F,...M];
}
export function oppositeEnd(el,w,load){
 const d=sub(el.b,el.a),F=w.slice(0,3),M=w.slice(3);
 return [...sub(load.slice(0,3),F),...add(sub(load.slice(3),M),cross(d,F))];
}
export function solveRootedForest(c,tol){
 const {nodes,members,supports}=c,adj=nodes.map(()=>[]),byNode=nodes.map(()=>[]);
 for(const e of members){adj[e.ai].push([e.bi,e]);adj[e.bi].push([e.ai,e]);}
 for(const s of supports)byNode[s.i].push(s);
 const seen=new Set(),groups=[];
 for(let root=0;root<nodes.length;root++){
  if(seen.has(root))continue;
  const ids=[root];seen.add(root);let edges=0;
  for(let i=0;i<ids.length;i++){const n=ids[i];edges+=adj[n].length;for(const [v] of adj[n])if(!seen.has(v)){seen.add(v);ids.push(v);}}
  const owners=ids.filter(i=>byNode[i].length);
  if(edges/2!==ids.length-1||owners.length!==1||byNode[owners[0]].length!==6||byNode[owners[0]].some(s=>s.stiffness!==undefined))return null;
  groups.push({root:owners[0]});
 }
 const nodeResults=Object.create(null),memberResults=Object.create(null),wrenches=new Map(),warnings=[];
 for(const group of groups){
  const root=group.root,order=[root],parent=new Map([[root,null]]),acc=new Map();
  for(let j=0;j<order.length;j++){const i=order[j];acc.set(i,[...(nodes[i].load??zeros(6))]);for(const [v,e] of adj[i])if(!parent.has(v)){parent.set(v,{i,e});order.push(v);}}
  for(let j=order.length-1;j>0;j--){
   const i=order[j],{i:p,e}=parent.get(i),d=sub(e.b,e.a),load=memberEndLoad(e),a=acc.get(i);let w,contribution;
   if(i===e.bi){const F=add(a.slice(0,3),load.slice(0,3));w=[...F,...add(add(a.slice(3),load.slice(3)),cross(d,F))];contribution=w;}
   else{w=scale(a,-1);contribution=oppositeEnd(e,w,load);}
   wrenches.set(e.i,w);acc.set(p,add(acc.get(p),contribution));
  }
  const fixed=zeros(6);byNode[root].forEach(s=>fixed[s.d]=s.value);
  const nr=(i,disp,rot,reaction=zeros(6))=>({pointMm:nodes[i].xyz,displacement:disp,rotation:rot,reaction});
  nodeResults[nodes[root].id]=nr(root,fixed.slice(0,3),fixed.slice(3),scale(acc.get(root),-1));
  for(let j=1;j<order.length;j++){const i=order[j],{i:p,e}=parent.get(i),w=wrenches.get(e.i),prev=nodeResults[nodes[p].id],motion=i===e.bi?motionFromStart(e,w,prev,e.path.L):motionFromEnd(e,w,prev);nodeResults[nodes[i].id]=nr(i,motion.displacement,motion.rotation);}
 }
 let maxResidual=0,loadScale=1,compatibility=0;const eq=nodes.map((n,i)=>add(n.load??zeros(6),nodeResults[n.id].reaction));
 for(const e of members){const w=wrenches.get(e.i),end=oppositeEnd(e,w,memberEndLoad(e));eq[e.ai]=add(eq[e.ai],w);eq[e.bi]=add(eq[e.bi],end);
  for(const v of [w,end])for(let j=0;j<6;j++)loadScale=Math.max(loadScale,Math.abs(v[j])/(j<3?1:c.Lref));
  memberResults[e.m.id]=memberRecord(e,w,nodeResults[nodes[e.ai].id],tol);
  const actual=nodeResults[nodes[e.bi].id],endMotion=memberResults[e.m.id].stations.at(-1);for(let j=0;j<3;j++)compatibility=Math.max(compatibility,Math.abs(actual.displacement[j]-endMotion.displacement[j]),c.Lref*Math.abs(actual.rotation[j]-endMotion.rotation[j]));
  if(e.m.arc&&!Number.isFinite(e.m.bendFlexibility))warnings.push(e.m.id+': geometric bend only; no sourced flexibility factor');
 }
 for(const row of eq)for(let j=0;j<6;j++)maxResidual=Math.max(maxResidual,Math.abs(row[j])/(j<3?1:c.Lref));
 return {methodId:'PHYSICAL_FORCE_FLEXIBILITY_3D',status:'CALCULATED',warnings,results:{nodeResults,memberResults,diagnostics:{algorithm:'ROOTED_PHYSICAL_FOREST',rank:6*nodes.length,redundants:0,physicalMembers:members.length,equilibriumResidualScaledN:maxResidual,relativeEquilibriumResidual:maxResidual/loadScale,compatibilityResidualScaledMm:compatibility,relativeTolerance:tol,quadrature:'GAUSS_16',lengthScaleMm:c.Lref}}};
}

import {add,sub,scale,dot,zeros} from './vector.js';
import {physicalSection,sectionWrench,complianceDot} from './physicalMember.js';
import {quadrature,memberIncrement,memberRecord,motionFromStart,motionFromEnd} from './recovery.js';
import {jointDot} from './junctionCompliance.js';
import {oppositeEnd} from './rootedForest.js';
import {anchoredBasis} from './anchoredBasis.js';
import {generalBasis} from './generalBasis.js';
import {sparsePositive} from './sparsePositive.js';
export function solveAnchoredRedundants(c,tol,caseSession,cacheEnabled=true){
 const b=anchoredBasis(c)??generalBasis(c,tol);
 const {nodes,members,supports,Lref}=c,{k,wm,rm,partW,partR,roots,parent,order,byNode,loads}=b;
 const H=Array.from({length:k},()=>new Map()),g=zeros(k);
 function term(i,j,v){if(v!==0){H[i].set(j,(H[i].get(j)??0)+v);if(i!==j)H[j].set(i,(H[j].get(i)??0)+v);}}
 for(const e of members){const columns=[...wm[e.i]];if(!columns.length||e.m.rigid)continue;
  const inc=memberIncrement(e,partW[e.i]);for(const [i,w] of columns)g[i]+=dot(w.slice(0,3),inc.forceGradient)+dot(w.slice(3),inc.rotation);
  if(e.m.junction){for(let a=0;a<columns.length;a++)for(let j=0;j<=a;j++)term(columns[a][0],columns[j][0],jointDot(e.m.junction,columns[a][1],columns[j][1]));continue;}
  // Local complementary flexibility: assemble only intersecting virtual load paths.
  quadrature(e.path.L,(s,weight)=>{const t=e.path.tangent(s),p=physicalSection(e.m,s/e.path.L),z=columns.map(([i,w])=>[i,sectionWrench(e.path,zeros(3),e.a,w,s)]);
   for(let a=0;a<z.length;a++)for(let j=0;j<=a;j++)term(z[a][0],z[j][0],weight*complianceDot(z[a][1],z[j][1],t,p));
  });
 }
 supports.forEach((s,j)=>{const z=[...rm[j]],v=(s.stiffness===undefined?0:partR[j]/s.stiffness)-s.value;for(let a=0;a<z.length;a++){g[z[a][0]]+=z[a][1]*v;if(s.stiffness!==undefined)for(let i=0;i<=a;i++)term(z[a][0],z[i][0],z[a][1]*z[i][1]/s.stiffness);}});
 const f=k?(caseSession?caseSession.solve(H,scale(g,-1),tol,cacheEnabled):sparsePositive(H,scale(g,-1),tol)):{x:[],originalNonzeros:0,factorNonzeros:0,minPivot:null},methodId='PHYSICAL_FORCE_FLEXIBILITY_3D';
 if(!f)return {methodId,status:'UNDEFINED',warnings:['Sparse redundant force system has zero or numerically dependent flexibility.'],results:null};
 const x=f.x,w=partW.map((v,i)=>{for(const [j,z] of wm[i])v=add(v,scale(z,x[j]));return v;}),reactions=partR.map((v,i)=>{for(const [j,z] of rm[i])v+=z*x[j];return v;}),nodeResults=Object.create(null),memberResults=Object.create(null),warnings=[];
 const nr=(i,m)=>({pointMm:nodes[i].xyz,displacement:m.displacement,rotation:m.rotation,reaction:zeros(6)});
 for(const i of roots){const u=zeros(6);if(!b.general)byNode[i].forEach(s=>u[s.d]=s.value);nodeResults[nodes[i].id]=nr(i,{displacement:u.slice(0,3),rotation:u.slice(3)});}
 for(const i of order.slice(roots.length)){const p=parent.get(i),e=p.e,prev=nodeResults[nodes[p.i].id];nodeResults[nodes[i].id]=nr(i,i===e.bi?motionFromStart(e,w[e.i],prev,e.path.L):motionFromEnd(e,w[e.i],prev));}
 if(b.correctMotions)b.correctMotions(nodeResults,reactions);
 supports.forEach((s,j)=>nodeResults[s.id].reaction[s.d]=reactions[j]);
 let compatibility=0,residual=0,loadScale=1,referenceMotion=1;
 const eq=nodes.map(n=>add(n.load??zeros(6),nodeResults[n.id].reaction));
 for(const e of members){const a=nodeResults[nodes[e.ai].id],b=nodeResults[nodes[e.bi].id],end=oppositeEnd(e,w[e.i],loads[e.i]);eq[e.ai]=add(eq[e.ai],w[e.i]);eq[e.bi]=add(eq[e.bi],end);
  const rec=memberRecord(e,w[e.i],a,tol),v=rec.stations.at(-1);memberResults[e.m.id]=rec;
  for(let j=0;j<3;j++){compatibility=Math.max(compatibility,Math.abs(v.displacement[j]-b.displacement[j]),Lref*Math.abs(v.rotation[j]-b.rotation[j]));referenceMotion=Math.max(referenceMotion,Math.abs(v.displacement[j]),Math.abs(b.displacement[j]),Lref*Math.abs(b.rotation[j]));}
  for(const row of [w[e.i],end])for(let j=0;j<6;j++)loadScale=Math.max(loadScale,Math.abs(row[j])/(j<3?1:Lref));
  if(e.m.arc&&!Number.isFinite(e.m.bendFlexibility))warnings.push(e.m.id+': geometric bend only; no sourced flexibility factor');
 }
 supports.forEach((s,i)=>{const n=nodeResults[s.id],u=s.d<3?n.displacement[s.d]:n.rotation[s.d-3],v=s.value-(s.stiffness===undefined?0:reactions[i]/s.stiffness);compatibility=Math.max(compatibility,Math.abs(u-v)*(s.d<3?1:Lref));});
 for(const a of eq)for(let j=0;j<6;j++)residual=Math.max(residual,Math.abs(a[j])/(j<3?1:Lref));
 if(compatibility>100*tol*referenceMotion||residual>100*tol*loadScale)warnings.push('Sparse force solution residual exceeds numerical target; inspect compatibility and equilibrium.');
 return {methodId,status: warnings.some(v=>v.startsWith('Sparse force solution'))?'PARTIAL':'CALCULATED',warnings,results:{nodeResults,memberResults,diagnostics:{algorithm:b.general?'SPARSE_GENERAL_FORCE_METHOD':'SPARSE_ANCHORED_FORCE_METHOD',rank:6*nodes.length,redundants:k,physicalMembers:members.length,equilibriumResidualScaledN:residual,relativeEquilibriumResidual:residual/loadScale,compatibilityResidualScaledMm:compatibility,relativeTolerance:tol,quadrature:'GAUSS_16',lengthScaleMm:Lref,flexibilityNonzeros:f.originalNonzeros,factorNonzeros:f.factorNonzeros,caseFactorReuse:{matrixReused:f.factorReused===true,factorReuses:f.factorReused===true?1:0},minScaledPivot:f.minPivot,rootAnchors:b.general?0:roots.length,physicalSupportBasis:b.general?'DISTRIBUTED_SIX_WRENCH_DIRECTIONS':'FULL_ANCHOR'}}};
}

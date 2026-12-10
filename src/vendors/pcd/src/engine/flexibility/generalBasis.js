// Six independent physical support wrench directions per connected component.
// Only the six-dimensional rigid-body balance is dense; all redundant forces use sparse paths.
import {add,sub,scale,dot,cross,norm,zeros} from './vector.js';
import {memberEndLoad,oppositeEnd} from './rootedForest.js';
function unit(d,L){const v=zeros(6);v[d]=d<3?1:L;return v;}
function shift(w,p){return [...w.slice(0,3),...add(w.slice(3),cross(p,w.slice(0,3)))];}
function normalize(w,L){return [...w.slice(0,3),...scale(w.slice(3),1/L)];}
function solveSix(A,b,tol){
 const m=A.map((r,i)=>[...r,b[i]]);
 for(let j=0;j<6;j++){let p=j;for(let i=j+1;i<6;i++)if(Math.abs(m[i][j])>Math.abs(m[p][j]))p=i;
  if(Math.abs(m[p][j])<=tol)throw Error('Mechanism or insufficient independent support directions');
  [m[j],m[p]]=[m[p],m[j]];m[j]=scale(m[j],1/m[j][j]);
  for(let i=0;i<6;i++)if(i!==j)m[i]=sub(m[i],scale(m[j],m[i][j]));
 }
 return m.map(r=>r[6]);
}
function transfer(child,e,a,load){
 const d=sub(e.b,e.a);
 if(child===e.bi){const F=add(a.slice(0,3),load.slice(0,3)),w=[...F,...add(add(a.slice(3),load.slice(3)),cross(d,F))];return [w,w];}
 const w=scale(a,-1);return [w,oppositeEnd(e,w,load)];
}
export function generalBasis(c,tol){
 const {nodes,members,supports,Lref}=c,byNode=nodes.map(()=>[]),adj=nodes.map(()=>[]),seen=new Set(),groups=[],roots=[],parent=new Map(),used=new Set(),component=new Map();
 supports.forEach((s,i)=>byNode[s.i].push({...s,index:i}));
 members.forEach(e=>{adj[e.ai].push([e.bi,e]);adj[e.bi].push([e.ai,e]);});
 for(let seed=0;seed<nodes.length;seed++){
  if(seen.has(seed))continue;const ids=[seed];seen.add(seed);
  for(let j=0;j<ids.length;j++)for(const [v] of adj[ids[j]])if(!seen.has(v)){seen.add(v);ids.push(v);}
  const root=ids.reduce((a,i)=>byNode[i].length>byNode[a].length?i:a,seed),origin=nodes[root].xyz,L=ids.reduce((l,i)=>Math.max(l,norm(sub(nodes[i].xyz,origin))),Lref),ss=ids.flatMap(i=>byNode[i]);
  const columns=ss.map(s=>({s,w:normalize(shift(unit(s.d,L),sub(nodes[s.i].xyz,origin)),L)})),piv=[],ortho=[];
  for(let k=0;k<6;k++){let best=null,bestNorm=0;for(const entry of columns){if(piv.includes(entry))continue;let v=entry.w;for(const q of ortho)v=sub(v,scale(q,dot(q,v)));for(const q of ortho)v=sub(v,scale(q,dot(q,v)));const n=norm(v);if(n>bestNorm){bestNorm=n;best={entry,v};}}
   if(!best||bestNorm<=tol)throw Error('Mechanism or unconstrained rigid-body motion: component '+nodes[root].id+' lacks six independent physical support directions');
   piv.push(best.entry);ortho.push(scale(best.v,1/bestNorm));
  }
  const A=Array.from({length:6},(_,i)=>piv.map(p=>p.w[i])),pivotSet=new Set(piv.map(p=>p.s.index)),g={root,origin,L,ids,ss,piv,A,pivotSet};groups.push(g);roots.push(root);
  ids.forEach(i=>component.set(i,g));parent.set(root,null);const queue=[root];
  for(let j=0;j<queue.length;j++)for(const [v,e] of adj[queue[j]])if(!parent.has(v)){parent.set(v,{i:queue[j],e});queue.push(v);used.add(e.i);}
  g.order=queue;
 }
 const order=[...roots,...groups.flatMap(g=>g.order.slice(1))],loads=members.map(memberEndLoad),partW=members.map(()=>zeros(6)),partR=supports.map(()=>0),acc=nodes.map(n=>[...(n.load??zeros(6))]);
 const chords=members.filter(e=>!used.has(e.i)),wm=members.map(()=>new Map()),rm=supports.map(()=>new Map());let k=0;
 for(const e of chords)acc[e.bi]=add(acc[e.bi],loads[e.i]);
 for(let j=order.length-1;j>=roots.length;j--){const i=order[j],p=parent.get(i),[w,v]=transfer(i,p.e,acc[i],loads[p.e.i]);partW[p.e.i]=w;acc[p.i]=add(acc[p.i],v);}
 function put(map,i,v){map.set(i,add(map.get(i)??zeros(6),v));}
 const depth=new Map(roots.map(i=>[i,0]));for(const i of order.slice(roots.length))depth.set(i,depth.get(parent.get(i).i)+1);
 function ancestor(a,b){while(depth.get(a)>depth.get(b))a=parent.get(a).i;while(depth.get(b)>depth.get(a))b=parent.get(b).i;while(a!==b){a=parent.get(a).i;b=parent.get(b).i;}return a;}
 function trace(i,w,ws,stop){while(i!==stop&&parent.get(i)){const p=parent.get(i),[a,v]=transfer(i,p.e,w,zeros(6));put(ws,p.e.i,a);i=p.i;w=v;}return w;}
 function balance(g,w,ws,rs){const x=solveSix(g.A,scale(normalize(w,g.L),-1),tol);
  g.piv.forEach(({s},j)=>{if(x[j]===0)return;const v=scale(unit(s.d,g.L),x[j]);rs.set(s.index,(rs.get(s.index)??0)+v[s.d]);trace(s.i,v,ws);});
 }
 for(const g of groups){const ws=new Map(),rs=new Map();balance(g,acc[g.root],ws,rs);for(const [i,v] of ws)partW[i]=add(partW[i],v);for(const [i,v] of rs)partR[i]=v;}
 function column(ws,rs){for(const [i,w] of ws)if(w.some(v=>v!==0))wm[i].set(k,w);for(const [i,v] of rs)if(v!==0)rm[i].set(k,v);k++;}
 for(const e of chords)for(let d=0;d<6;d++){const w=unit(d,Lref),ws=new Map([[e.i,w]]),rs=new Map(),stop=ancestor(e.ai,e.bi);trace(e.ai,w,ws,stop);trace(e.bi,oppositeEnd(e,w,zeros(6)),ws,stop);column(ws,rs);}
 for(const g of groups)for(const s of g.ss){if(g.pivotSet.has(s.index))continue;const w=unit(s.d,Lref),ws=new Map(),rs=new Map([[s.index,w[s.d]]]);balance(g,trace(s.i,w,ws),ws,rs);column(ws,rs);}
 function correctMotions(nodeResults,reactions){
  for(const g of groups){const b=g.piv.map(({s})=>{const n=nodeResults[nodes[s.i].id],u=s.d<3?n.displacement[s.d]:n.rotation[s.d-3],target=s.value-(s.stiffness===undefined?0:reactions[s.index]/s.stiffness);return (target-u)*(s.d<3?1:g.L);});
   const u=solveSix(g.piv.map(p=>p.w),b,tol),rot=scale(u.slice(3),1/g.L);
   for(const i of g.ids){const n=nodeResults[nodes[i].id];n.displacement=add(n.displacement,add(u.slice(0,3),cross(rot,sub(nodes[i].xyz,g.origin))));n.rotation=add(n.rotation,rot);}
  }
 }
 return {roots,parent,order,byNode,partW,partR,wm,rm,k,loads,correctMotions,general:true};
}

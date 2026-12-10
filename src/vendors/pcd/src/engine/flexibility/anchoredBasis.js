// Multi-source physical forest; cut non-tree members and non-root support DOFs.
import {add,sub,scale,cross,zeros} from './vector.js';
import {memberEndLoad,oppositeEnd} from './rootedForest.js';
export function anchoredBasis(c){
 const {nodes,members,supports,Lref}=c,byNode=nodes.map(()=>[]),adj=nodes.map(()=>[]);
 supports.forEach((s,i)=>byNode[s.i].push({...s,index:i}));members.forEach(e=>{adj[e.ai].push([e.bi,e]);adj[e.bi].push([e.ai,e]);});
 const roots=byNode.flatMap((s,i)=>s.length===6&&s.every(v=>v.stiffness===undefined)?[i]:[]);
 if(!roots.length)return null;
 const parent=new Map(roots.map(i=>[i,null])),order=roots.slice(),used=new Set();
 for(let i=0;i<order.length;i++){const k=order[i];for(const [v,e] of adj[k])if(!parent.has(v)){parent.set(v,{i:k,e});order.push(v);used.add(e.i);}}
 if(order.length!==nodes.length)return null;
 const loads=members.map(memberEndLoad),partW=members.map(()=>zeros(6)),partR=supports.map(()=>0),acc=nodes.map(n=>[...(n.load??zeros(6))]);
 const rootSet=new Set(roots),chords=members.filter(e=>!used.has(e.i)),extra=supports.map((s,i)=>({...s,index:i})).filter(s=>!rootSet.has(s.i));
 for(const e of chords)acc[e.bi]=add(acc[e.bi],loads[e.i]);
 function transfer(child,e,a,load){const d=sub(e.b,e.a);if(child===e.bi){const F=add(a.slice(0,3),load.slice(0,3)),w=[...F,...add(add(a.slice(3),load.slice(3)),cross(d,F))];return [w,w];}const w=scale(a,-1);return [w,oppositeEnd(e,w,load)];}
 for(let j=order.length-1;j>=roots.length;j--){const i=order[j],p=parent.get(i),[w,v]=transfer(i,p.e,acc[i],loads[p.e.i]);partW[p.e.i]=w;acc[p.i]=add(acc[p.i],v);}
 roots.forEach(i=>byNode[i].forEach(s=>partR[s.index]=-acc[i][s.d]));
 // Only store nonzero virtual wrenches on the actual path to an anchor.
 const wm=members.map(()=>new Map()),rm=supports.map(()=>new Map());let k=0;
 function put(map,i,v){const a=map.get(i)??zeros(6);map.set(i,add(a,v));}
 function trace(i,w,ws,rs){while(parent.get(i)){const p=parent.get(i),[a,v]=transfer(i,p.e,w,zeros(6));put(ws,p.e.i,a);i=p.i;w=v;}byNode[i].forEach(s=>rs.set(s.index,(rs.get(s.index)??0)-w[s.d]));}
 function column(ws,rs){for(const [i,w] of ws)if(w.some(v=>v!==0))wm[i].set(k,w);for(const [i,v] of rs)if(v!==0)rm[i].set(k,v);k++;}
 for(const e of chords)for(let d=0;d<6;d++){const w=zeros(6);w[d]=d<3?1:Lref;const ws=new Map([[e.i,w]]),rs=new Map();trace(e.ai,w,ws,rs);trace(e.bi,oppositeEnd(e,w,zeros(6)),ws,rs);column(ws,rs);}
 for(const s of extra){const w=zeros(6);w[s.d]=s.d<3?1:Lref;const ws=new Map(),rs=new Map([[s.index,w[s.d]]]);trace(s.i,w,ws,rs);column(ws,rs);}
 return {roots,parent,order,byNode,partW,partR,wm,rm,k,loads};
}

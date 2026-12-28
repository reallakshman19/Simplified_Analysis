import {connectedGroups} from './validateSketchTopology.js';
import {connectionIndex} from '../commands/connectionIndex.js';
import {applyAutoConnect} from './repairPlan.js';
const point=p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite);
export const topologyColors=['#38bdf8','#f9a8d4','#a3e635','#c4b5fd','#fb923c','#67e8f9','#facc15','#a5b4fc'];
export function topologyView(nodes,segments){
 const groups=connectedGroups(nodes,segments),byMember=new Map(),idx=connectionIndex(segments);
 groups.forEach((g,i)=>g.segmentIds.forEach(id=>byMember.set(id,topologyColors[i%topologyColors.length])));
 const lines=segments.flatMap(s=>{const a=nodes[s.startNode]?.pos,b=nodes[s.endNode]?.pos;return point(a)&&point(b)?[{id:s.id,a,b,color:byMember.get(s.id)}]:[];});
 const ends=[],orphans=[];
 for(const [id,n] of Object.entries(nodes)){if(!point(n.pos))continue;const degree=idx.byNode.get(id)?.length??0;if(degree===1)ends.push({id,pos:n.pos});if(!degree)orphans.push({id,pos:n.pos});}
 return {groups,lines,ends,orphans};
}
export function pairWitness(nodes,ids){
 if(!Array.isArray(ids)||ids.length!==2||ids[0]===ids[1])return null;
 const [a,b]=ids.map(id=>nodes[id]?.pos);if(!point(a)||!point(b))return null;
 const delta=b.map((v,i)=>v-a[i]);return {ids,a,b,delta,distanceMm:Math.hypot(...delta)};
}
// Pure preview of only explicitly selected authored candidate pairs. Never
// publish its graph; the existing transaction owner revalidates on Apply.
export function topologyRepairWitness(state,plan,selected){
 const draft=applyAutoConnect(plan,state,selected);if(!draft.ok)return {ok:false,reason:draft.reason};
 const rows=draft.pairs.map(p=>{
  const member=state.segments.find(s=>s.id===p.dropMember),far=member.startNode===p.drop?member.endNode:member.startNode;
  return {...pairWitness(state.nodes,[p.keep,p.drop]),id:p.id,memberId:member.id,far:state.nodes[far].pos,oldLength:Math.hypot(...state.nodes[far].pos.map((v,i)=>v-state.nodes[p.drop].pos[i])),newLength:Math.hypot(...state.nodes[far].pos.map((v,i)=>v-state.nodes[p.keep].pos[i]))};
 });
 return {ok:true,nodes:state.nodes,segments:state.segments,revision:state.modelRevision,plan,selected:[...selected],rows,groupCountBefore:draft.groupCountBefore,groupCountAfter:draft.groupCountAfter};
}

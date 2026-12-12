import {connectionIndex,rigidSpan} from './connectionIndex.js';
import {multiSpanTransaction} from './multiSpanTransaction.js';
import {retainedPipeProperties} from './pipeMassCustody.js';
// Insert a live shared port without altering the route or inventing a restraint.
export function splitStraightPipe(state,id,distanceMm){
 const idx=connectionIndex(state.segments),s=idx.byId.get(id);
 if(!s||rigidSpan(s)||!Number.isFinite(distanceMm)||distanceMm<=0)return null;
 const a=state.nodes[s.startNode]?.pos,b=state.nodes[s.endNode]?.pos;
 if(!a||!b)return null;const L=Math.hypot(...b.map((x,i)=>x-a[i]));
 if(!(distanceMm<L))return null;
 const t=distanceMm/L,position=a.map((x,i)=>x+(b[i]-x)*t),branch=s.properties?.sourceBranchId??s.sourceBranchId;
 let k=1;while(state.nodes[id+'-split-port-'+k]||idx.byId.has(id+'-split-'+k))k++;
 const port=id+'-split-port-'+k,down=id+'-split-'+k;
 const props=(fraction,role)=>({...retainedPipeProperties(s.properties,fraction),sourceParentSegmentId:s.properties?.sourceParentSegmentId??s.id,sourceSplitRole:role});
 const first={...s,endNode:port,length:distanceMm,properties:props(t,'USER_SPLIT_UPSTREAM')};
 const second={...s,id:down,startNode:port,length:L-distanceMm,properties:props(1-t,'USER_SPLIT_DOWNSTREAM')};
 const tx=multiSpanTransaction(state,[{id,segments:[first,second]}],{[port]:{type:'free',pos:position,meta:{derivedFromSegmentId:id,...(branch?{sourceBranchId:branch}:{})}}});
 return tx?{...tx,selectedNodeId:port}:null;
}

// World-space hit projected onto the live axis, not the cylinder surface.
export function splitDistanceAtPoint(state,id,point){
 const s=connectionIndex(state.segments).byId.get(id);
 if(!s||rigidSpan(s)||!Array.isArray(point)||point.length!==3||!point.every(Number.isFinite))return null;
 const a=state.nodes[s.startNode]?.pos,b=state.nodes[s.endNode]?.pos;if(!a||!b)return null;
 const v=b.map((x,i)=>x-a[i]),L=Math.hypot(...v);if(!(L>0))return null;
 const distance=v.reduce((sum,x,i)=>sum+x*(point[i]-a[i]),0)/L;
 return Number.isFinite(distance)&&distance>0&&distance<L?distance:null;
}

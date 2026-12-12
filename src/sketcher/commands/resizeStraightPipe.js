import {connectionIndex,rigidSpan,rigidSelectionClosure} from './connectionIndex.js';
import {moveNodeToPosition} from './moveNodeToPosition.js';
// Author a true axial length change while holding the chosen live endpoint.
// Connected rigid components follow; never silently stretch a rigid span.
export function resizeStraightPipe(state,id,fixedRole,targetLength){
 const s=connectionIndex(state.segments).byId.get(id);
 if(!s||rigidSpan(s)||!['start','end'].includes(fixedRole)||!Number.isFinite(targetLength)||targetLength<=0)return null;
 const fixed=fixedRole==='start'?s.startNode:s.endNode,moving=fixedRole==='start'?s.endNode:s.startNode;
 const a=state.nodes[fixed]?.pos,b=state.nodes[moving]?.pos;if(!a||!b)return null;
 const v=b.map((x,i)=>x-a[i]),L=Math.hypot(...v);if(!(L>0)||L===targetLength)return null;
 if(rigidSelectionClosure(state,new Set([moving])).has(fixed))return null;
 const next=moveNodeToPosition(state,moving,a.map((x,i)=>x+v[i]*targetLength/L));
 if(!next)return null;
 return {...next,oldLength:L,targetLength,fixedNodeId:fixed,movingNodeId:moving};
}

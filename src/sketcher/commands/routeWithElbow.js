import {routeHistoryTransaction} from './routeTransaction.js';
import {previewCatalogueElbow,commitCatalogueElbow} from './fitCatalogueElbow.js';
import {connectionIndex} from './connectionIndex.js';
import {appendHistory} from './historyRetention.js';
// Opt-in only: a new turn plus its explicit reviewed exact fitting are one
// graph commit. Invalid cuts refuse the whole new leg, not a half-fitted route.
export function routeWithElbow(state,pos,targetId){
 const next=routeHistoryTransaction(state,pos,targetId);
 if(!next||!state.routeElbowChoice||!state.draftingState.isDrawing)return next;
 const corner=state.draftingState.startNodeId,incident=connectionIndex(state.segments).byNode.get(corner)??[];
 if(!incident.length)return next; // first leg
 if(incident.length!==1)return null; // explicit junction planner owns branches
 const prev=incident[0],base=state.nodes[corner].pos,far=state.nodes[prev.startNode===corner?prev.endNode:prev.startNode].pos;
 const end=next.nodes[next.draftingState.startNodeId].pos,a=far.map((x,i)=>x-base[i]),b=end.map((x,i)=>x-base[i]),la=Math.hypot(...a),lb=Math.hypot(...b);
 if(!(la>0&&lb>0))return null;
 const cos=a.reduce((s,x,i)=>s+x*b[i],0)/la/lb;
 if(cos<-1+1e-8)return next; // continued straight
 const candidate={...state,...next},plan=previewCatalogueElbow(candidate,corner,state.routeElbowChoice);if(!plan)return null;
 const fitted=commitCatalogueElbow(candidate,plan);if(!fitted)return null;
 // One atomic operation (turn + trims + bend). Retain complete pre-state
 // for exact node order/history; no snapshot on ordinary straight routing.
 const inverse={nodes:state.nodes,segments:state.segments,sourceModel:state.sourceModel??null,sourceDiagnosticState:{lastImportDiagnostics:state.lastImportDiagnostics??[],importWarnings:state.importWarnings??[],topologyDiagnostics:state.topologyDiagnostics??null}};
 return {...next,...fitted,draftingState:next.draftingState,history:{past:appendHistory(state.history.past,inverse,state.historyLimit),future:[]}};
}

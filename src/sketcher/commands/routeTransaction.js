import {appendHistory} from './historyRetention.js';
import {recordNodeChanges} from './nodeChanges.js';
// Pure immutable pipe routing transaction; no solver or graphical state.
function nextId(ids,prefix){let n=0;for(const id of ids){const m=new RegExp('^'+prefix+'(\\d+)$').exec(id);if(m)n=Math.max(n,Number(m[1]));}return prefix+String(n+1).padStart(3,'0');}
export function routePipe(state,pos,targetId){
  if(!Array.isArray(pos)||pos.length!==3||!pos.every(Number.isFinite))return null;
  const {nodes,segments,draftingState:d}=state;
  const existing=targetId&&nodes[targetId]?targetId:null;
  if(targetId&&!existing)return null;
  if(existing)pos=nodes[existing].pos;
  const id=existing||nextId(Object.keys(nodes),'N'),nextNodes=existing?nodes:recordNodeChanges(nodes,{...nodes,[id]:{pos:[...pos],type:'free'}},[id]);
  if(d.isDrawing){
    const start=nodes[d.startNodeId];if(!start||start.pos.every((v,i)=>v===pos[i]))return null;
    if(existing&&(nodes[id].meta?.internalPort||nodes[id].meta?.catalogueTeeGroup||segments.some(s=>s.startNode===d.startNodeId&&s.endNode===id||s.endNode===d.startNodeId&&s.startNode===id)))return null;
    const sid=nextId(segments.map(s=>s.id),'S');
    const spec=state.draftingSpec&&typeof state.draftingSpec==='object'?state.draftingSpec:null;
    // A retained or externally restored mismatched spec must not silently override manual DN.
    if(spec && state.routeBore!==spec.dn)return null;
    const mat=spec?.material||state.defaultMaterial;
    const dn=Number.isFinite(spec?.dn)&&spec.dn>0?spec.dn:(Number.isFinite(state.routeBore)&&state.routeBore>0?state.routeBore:null);
    const props={type:'PIPE',material:mat,...(dn!=null?{bore:dn}:{})};
    const specProps=spec?{properties:{...props,nps:spec.nps,dn_mm:spec.dn,schedule:spec.schedule,od_mm:spec.od_mm,wall_mm:spec.wall_mm,material:mat,pipe:{dn_mm:spec.dn,nps:spec.nps,schedule:spec.schedule,od_mm:spec.od_mm,wall_mm:spec.wall_mm,material:mat},sectionSource:'DRAFTING_SPEC'}}:{};
    return {nodes:nextNodes,segments:[...segments,{id:sid,startNode:d.startNodeId,endNode:id,...props,...specProps}],draftingState:{...d,lastSegmentId:sid,startNodeId:id,currentPos:{x:pos[0],y:pos[1],z:pos[2]}}};
  }
  return {nodes:nextNodes,segments,draftingState:{...d,isDrawing:true,startNodeId:id,currentPos:{x:pos[0],y:pos[1],z:pos[2]}}};
}
export function typedTarget(text,mode,start,axis){
  const values=text.trim().split(/[\s,;]+/);
  if(mode==='xyz')return values.length===3&&values.every(v=>v!==''&&Number.isFinite(Number(v)))?values.map(Number):null;
  const length=Number(text);if(!start||!text.trim()||!Number.isFinite(length)||length===0)return null;
  const i='XYZ'.indexOf(axis);if(i<0)return null;
  const pos=[...start];pos[i]+=length;return pos;
}

// One new node and one new span at most: retain only sparse inverses.
export function routeHistoryTransaction(state,pos,targetId){
 const next=routePipe(state,pos,targetId);if(!next)return null;
 const nodeId=next.draftingState.startNodeId,addedNode=next.nodes!==state.nodes,addedSpan=next.segments!==state.segments;
 if(!addedNode&&!addedSpan)return next;
 const inverse={nodePatch:addedNode?{[nodeId]:null}:{}};
 if(addedSpan)inverse.spanPatch={index:state.segments.length,removeIds:[next.segments.at(-1).id],insertSegments:[]};
 return {...next,history:{past:appendHistory(state.history.past,inverse,state.historyLimit),future:[]}};
}

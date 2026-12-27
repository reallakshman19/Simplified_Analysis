// Only prioritize a physical incident node that was actually hit by the same
// ray and lies within the local pipe/node display depth. Never synthesize a
// screen-near node, cross a disconnected run, or pick a far hidden endpoint.
export function incidentEndpointHit({endpoints,pipeDistance,pipeRadius,hits}){
 if(!Number.isFinite(pipeDistance)||!(pipeRadius>0)||!Array.isArray(hits))return null;
 const ids=new Set(endpoints),eligible=new Map();
 for(const hit of hits){
  const data=hit.object?.userData,id=data?.sketchNodeIds?.[hit.instanceId];
  if(!ids.has(id)||!Number.isFinite(hit.distance)||!(data.sketchNodePickRadius>0))continue;
  if(Math.abs(hit.distance-pipeDistance)>Math.max(pipeRadius,data.sketchNodePickRadius))continue;
  if(!eligible.has(id)||hit.distance<eligible.get(id))eligible.set(id,hit.distance);
 }
 // A short member with two simultaneous eligible ports is ambiguous.
 return eligible.size===1?[...eligible.keys()][0]:null;
}

// The invisible drafting plane is a final event recipient. Its select-mode
// handler must settle the actual current ray, not a previous render's hover
// snapshot: a plane click can otherwise clear the node selected on pointerdown.
export function canvasSelectionFromHits(hits,plane){
 const ordered=(hits??[]).filter(h=>Number.isFinite(h.distance)&&h.object!==plane).sort((a,b)=>a.distance-b.distance);
 const first=ordered[0];if(!first)return null;
 const data=first.object?.userData??{},node=data.sketchNodeIds?.[first.instanceId],pipe=data.sketchPipeEntries?.[first.instanceId];
 if(node)return {kind:'node',id:node};
 if(pipe){
  const endpoint=incidentEndpointHit({endpoints:[pipe.startNode,pipe.endNode],pipeDistance:first.distance,pipeRadius:pipe.radius,hits:ordered});
  if(endpoint)return {kind:'node',id:endpoint};
  return {kind:'segment',id:pipe.id,point:first.point?.toArray?.()};
 }
 // Other component objects own their own interaction; don't select through them.
 return null;
}
export function traceCanvasPick(phase,e,state){
 if(typeof window==='undefined'||!window.__SIMPLIFIED_ANALYSIS_E2E__)return;
 const trace=window.__SKETCHER_PICK_TRACE__??(window.__SKETCHER_PICK_TRACE__=[]);
 trace.push({phase,node:state.selectedNodeId,segment:state.selectedSegmentId,snap:state.snapNodeId,
  hit:(e.intersections??[]).slice(0,6).map(h=>({node:h.object?.userData?.sketchNodeIds?.[h.instanceId]??null,pipe:h.object?.userData?.sketchPipeEntries?.[h.instanceId]?.id??null,distance:h.distance,shape:h.object?.geometry?.type}))});
 if(trace.length>32)trace.splice(0,trace.length-32);
}

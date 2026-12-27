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

import {incidentSegments} from './connectionIndex.js';
import {elbowRenderPose} from '../adapters/sourcePhysicalEvidence.js';
function rotate(v,k,t,pivot){
  const a=(k+1)%3,b=(k+2)%3,c=Math.cos(t),s=Math.sin(t),out=[...v];
  const u=v[a]-pivot[a],w=v[b]-pivot[b];out[a]=pivot[a]+c*u-s*w;out[b]=pivot[b]+s*u+c*w;
  return out;
}
export function rotatePhysicalFrames(state,result,command){
  if(command.kind!=='rotate')return result;
  const ids=new Set(Object.keys(result.patch.nodePatch)),changed=new Map(),old={};
  const k='XYZ'.indexOf(command.axis),t=command.angle*Math.PI/180;
  for(const s of incidentSegments(state.segments,ids)){
    if(!ids.has(s.startNode)||!ids.has(s.endNode))continue;
    const pose=elbowRenderPose(s,state.nodes),valve=s.properties?.valveDisplayEnvelope;
    if(!pose&&!valve?.stemDirection)continue;
    const properties={...s.properties};
    if(pose)properties.editedElbowArc={...pose,arrival:[...result.nodes[s.startNode].pos],departure:[...result.nodes[s.endNode].pos],
      center:rotate(pose.center,k,t,command.pivot),start:rotate(pose.start,k,t,[0,0,0]),end:rotate(pose.end,k,t,[0,0,0])};
    if(valve?.stemDirection)properties.valveDisplayEnvelope={...valve,stemDirection:rotate(valve.stemDirection,k,t,[0,0,0])};
    old[s.id]=s;changed.set(s.id,{...s,properties});
  }
  return changed.size?{...result,segments:state.segments.map(s=>changed.get(s.id)||s),patch:{...result.patch,segmentReplacements:old}}:result;
}

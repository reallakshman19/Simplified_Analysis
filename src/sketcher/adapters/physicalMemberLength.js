import {elbowRenderPose} from './sourcePhysicalEvidence.js';
// Use arc length only when the source pose still agrees with both live ports.
// Structural chord and physical material length remain separate.
export function physicalMemberLength(segment,nodes){
 const a=nodes[segment.startNode]?.pos,b=nodes[segment.endNode]?.pos;if(!a||!b)return null;
 const chord=Math.hypot(...b.map((x,i)=>x-a[i]));
 const arc=elbowRenderPose(segment,nodes),sweep=arc?.sweep??Math.PI/2;
 if(arc&&Number.isFinite(arc.radius)&&arc.radius>0&&Number.isFinite(sweep)&&sweep>0&&sweep<Math.PI){
  const length=arc.radius*sweep;
  if(length>=chord-1e-7)return {chordMm:chord,materialLengthMm:length,basis:'LIVE_SOURCE_BEND_ARC'};
 }
 return {chordMm:chord,materialLengthMm:chord,basis:'LIVE_PORT_CHORD'};
}

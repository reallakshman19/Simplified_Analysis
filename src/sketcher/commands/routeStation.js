import {connectionIndex,rigidSpan} from './connectionIndex.js';
import {elbowRenderPose} from '../adapters/sourcePhysicalEvidence.js';
import {splitStraightPipe,splitDistanceAtPoint} from './splitStraightPipe.js';
const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
const sub=(a,b)=>a.map((v,i)=>v-b[i]);
const norm=v=>Math.hypot(...v);
const UNIT_MM={mm:1,m:1000,in:25.4};
function unit(v){const d=norm(v);return d>1e-6?v.map(x=>x/d):null;}
export function routeDirection(state,nodeId){
 const n=state.nodes[nodeId],d=state.draftingState??{};
 if(!n)return null;
 // Remember explicit last leg through its end ID; otherwise require unique
 // exposed incident pipe/arc. Do not guess from array order at a branch.
 const incident=connectionIndex(state.segments).byNode.get(nodeId)??[];
 const last=d.lastSegmentId?incident.find(s=>s.id===d.lastSegmentId):null;
 const s=last??(incident.length===1?incident[0]:null);if(!s)return null;
 const hasArc=s.properties?.editedElbowArc??s.properties?.sourceElbowArc;
 if(hasArc){
   const arc=elbowRenderPose(s,state.nodes);if(!arc)return null;
   if(!arc.start||!arc.end)return null;
   const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
   const normal=unit(cross(arc.start,arc.end));if(!normal)return null;
   const radial=s.endNode===nodeId?arc.end:arc.start,tangent=unit(cross(normal,radial));
   return tangent?.map(v=>s.endNode===nodeId?v:-v)??null;
 }
 if(rigidSpan(s))return null;
 const far=state.nodes[s.startNode===nodeId?s.endNode:s.startNode]?.pos;
 return far?unit(sub(n.pos,far)):null;
}
// Source-compatible signed dominant-axis choice, explicitly separate from the
// existing exact tangent option. A tie or unverified branch stays unresolved.
export function signedCardinalDirection(direction){
 if(!Array.isArray(direction)||direction.length!==3||!direction.every(Number.isFinite))return null;
 const mag=direction.map(Math.abs),largest=Math.max(...mag);if(largest<1e-6||mag.filter(v=>Math.abs(v-largest)<1e-10).length!==1)return null;
 const i=mag.indexOf(largest);return ['X','Y','Z'].map((_,j)=>j===i?Math.sign(direction[i]):0);
}
export function exactRouteTarget({text,inputMode,axis,units='mm',start,direction}){
 const factor=UNIT_MM[units];if(!factor||typeof text!=='string'||!text.trim())return null;
 if(inputMode==='xyz'){const parts=text.trim().split(/[\s,;]+/);return parts.length===3&&parts.every(p=>p!==''&&Number.isFinite(Number(p)*factor))?parts.map(p=>Number(p)*factor):null;}
 const raw=Number(text);if(!start||!Number.isFinite(raw*factor)||raw===0)return null;
 if(axis==='AUTO'||axis==='AUTO_CARDINAL'){const d=axis==='AUTO_CARDINAL'?signedCardinalDirection(direction):direction;if(!d)return null;const p=start.map((v,i)=>v+d[i]*raw*factor);return p.every(Number.isFinite)?p:null;}
 const m=/^([+-]?)([XYZ])$/.exec(axis);if(!m)return null;const i='XYZ'.indexOf(m[2]),pos=[...start];pos[i]+=raw*factor*(m[1]==='-'?-1:1);return pos.every(Number.isFinite)?pos:null;
}
export function stationWitness(state,id,{distanceMm,datum='start',hit}={}){
 const s=connectionIndex(state.segments).byId.get(id);if(!s||rigidSpan(s)||!['start','end'].includes(datum))return null;
 const a=state.nodes[s.startNode]?.pos,b=state.nodes[s.endNode]?.pos;if(!a||!b)return null;
 const length=norm(sub(b,a));if(!(length>1e-6))return null;
 const d=hit?splitDistanceAtPoint(state,id,hit):datum==='end'?length-distanceMm:distanceMm;
 if(!Number.isFinite(d)||d<=1e-6||d>=length-1e-6)return null;
 return {id,position:a.map((v,i)=>v+(b[i]-v)*d/length),distanceMm:d,fromEndMm:length-d,lengthMm:length,nodes:state.nodes,segments:state.segments,revision:state.modelRevision,epoch:state.interactionEpoch};
}
export function commitStation(state,preview){
 if(!preview||state.nodes!==preview.nodes||state.segments!==preview.segments||state.modelRevision!==preview.revision||state.interactionEpoch!==preview.epoch||state.interactionMode==='view')return null;
 return splitStraightPipe(state,preview.id,preview.distanceMm);
}

export function contextDock(point,width,height,boxWidth,boxHeight){
 if(!point||point.z<-1||point.z>1||point.x<0||point.y<0||point.x>width||point.y>height)return {x:8,y:Math.max(8,Math.min(125,height-boxHeight-8))};
 const x=point.x+16+boxWidth<=width-8?point.x+16:point.x-boxWidth-16;
 const y=point.y+16+boxHeight<=height-8?point.y+16:point.y-boxHeight-16;
 return {x:Math.max(8,Math.min(width-boxWidth-8,x)),y:Math.max(8,Math.min(height-boxHeight-8,y))};
}
// Source-style compact panel placement: deterministic candidate sites are
// ranked by actual selected/preview point coverage, so the editing panel
// avoids the physical preview where possible. Fallback is explicit.
export function compactContextDock(point,width,height,boxWidth,boxHeight,preview=[]){
 const top=6,bottom=Math.max(top,height-boxHeight-6),right=Math.max(6,width-boxWidth-6);
 const candidates=[[right,bottom],[6,bottom],[right,top],[6,top]],anchor=point&&point.z>=-1&&point.z<=1&&point.x>=0&&point.x<=width&&point.y>=0&&point.y<=height?point:null;
 if(anchor){const middle=Math.min(bottom,Math.max(top,anchor.y-boxHeight/2)),center=Math.max(6,Math.min(right,anchor.x-boxWidth/2));candidates.unshift([anchor.x+22,middle],[anchor.x-22-boxWidth,middle],[center,anchor.y-boxHeight-22],[center,anchor.y+22]);}
 const points=[...(anchor?[anchor]:[]),...preview.filter(p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&p.z>=-1&&p.z<=1)];
 const score=([x,y])=>points.filter(p=>p.x>x-14&&p.x<x+boxWidth+14&&p.y>y-14&&p.y<y+boxHeight+14).length;
 const [x,y]=candidates.filter(([x,y])=>x>=6&&x<=right&&y>=top&&y<=bottom).sort((a,b)=>score(a)-score(b))[0]??[6,6];
 return {x,y,covered:score([x,y])};
}

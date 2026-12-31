import { isRigidIsoSegment } from './isoGeometryActions.js';
import { extricateRouteToPoint } from './isoDraftingCoords.js';
import { insertInlineComponent, isoComponentSection } from './isoRouteEdits.js';

const otherEnd = (seg,id) => seg.startNodeId===id ? seg.endNodeId : seg.startNodeId;
const endpoints = seg => [seg.startNodeId,seg.endNodeId];
const coords = node => [node.x,node.y,node.z];
const delta = (to,from) => coords(to).map((v,i)=>v-coords(from)[i]);
const facingOf = value => String(value ?? '').toUpperCase().trim();
const classOf = value => String(value ?? '').toUpperCase().replace(/^(?:CL(?:ASS)?\s*|#\s*)/,'').trim();
const blocked = error => ({ok:false,error});

export function isoValveFace(doc,nodeId) {
  const adjacent = doc.segments.filter(seg=>endpoints(seg).includes(nodeId));
  const valve = adjacent.find(seg=>seg.type==='VALVE');
  if (!valve) return null;
  const connected = adjacent.filter(seg=>seg!==valve);
  const face = doc.nodes.find(n=>n.id===nodeId), back = doc.nodes.find(n=>n.id===otherEnd(valve,nodeId));
  const facing = facingOf(valve.meta?.facing ?? valve.meta?.component?.facing);
  const rating = classOf(valve.meta?.classRating ?? valve.meta?.rating ?? valve.meta?.component?.classRating);
  return { valve,face,back,connected,facing:['RF','RTJ','FF'].includes(facing)?facing:'',rating };
}

export function isoValveFlangeBlocker(port) {
  if (!port?.face || !port.back) return 'Select a valve face with valid endpoints.';
  const { face,connected } = port;
  if (connected.some(seg=>seg.type==='FLANGE')) return `${face.id} already has a flange. Select the other valve face.`;
  if (connected.length>1 || connected.some(seg=>isRigidIsoSegment(seg)||seg.meta?.arc)) return `${face.id} needs an open valve face or one straight connected pipe for a flange.`;
  return null;
}

export function isoValveFlangeCatalogError(port,row) {
  if (port.rating && classOf(row.classRating)!==port.rating) return `Choose a Class ${port.rating} flange for ${port.valve.id}.`;
  if (port.facing && facingOf(row.facing)!==port.facing) return `Choose a flange with ${port.facing} facing for ${port.valve.id}.`;
  return null;
}

export function planIsoValveFlange(doc,nodeId,lengthMm,row) {
  const port = isoValveFace(doc,nodeId);
  const error = isoValveFlangeBlocker(port) ?? (row ? isoValveFlangeCatalogError(port,row) : null);
  if (error) return blocked(error);
  const { valve,face,back,connected } = port;
  if (!(lengthMm>1e-3) || !Number.isFinite(lengthMm)) return blocked('Enter a positive flange length.');
  const axis = delta(face,back), span = Math.hypot(...axis);
  if (!(span>1e-3)) return blocked('The valve face needs a direction from its opposite port.');
  const direction = axis.map(v=>v/span);
  const pipe = connected[0];
  if (pipe) {
    const end = doc.nodes.find(n=>n.id===otherEnd(pipe,face.id));
    if (!end) return blocked('The connected pipe endpoint is missing.');
    const ray = delta(end,face), length = Math.hypot(...ray), along = ray.reduce((sum,v,i)=>sum+v*direction[i],0);
    if (along<=0 || Math.hypot(...ray.map((v,i)=>v-along*direction[i]))>0.001*length+0.001) {
      return blocked(`Pipe ${pipe.id} must be in line with valve ${valve.id}. Select an open face or align the pipe first.`);
    }
    if (pipe.diameter>0 && valve.diameter>0 && Math.abs(pipe.diameter-valve.diameter)>Math.max(1,valve.diameter*0.01)) {
      return blocked(`Pipe ${pipe.id} and valve ${valve.id} have different pipe ODs.`);
    }
    if (lengthMm>length+0.0005) return blocked(`Flange length exceeds the ${Number(length.toFixed(3))} mm available on ${pipe.id}.`);
    const snap = pipe.startNodeId===face.id ? 'start' : 'end';
    const result = insertInlineComponent(doc,pipe.id,{type:'FLANGE',lengthMm,snap});
    const far = otherEnd(result.doc.segments.find(s=>s.id===result.componentSegmentId),face.id);
    return {...result,doc:{...result.doc,activeNodeId:far},valveId:valve.id,pipeId:pipe.id};
  }
  const end = coords(face).map((v,i)=>v+direction[i]*lengthMm);
  const next = extricateRouteToPoint(doc,end,{fromNodeId:face.id,type:'FLANGE'});
  const componentSegmentId = next.selectedSegmentId;
  const segments = next.segments.map(s=>s.id===componentSegmentId ? isoComponentSection(s,'FLANGE') : s);
  return {doc:{...next,segments},componentSegmentId,valveId:valve.id};
}

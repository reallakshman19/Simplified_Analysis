import { isRigidIsoSegment } from './isoGeometryActions.js';
import { pushIsoHistory } from './isoRouteModel.js';
import { isoSupportPresentation } from './isoSupportPresentation.js';

const xyz = n => [n.x,n.y,n.z];
const delta = (a,b) => a.map((x,i)=>x-b[i]);
const dot = (a,b) => a.reduce((sum,x,i)=>sum+x*b[i],0);
const cross = (a,b) => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const blocked = error => ({ ok:false,error });

export function planIsoElbowRadius(doc, id, radius) {
  const seg = doc.segments.find(s=>s.id===id), arc = seg?.meta?.arc;
  if (seg?.type!=='ELBOW' || !arc?.centerMm || !arc.normal || !(Math.abs(arc.sweepRad)>0 && Math.abs(arc.sweepRad)<Math.PI)) return blocked('This elbow requires measured tangent geometry before its radius can be edited.');
  if (!Number.isFinite(radius) || radius<=0) return blocked('Enter a positive bend radius.');
  const nodes = new Map(doc.nodes.map(n=>[n.id,n]));
  const a = nodes.get(seg.startNodeId), b = nodes.get(seg.endNodeId);
  if (!a || !b) return blocked('Both elbow ports are required.');
  const fromCenter = delta(xyz(a),arc.centerMm), old = Math.hypot(...fromCenter);
  const n = Math.hypot(...arc.normal);
  if (!(old>0 && n>0)) return blocked('The installed elbow has no valid arc basis.');
  if (Math.abs(radius-old)<.0005) return { ok:true,unchanged:true,doc,old,radius };
  const oldTakeout = old*Math.tan(Math.abs(arc.sweepRad)/2);
  const inDir = cross(arc.normal,fromCenter).map(v=>v*Math.sign(arc.sweepRad)/(old*n));
  const corner = xyz(a).map((v,i)=>v+inDir[i]*oldTakeout);
  const scale = p => p.map((v,i)=>corner[i]+(v-corner[i])*radius/old);
  const changes = new Map();
  for (const port of [a,b]) {
    if (port.id==='N1' || port.meta?.fixed || isoSupportPresentation(port).kind!=='FREE' || port.meta?.contacts?.length) return blocked(`${port.id} is supported or fixed.`);
    const pipes = doc.segments.filter(s=>s!==seg && (s.startNodeId===port.id || s.endNodeId===port.id));
    if (pipes.length!==1 || isRigidIsoSegment(pipes[0]) || pipes[0].meta?.arc) return blocked('Radius changes require a straight pipe on each elbow port.');
    const end = nodes.get(pipes[0].startNodeId===port.id ? pipes[0].endNodeId : pipes[0].startNodeId);
    if (!end) return blocked('The adjacent pipe has no endpoint.');
    const before = delta(xyz(end),xyz(port)), next = scale(xyz(port)), after = delta(xyz(end),next);
    const l1 = Math.hypot(...before), l2 = Math.hypot(...after);
    if (!(l1>1 && l2>1 && dot(before,after)/(l1*l2) > .99999)) return blocked('The new radius would consume a pipe leg or move a port off its tangent.');
    changes.set(port.id,{ ...port,x:next[0],y:next[1],z:next[2] });
  }
  const meta = { ...seg.meta, arc:{ ...arc,centerMm:scale(arc.centerMm) },bendRadiusMm:radius,c2eMm:oldTakeout*radius/old,installedRadiusSource:'manual' };
  return { ok:true, old,radius,shiftedNodes:2, doc:{ ...pushIsoHistory(doc),nodes:doc.nodes.map(node=>changes.get(node.id)??node),
    segments:doc.segments.map(s=>s===seg?{...s,meta}:s),selectedNodeId:null,selectedSegmentId:id } };
}

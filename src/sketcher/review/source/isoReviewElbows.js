import { isoArcPoint } from './isoArcGeometry.js';
import { isoReviewPoint, isoReviewVector } from './isoReviewNodeLimits.js';

const planes = { XY:[0,0,1], XZ:[0,1,0], YZ:[1,0,0] };
const pushPoint = (seg,start,t) => isoArcPoint(seg,start,t) ?? isoReviewPoint(t===0?start:null);

export function isoReviewElbows(doc, result, plane = 'elbow') {
  const vectors = result?.reviewDisplacements ?? {};
  const nodes = new Map(doc.nodes.map(node=>[node.id,node]));
  const rows = [];
  let missing = 0;
  for (const seg of doc.segments.filter(piece=>piece.type==='ELBOW' || piece.meta?.arc)) {
    const normal = planes[plane] ?? seg.meta?.arc?.normal;
    const norm = isoReviewVector(normal) ? Math.hypot(...normal) : 0;
    if (!norm) { missing++; continue; }
    const unit = normal.map(n=>n/norm);
    const start=nodes.get(seg.startNodeId), end=nodes.get(seg.endNodeId);
    const length=seg.meta?.arc && start
      ? Math.hypot(...isoReviewPoint(start).map((x,i)=>x-seg.meta.arc.centerMm?.[i]))*Math.abs(seg.meta.arc.sweepRad) : null;
    const stations = result?.reviewStations?.[seg.id] ?? [
      { id:seg.startNodeId,t:0,mm:0,point:isoReviewPoint(start) },
      { id:seg.endNodeId,t:1,mm:Number.isFinite(length)?length:null,point:isoReviewPoint(end) },
    ];
    const values = stations.flatMap(({ id, t, mm, point })=>{
      const u = vectors[id];
      const base = pushPoint(seg,start,t);
      const at = isoReviewVector(base) ? base : point;
      if (!isoReviewVector(u) || !isoReviewVector(at)) return [];
      const normalMm = u.reduce((sum,v,i)=>sum+v*unit[i],0);
      return [{ id,t,mm,point:at,vector:u,normalMm,planarMm:Math.hypot(...u.map((x,i)=>x-normalMm*unit[i])) }];
    });
    if (!values.length) { missing++; continue; }
    const peak = values.reduce((a,b)=>b.planarMm>a.planarMm?b:a);
    const normalPeak = values.reduce((a,b)=>Math.abs(b.normalMm)>Math.abs(a.normalMm)?b:a);
    rows.push({ id:seg.id,name:seg.id,segmentId:seg.id,...Object.fromEntries(
      ['t','mm','point','vector','normalMm','planarMm'].map(key=>[key,peak[key]])),
      normalPeak, values, basis:values.some(p=>p.t>0&&p.t<1)?'Solved stations':'Ends only',
      missingStations:stations.length-values.length });
  }
  return { rows:rows.sort((a,b)=>b.planarMm-a.planarMm||a.id.localeCompare(b.id)),missing };
}

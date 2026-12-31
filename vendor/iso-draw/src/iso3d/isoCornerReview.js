import { isoLineNo, isoPieceRating } from './isoDesignations.js';

const round = value => Math.round(value * 1e6) / 1e6;
const xyz = node => [node.x,node.y,node.z];

export function isoCornerRevision(node,segments,nodes) {
  const legs=[];
  for (const segment of segments) {
    const other=nodes.get(segment.startNodeId===node.id?segment.endNodeId:segment.startNodeId);
    if (!other) return null;
    const m=segment.meta??{};
    const identity=m.sourceComponentId && m.sourceSegmentId
      ? ['source',m.sourceComponentId,m.sourceSegmentId] : ['piece',segment.id];
    const leg=xyz(other).map((value,i)=>round(value-xyz(node)[i]));
    if (!leg.every(Number.isFinite)) return null;
    legs.push(JSON.stringify([identity,leg,isoLineNo(segment),isoPieceRating(segment),segment.type,
      m.pipe?.od_mm??m.od_mm??segment.diameter??null,m.pipe?.wall_mm??m.wall_mm??segment.thickness??null,
      segment.material??null,m.schedule??null]));
  }
  return legs.length===2 ? JSON.stringify(legs.sort()) : null;
}

export function readIsoCornerDecision(value) {
  if (value?.kind!=='keep' || typeof value.revision!=='string' || !value.revision || value.revision.length>4096 ||
      typeof value.note!=='string' || value.note.length>240 || /[\u0000-\u001f]/.test(value.note)) return null;
  return {kind:'keep',revision:value.revision,note:value.note};
}

export function isoCornerStatus(node,segments,nodes) {
  const decision=readIsoCornerDecision(node.meta?.isoCornerDecision);
  if (!decision) return 'review';
  return decision.revision===isoCornerRevision(node,segments,nodes)?'kept':'changed';
}

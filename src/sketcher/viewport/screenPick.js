import { scopedGraph } from '../modelBranchIndex.js';
import {queryScreenPickCandidates} from './screenPickCandidates.js';

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

/**
 * Project a 3D world point [x, y, z] into canvas-relative CSS pixels { x, y, z, w }.
 * Uses column-major projectionMatrix * matrixWorldInverse to stay pure and DOM-free.
 */
export function projectWorldPoint(point, camera, size, out = {}) {
  if (!Array.isArray(point) || point.length !== 3 || !camera || !(size?.width > 0) || !(size?.height > 0)) return null;
  const p = camera.projectionMatrix.elements;
  const v = camera.matrixWorldInverse.elements;
  const vx = v[0] * point[0] + v[4] * point[1] + v[8] * point[2] + v[12];
  const vy = v[1] * point[0] + v[5] * point[1] + v[9] * point[2] + v[13];
  const vz = v[2] * point[0] + v[6] * point[1] + v[10] * point[2] + v[14];
  const vw = v[3] * point[0] + v[7] * point[1] + v[11] * point[2] + v[15];

  const cx = p[0] * vx + p[4] * vy + p[8] * vz + p[12] * vw;
  const cy = p[1] * vx + p[5] * vy + p[9] * vz + p[13] * vw;
  const cz = p[2] * vx + p[6] * vy + p[10] * vz + p[14] * vw;
  const cw = p[3] * vx + p[7] * vy + p[11] * vz + p[15] * vw;

  if (!Number.isFinite(cw) || cw <= 1e-6) return null;
  const ndcX = cx / cw;
  const ndcY = cy / cw;
  const ndcZ = cz / cw;
  if (ndcZ < -1.001 || ndcZ > 1.001) return null;
  out.x = (ndcX + 1) * 0.5 * size.width;
  out.y = (1 - ndcY) * 0.5 * size.height;
  out.z = ndcZ;
  out.w = cw;
  return out;
}

export function screenDistanceToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy;
  if (l2 <= 1e-9) return { dist: Math.hypot(px - ax, py - ay), t: 0, lengthPx: 0 };
  const t = clamp01(((px - ax) * dx + (py - ay) * dy) / l2);
  const cx = ax + t * dx;
  const cy = ay + t * dy;
  return { dist: Math.hypot(px - cx, py - cy), t, lengthPx: Math.sqrt(l2) };
}

/** Incidental pipe-ray hits must use the same projected node aperture.
 * Only this member's endpoints can override a body hit; no stale hover or
 * unrelated run can steal it. Preserve short-component body selection.
 */
export function projectedIncidentEndpoint({ endpoints, nodes, camera, size, pointerPx }) {
  camera.updateMatrixWorld();
  const points=endpoints.map(id=>({id,screen:projectWorldPoint(nodes[id]?.pos,camera,size)}));
  if(points.some(p=>!p.screen))return null;
  const [a,b]=points;
  const body=screenDistanceToSegment(pointerPx.x,pointerPx.y,a.screen.x,a.screen.y,b.screen.x,b.screen.y);
  const candidates=points.map(p=>({...p,dist:Math.hypot(p.screen.x-pointerPx.x,p.screen.y-pointerPx.y)}))
    .filter(p=>p.dist<=NODE_PICK_PX).sort((p,q)=>p.dist-q.dist||p.screen.z-q.screen.z);
  const best=candidates[0];
  if(!best)return null;
  if(body.lengthPx<18&&best.dist>SHORT_SEG_DIRECT_NODE_PX&&body.dist<best.dist)return null;
  return best.id;
}

function visibleGraphData({ nodes, segments, sourceModel, branchId }) {
  if (!branchId) return { nodes: nodes || {}, segments: segments || [] };
  return scopedGraph(nodes || {}, segments || [], sourceModel, branchId);
}

function exactHitFromIntersections(intersections, planeObject) {
  if (!Array.isArray(intersections) || !intersections.length) return null;
  const ordered = intersections
    .filter((h) => Number.isFinite(h.distance) && h.object !== planeObject)
    .sort((a, b) => a.distance - b.distance);
  for (const h of ordered) {
    const data = h.object?.userData ?? {};
    const nodeId = data.sketchNodeIds?.[h.instanceId];
    if (nodeId) return { kind: 'node', id: nodeId, distance: h.distance, point: h.point?.toArray?.() ?? null };
    const pipe = data.sketchPipeEntries?.[h.instanceId];
    if (pipe) return { kind: 'segment', id: pipe.id, startNode: pipe.startNode, endNode: pipe.endNode, radius: pipe.radius, distance: h.distance, point: h.point?.toArray?.() ?? null };
    if (data.segmentId || data.componentSegmentId) {
      return { kind: 'segment', id: data.segmentId ?? data.componentSegmentId, distance: h.distance, point: h.point?.toArray?.() ?? null, rigidComponent: true };
    }
  }
  return null;
}

const NODE_PICK_PX = 11;
const SHORT_SEG_DIRECT_NODE_PX = 4.5;
const SEG_PICK_PX = 9;
const LARGE_GRAPH_SEGMENT_CUTOFF = 4000;

/**
 * Resolve clickable or hovered node/segment using camera-aware screen pixel
 * tolerances while preserving isolated branch boundaries and short-member
 * midpoint selection.
 */
export function resolveScreenPick({
  pointerPx,
  camera,
  size,
  nodes,
  segments,
  sourceModel = null,
  branchId = null,
  exactIntersections = [],
  planeObject = null,
  hoverPass = false,
  nodeThresholdPx = NODE_PICK_PX,
  segmentThresholdPx = SEG_PICK_PX,
}) {
  if (!pointerPx || !camera || !(size?.width > 0) || !(size?.height > 0)) return null;
  const px = pointerPx.x;
  const py = pointerPx.y;
  if (!Number.isFinite(px) || !Number.isFinite(py)) return null;

  camera.updateMatrixWorld();
  const visible = visibleGraphData({ nodes, segments, sourceModel, branchId });
  const visibleNodes = visible.nodes;
  const visibleSegments = visible.segments;
  const exact = exactHitFromIntersections(exactIntersections, planeObject);

  // Use cached screen buckets on industrial models. Hover bridge supplies no
  // raycast intersections, so exact-hit-only mode formerly returned null at 4001.
  const candidates=visibleSegments.length>LARGE_GRAPH_SEGMENT_CUTOFF
    ? queryScreenPickCandidates({camera,size,nodes:visibleNodes,segments:visibleSegments,project:projectWorldPoint,px,py,aperture:Math.max(nodeThresholdPx,segmentThresholdPx+2)})
    : null;
  const projected=(id)=>candidates?candidates.projected.get(id):projectWorldPoint(visibleNodes[id]?.pos,camera,size);

  // 1. Check screen-space proximity to visible nodes (fixes sub-3px misses and pipe occlusion of free nodes).
  let bestNode = null;
  for (const id of candidates?.nodeIds??Object.keys(visibleNodes)) {
    const scr = projected(id);
    if (!scr) continue;
    const dist = Math.hypot(px - scr.x, py - scr.y);
    if (dist <= nodeThresholdPx) {
      if (!bestNode || dist < bestNode.pxDist - 0.5 || (Math.abs(dist - bestNode.pxDist) <= 0.5 && scr.z < bestNode.z)) {
        bestNode = { kind: 'node', id, pxDist: dist, z: scr.z, screen: scr };
      }
    }
  }

  // 2. Check screen-space proximity to visible segments (handles edge-on / 1-2px pipes cleanly).
  let bestSeg = null;
  for (const seg of candidates?.segments??visibleSegments) {
    const a = visibleNodes[seg.startNode]?.pos;
    const b = visibleNodes[seg.endNode]?.pos;
    if (!a || !b) continue;
    const pa = projected(seg.startNode);
    const pb = projected(seg.endNode);
    if (!pa || !pb) continue;
    const { dist, t, lengthPx } = screenDistanceToSegment(px, py, pa.x, pa.y, pb.x, pb.y);
    const effRadius = Math.max(segmentThresholdPx, exact?.id === seg.id ? segmentThresholdPx + 2 : 0);
    if (dist <= effRadius) {
      const z = pa.z + t * (pb.z - pa.z);
      if (!bestSeg || dist < bestSeg.pxDist - 0.5 || (Math.abs(dist - bestSeg.pxDist) <= 0.5 && z < bestSeg.z)) {
        const point = [
          a[0] + t * (b[0] - a[0]),
          a[1] + t * (b[1] - a[1]),
          a[2] + t * (b[2] - a[2]),
        ];
        bestSeg = { kind: 'segment', id: seg.id, pxDist: dist, t, lengthPx, z, point };
      }
    }
  }

  // Short-member ambiguity guard: if user clicked directly along a very short (<18px) component/valve
  // closer to its body center than within 4.5px of an endpoint, select the component instead of an endpoint.
  if (bestNode && bestSeg && bestSeg.lengthPx < 18 && bestNode.pxDist > SHORT_SEG_DIRECT_NODE_PX && bestSeg.pxDist < bestNode.pxDist) {
    return { kind: 'segment', id: bestSeg.id, point: bestSeg.point, pxDist: bestSeg.pxDist };
  }

  // Respect exact component symbol hit only if no node was tightly clicked over it.
  if (bestNode) {
    return { kind: 'node', id: bestNode.id, pxDist: bestNode.pxDist };
  }
  if (exact?.rigidComponent && exact.id && visibleSegments.some((s) => s.id === exact.id)) {
    return { kind: 'segment', id: exact.id, point: exact.point, pxDist: 0 };
  }
  if (bestSeg) {
    return { kind: 'segment', id: bestSeg.id, point: bestSeg.point, pxDist: bestSeg.pxDist };
  }
  if (exact && ((exact.kind === 'node' && visibleNodes[exact.id]) || (exact.kind === 'segment' && visibleSegments.some((s) => s.id === exact.id)))) {
    return exact;
  }
  return null;
}

export function formatHoverSummary(pick, nodes, segments) {
  if (!pick) return null;
  if (pick.kind === 'node') {
    const n = nodes[pick.id];
    if (!n) return null;
    const type = n.supportType || n.type || 'free';
    const pos = Array.isArray(n.pos) ? n.pos.map((v) => Math.round(v)).join(', ') : '';
    const tag = n.supportTag ? ` · ${n.supportTag}` : '';
    return {
      kind: 'node',
      id: pick.id,
      label: `Node ${pick.id} · ${type}${tag}`,
      detail: `XYZ (${pos}) mm`,
    };
  }
  const s = segments.find((x) => x.id === pick.id);
  if (!s) return null;
  const p = s.properties ?? {};
  const type = String(p.type ?? s.type ?? 'PIPE').toUpperCase();
  const a = nodes[s.startNode]?.pos;
  const b = nodes[s.endNode]?.pos;
  const len = a && b ? Math.round(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])) : null;
  const od = p.pipe?.od_mm ?? p.od_mm;
  const wt = p.pipe?.wall_mm ?? p.wall_mm;
  const sch = p.pipe?.schedule ?? p.schedule;
  const bore = p.pipe?.dn_mm ?? p.dn_mm ?? p.bore ?? s.bore;
  const spec = Number.isFinite(od) && Number.isFinite(wt)
    ? `${od}×${wt} mm${sch ? ' Sch ' + sch : ''}`
    : bore ? `DN ${bore}` : '';
  return {
    kind: 'segment',
    id: pick.id,
    label: `${pick.id} · ${type}`,
    detail: [spec, len != null ? `L=${len} mm` : '', `${s.startNode}→${s.endNode}`].filter(Boolean).join(' · '),
  };
}

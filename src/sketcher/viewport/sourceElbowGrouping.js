import { elbowRenderPose } from '../adapters/sourcePhysicalEvidence.js';

const poseCache = new WeakMap();

export function sourceElbowRenderGroups(segments, nodes, previous) {
  const groups = new Map();
  const ids = new Set();
  for (const seg of segments) {
    if (!seg.properties?.sourceElbowArc && !seg.properties?.editedElbowArc) continue;
    const a = nodes[seg.startNode];
    const b = nodes[seg.endNode];
    const cached = poseCache.get(seg);
    const pose = cached && cached.a === a && cached.b === b ? cached.pose : elbowRenderPose(seg, nodes);
    if (!cached || cached.a !== a || cached.b !== b) poseCache.set(seg, { a, b, pose });
    if (!pose) continue;
    // Group by display mesh ratio only; original dimensions remain in the graph.
    const ratio = Number((pose.od / (2 * pose.radius)).toFixed(8));
    if (!(ratio > 0 && ratio < 1)) continue;
    const sweep = pose.sweep ?? Math.PI / 2;
    const key = `${ratio}:${sweep.toFixed(8)}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ id: seg.id, pose });
    ids.add(seg.id);
  }
  if (previous) {
    for (const [key, items] of groups) {
      const old = previous.groups.get(key);
      if (old && old.length === items.length && items.every((x, i) => x.id === old[i].id && x.pose === old[i].pose)) {
        groups.set(key, old);
      }
    }
  }
  return { groups, ids };
}

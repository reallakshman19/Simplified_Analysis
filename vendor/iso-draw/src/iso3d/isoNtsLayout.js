/** Pure Not-To-Scale (NTS) isometric display layout preserving exact branch/cycle topology. */

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** Map real physical leg length (mm) onto readable visual span [minVisualMm..maxVisualMm]. */
export function computeNtsLegMm(actualLenMm, { minVisualMm = 1200, maxVisualMm = 2600 } = {}) {
  if (!Number.isFinite(actualLenMm) || actualLenMm <= 1e-3) return 0;
  const lo = Number.isFinite(minVisualMm) && minVisualMm > 0 ? minVisualMm : 1200;
  const hi = Number.isFinite(maxVisualMm) && maxVisualMm >= lo ? maxVisualMm : Math.max(lo, 2600);
  const t = Math.log1p(actualLenMm / 500) / Math.log1p(10000 / 500);
  return clamp(lo + (hi - lo) * t, lo, hi);
}

/**
 * Return display-only node coordinates with NTS leg proportions (zero solver mutation).
 * BFS tree placement expands short valves/reducers & shrinks long headers while keeping closed loops watertight.
 */
export function computeNtsNodePositions(doc, opts = {}) {
  const nodes = doc?.nodes ?? [];
  const segs = doc?.segments ?? [];
  if (!nodes.length || !segs.length) return nodes.map((n) => ({ ...n }));

  const orig = new Map(nodes.map((n) => [n.id, [Number(n.x || 0), Number(n.y || 0), Number(n.z || 0)]]));
  const adj = new Map(nodes.map((n) => [n.id, []]));
  for (const s of segs) {
    if (!orig.has(s.startNodeId) || !orig.has(s.endNodeId)) continue;
    adj.get(s.startNodeId).push({ peer: s.endNodeId, seg: s });
    adj.get(s.endNodeId).push({ peer: s.startNodeId, seg: s });
  }

  const posMap = new Map();
  const rootOrder = [
    ...nodes.filter((n) => n.restraint && n.restraint !== 'FREE'),
    ...nodes.filter((n) => !n.restraint || n.restraint === 'FREE'),
  ];

  for (const root of rootOrder) {
    if (posMap.has(root.id)) continue;
    const rp = orig.get(root.id) ?? [0, 0, 0];
    posMap.set(root.id, [Number.isFinite(rp[0]) ? rp[0] : 0, Number.isFinite(rp[1]) ? rp[1] : 0, Number.isFinite(rp[2]) ? rp[2] : 0]);
    const queue = [root.id];

    while (queue.length) {
      const u = queue.shift();
      const pu = posMap.get(u);
      const ou = orig.get(u);
      for (const { peer, seg } of adj.get(u) ?? []) {
        if (posMap.has(peer)) continue; // Closing edge keeps existing cycle endpoint intact
        const ov = orig.get(peer);
        const dx = ov[0] - ou[0], dy = ov[1] - ou[1], dz = ov[2] - ou[2];
        const L = Math.hypot(dx, dy, dz);
        if (!Number.isFinite(L) || L <= 1e-3) {
          posMap.set(peer, [...pu]);
        } else {
          const isElbow = String(seg?.type ?? '').toUpperCase() === 'ELBOW';
          const ntsL = isElbow ? clamp(L, 380, 680) : computeNtsLegMm(L, opts);
          posMap.set(peer, [
            Math.round((pu[0] + (dx / L) * ntsL) * 1000) / 1000,
            Math.round((pu[1] + (dy / L) * ntsL) * 1000) / 1000,
            Math.round((pu[2] + (dz / L) * ntsL) * 1000) / 1000,
          ]);
        }
        queue.push(peer);
      }
    }
  }

  return nodes.map((n) => {
    const p = posMap.get(n.id);
    return p ? { ...n, x: p[0], y: p[1], z: p[2] } : { ...n };
  });
}

// Splits a 3D Calc model into routes for span methods (as LOADCALC does).
// A route runs line end to line end. At a tee (3+ pipes at one node) the two
// most nearly straight pipes continue the route (the header); each other pipe
// starts a branch route that ends on the header there.
// Chainage is the plan (horizontal) length, so a riser adds no span length and
// its weight lands where it meets the horizontal pipe.
const AXES = Object.freeze({ X: 0, Y: 1, Z: 2 });
const EPS = 1e-6;

const pointOf = (node) => ['x_mm', 'y_mm', 'z_mm'].map((k) => (Number.isFinite(node?.point?.[k]) ? node.point[k] : 0));
const unit = (d) => { const n = Math.hypot(...d); return n > EPS ? d.map((x) => x / n) : [0, 0, 0]; };

function segmentGeometry(segment, nodes, v, axis, diagnostics) {
  const a = pointOf(nodes[segment.startNode]), b = pointOf(nodes[segment.endNode]);
  const d = b.map((x, i) => x - a[i]);
  if (Math.hypot(...d) > EPS) return { d, plan: Math.hypot(...d.filter((_, i) => i !== v)) };
  const length = Number(segment.length_mm) || 0;
  const k = AXES[segment.axis];
  diagnostics.push({ severity: 'warn', code: 'SUPPORT_ROUTE_COORDINATES_MISSING', message: `Segment ${segment.id} has no end coordinates; its axis (${segment.axis}) and length are used.`, data: { segmentId: segment.id } });
  const dir = [0, 0, 0]; if (k !== undefined) dir[k] = length;
  return { d: dir, plan: k === v ? 0 : length };
}

export function buildSupportRoutes(model = {}, { verticalAxis = 'Z' } = {}) {
  const v = AXES[verticalAxis];
  if (v === undefined) throw new RangeError(`Vertical axis must be X, Y or Z, not ${verticalAxis}.`);
  const nodes = model.nodes || {};
  const diagnostics = [];
  const segments = (model.segments || []).filter((s) => {
    const ok = nodes[s.startNode] && nodes[s.endNode] && s.startNode !== s.endNode;
    if (!ok) diagnostics.push({ severity: 'warn', code: 'SUPPORT_ROUTE_SEGMENT_SKIPPED', message: `Segment ${s.id} has a missing or repeated end node and is left out.`, data: { segmentId: s.id } });
    return ok;
  });
  const geo = new Map(segments.map((s) => [s.id, segmentGeometry(s, nodes, v, verticalAxis, diagnostics)]));
  const incident = new Map();
  for (const s of segments) for (const n of [s.startNode, s.endNode]) incident.set(n, [...(incident.get(n) || []), s]);
  const degree = (id) => incident.get(id)?.length ?? 0;

  // 1. Chains between nodes that are not simple pass-throughs.
  const used = new Set(), chains = [];
  const walk = (startNode, first) => {
    const steps = []; let node = startNode, seg = first;
    while (seg && !used.has(seg.id)) {
      used.add(seg.id);
      const reversed = seg.startNode !== node, next = reversed ? seg.startNode : seg.endNode;
      steps.push({ segment: seg, reversed, fromNode: node, toNode: next });
      node = next;
      if (degree(node) !== 2) break;
      seg = incident.get(node).find((s) => !used.has(s.id));
    }
    return { startNode, endNode: node, steps };
  };
  for (const id of incident.keys()) if (degree(id) !== 2) for (const s of incident.get(id)) if (!used.has(s.id)) chains.push(walk(id, s));
  for (const s of segments) if (!used.has(s.id)) {
    chains.push({ ...walk(s.startNode, s), ring: true });
    diagnostics.push({ severity: 'warn', code: 'SUPPORT_ROUTE_CLOSED_LOOP', message: `A closed loop through segment ${s.id} is treated as cut open at node ${s.startNode}.`, data: { segmentId: s.id } });
  }

  // 2. At each tee, pair the two most opposite chain ends (the header).
  const leaving = (c, atStart) => {
    const step = atStart ? c.steps[0] : c.steps.at(-1);
    const sign = atStart === !step.reversed ? 1 : -1;
    return unit(geo.get(step.segment.id).d.map((x) => x * sign));
  };
  const endsAt = new Map();
  chains.forEach((c, i) => { if (c.ring) return; for (const atStart of [true, false]) { const n = atStart ? c.startNode : c.endNode; endsAt.set(n, [...(endsAt.get(n) || []), { i, atStart }]); } });
  const partner = new Map(), key = (e) => `${e.i}:${e.atStart}`, branchEnds = [];
  for (const [nodeId, list] of endsAt) {
    if (list.length < 2) continue;
    let best = null;
    for (let a = 0; a < list.length; a++) for (let b = a + 1; b < list.length; b++) {
      if (list[a].i === list[b].i) continue;
      const dot = leaving(chains[list[a].i], list[a].atStart).reduce((s, x, k) => s + x * leaving(chains[list[b].i], list[b].atStart)[k], 0);
      if (!best || dot < best.dot) best = { a: list[a], b: list[b], dot };
    }
    if (best) { partner.set(key(best.a), best.b); partner.set(key(best.b), best.a); }
    for (const e of list) if (!best || (e !== best.a && e !== best.b)) branchEnds.push({ ...e, nodeId });
  }

  // 3. Routes: follow chains through paired ends; chainage along plan length.
  const routeOfChain = new Map(), routes = [];
  const build = (i, atStart) => {
    const route = { routeId: `R${routes.length + 1}`, entries: [], nodeChainage: {}, loop: false };
    let s = 0, cur = { i, atStart };
    while (cur && !routeOfChain.has(cur.i)) {
      routeOfChain.set(cur.i, route.routeId);
      const c = chains[cur.i], steps = cur.atStart ? c.steps : [...c.steps].reverse();
      for (const st of steps) {
        const from = cur.atStart ? st.fromNode : st.toNode, to = cur.atStart ? st.toNode : st.fromNode;
        route.nodeChainage[from] ??= s;
        const plan = geo.get(st.segment.id).plan;
        route.entries.push({ segment: st.segment, fromNode: from, toNode: to, startMm: s, endMm: s + plan });
        s += plan; route.nodeChainage[to] ??= s;
      }
      cur = partner.get(key({ i: cur.i, atStart: !cur.atStart }));
    }
    if (cur) route.loop = true;
    routes.push(route);
  };
  chains.forEach((c, i) => { if (!routeOfChain.has(i) && (c.ring || !partner.has(key({ i, atStart: true })))) build(i, true); });
  chains.forEach((c, i) => { if (!routeOfChain.has(i) && !partner.has(key({ i, atStart: false }))) build(i, false); });
  chains.forEach((_, i) => { if (!routeOfChain.has(i)) build(i, true); });

  // 4. Branch attachments: branch end held by its header at the tee.
  const branches = branchEnds.map((e) => {
    const hostChain = [...endsAt.get(e.nodeId)].find((x) => partner.has(key(x)));
    const branchRoute = routes.find((r) => r.routeId === routeOfChain.get(e.i));
    const hostRoute = routes.find((r) => r.routeId === routeOfChain.get(hostChain?.i));
    return { nodeId: e.nodeId, branchRouteId: branchRoute.routeId, hostRouteId: hostRoute?.routeId ?? null,
      branchChainageMm: branchRoute.nodeChainage[e.nodeId], hostChainageMm: hostRoute?.nodeChainage[e.nodeId] ?? null };
  });
  return { verticalAxis, routes, branches, diagnostics };
}

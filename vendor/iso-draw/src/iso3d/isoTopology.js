/** Pure 3D Iso topology audit, connected groups, Tee main/branch classification, and tolerance auto-connect. */

import { pushIsoHistory } from './isoRouteModel.js';
import { isoCornerStatus } from './isoCornerReview.js';
import { classifyIsoBranchPorts } from './isoBranchPorts.js';

const norm = (v) => {
  const L = Math.hypot(v[0], v[1], v[2]);
  return L > 1e-12 ? [v[0] / L, v[1] / L, v[2] / L] : [0, 0, 0];
};
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const isoPipeTurnRadians = (a,b) => Math.acos(Math.min(1,Math.max(-1,-dot(norm(a),norm(b)))));

/** Build adjacency map nodeId -> connected segments. */
export function buildIsoAdjacency(segments = []) {
  const byNode = new Map();
  for (const s of segments) {
    for (const id of [s.startNodeId, s.endNodeId]) {
      if (!id) continue;
      if (!byNode.has(id)) byNode.set(id, []);
      byNode.get(id).push(s);
    }
  }
  return byNode;
}

/** Find connected segment groups across doc nodes. */
export function findIsoConnectedGroups(nodes = [], segments = []) {
  const parent = new Map();
  const find = (x) => { while (parent.get(x) !== x) { parent.set(x, parent.get(parent.get(x))); x = parent.get(x); } return x; };
  const add = (x) => { if (!parent.has(x)) parent.set(x, x); };
  for (const s of segments) {
    if (!s.startNodeId || !s.endNodeId) continue;
    add(s.startNodeId); add(s.endNodeId);
    const a = find(s.startNodeId), b = find(s.endNodeId);
    if (a !== b) parent.set(b, a);
  }
  const map = new Map();
  for (const s of segments) {
    const r = find(s.startNodeId);
    if (!map.has(r)) map.set(r, { nodeIds: new Set(), segmentIds: [] });
    const g = map.get(r);
    g.segmentIds.push(s.id);
    g.nodeIds.add(s.startNodeId); g.nodeIds.add(s.endNodeId);
  }
  return [...map.values()].map((g) => ({ nodeIds: [...g.nodeIds], segmentIds: g.segmentIds }));
}

/** Classify 3 connected segments at a Tee into 2 collinear main runs and 1 branch leg. */
export function classifyTeeMainBranch(doc, nodeId) {
  const center = doc.nodes.find((n) => n.id === nodeId);
  if (!center) return { ok: false, error: `Unknown node ${nodeId}.` };
  const adj = (doc.segments ?? []).filter((s) => s.startNodeId === nodeId || s.endNodeId === nodeId);
  if (adj.length !== 3) return { ok: false, error: `Tee at ${nodeId} needs 3 connected segments (has ${adj.length}).` };

  const nodeMap = new Map(doc.nodes.map((n) => [n.id, n]));
  const rays = adj.map((seg) => {
    const other = nodeMap.get(seg.startNodeId === nodeId ? seg.endNodeId : seg.startNodeId);
    const u = other ? norm([other.x - center.x, other.y - center.y, other.z - center.z]) : [0, 0, 0];
    return { seg, u };
  });
  const ports=classifyIsoBranchPorts(rays.map(ray=>ray.u));
  if (!ports) return {ok:false,error:'Select one opposing run pair and a distinct branch.'};
  return {
    ok: true,
    main: ports.run.map(i=>rays[i].seg),
    branch: rays[ports.branch].seg,
    mainDirs: ports.run.map(i=>ports.directions[i]),
    branchDir: ports.directions[ports.branch],
    colinearity: ports.colinearity,
  };
}

/** A direction change between two plain pipes with no modeled bend at the joint. */
export function missingIsoElbowAngle(node, segments, nodeMap) {
  if (node.meta?.fittingKind || segments.length !== 2 || segments.some(s => s.type !== 'PIPE' || s.meta?.arc)) return null;
  const rays = segments.map(s => {
    const other = nodeMap.get(s.startNodeId === node.id ? s.endNodeId : s.startNodeId);
    return other && [other.x - node.x, other.y - node.y, other.z - node.z];
  });
  if (rays.some(ray => !ray || Math.hypot(...ray) <= 1e-3)) return null;
  const angle = isoPipeTurnRadians(...rays) * 180 / Math.PI;
  return angle > 1 ? Math.round(angle * 10) / 10 : null;
}

/** Validate sketch topology cleanly (islands, zero lengths, self-loops, degree mismatches). */
export function validateIsoTopology(doc, { zeroTolMm = 1e-3 } = {}) {
  const nodes = doc?.nodes ?? [], segments = doc?.segments ?? [];
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const byNode = buildIsoAdjacency(segments);
  const issues = [], keptCorners = [];

  for (const s of segments) {
    const a = nodeMap.get(s.startNodeId), b = nodeMap.get(s.endNodeId);
    if (!a || !b) issues.push({ severity: 'error', code: 'MISSING_ENDPOINT', message: `${s.id} references missing endpoint.` });
    else if (s.startNodeId === s.endNodeId) issues.push({ severity: 'error', code: 'SELF_LOOP_SEGMENT', message: `${s.id} connects ${s.startNodeId} to itself.` });
    else if (Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) <= zeroTolMm) issues.push({ severity: 'error', code: 'ZERO_LENGTH_SEGMENT', message: `${s.id} is <= ${zeroTolMm} mm.` });
  }

  for (const n of nodes) {
    const incident = byNode.get(n.id) ?? [];
    const deg = incident.length;
    if (deg === 0 && segments.length > 0) issues.push({ severity: 'warn', code: 'DISCONNECTED_NODE', message: `Node ${n.id} is disconnected.` });
    const kind = String(n.meta?.fittingKind ?? '').toUpperCase();
    if (kind === 'ELBOW' && deg !== 2) issues.push({ severity: 'error', code: 'INVALID_ELBOW_DEGREE', message: `Elbow ${n.id} expects 2 pipes (has ${deg}).` });
    if (kind === 'TEE' && deg !== 3) issues.push({ severity: 'error', code: 'INVALID_TEE_DEGREE', message: `Tee ${n.id} expects 3 pipes (has ${deg}).` });
    if (kind === 'OLET' && deg < 2) issues.push({ severity: 'error', code: 'INVALID_OLET_DEGREE', message: `Olet ${n.id} expects >= 2 pipes (has ${deg}).` });
    const bend = missingIsoElbowAngle(n, incident, nodeMap);
    if (bend !== null) {
      const status=isoCornerStatus(n,incident,nodeMap);
      if (status==='kept') keptCorners.push({nodeId:n.id,angle:bend,note:n.meta.isoCornerDecision.note});
      else issues.push({severity:'warn',code:'MISSING_ELBOW',nodeId:n.id,angle:bend,reviewStatus:status,
        message:`Missing elbow at ${n.id}: ${bend}° turn between pipes. Fit an elbow or verify the intended miter.`});
    }
  }

  const groups = findIsoConnectedGroups(nodes, segments);
  if (groups.length > 1) {
    issues.push({ severity: 'warn', code: 'DISCONNECTED_GROUPS', message: `${groups.length} separate pipe runs detected (${groups.map((g) => g.segmentIds.length).join('+')} spans).` });
  }
  const errorCount = issues.filter((i) => i.severity === 'error').length;
  const warningCount = issues.filter((i) => i.severity === 'warn').length;
  return {
    ok: errorCount === 0,
    issues,
    keptCorners,
    summary: { groupCount: groups.length, nodeCount: nodes.length, segmentCount: segments.length, errorCount, warningCount },
  };
}

/** Join unambiguous free pipe ends from different runs within the supplied tolerance. */
export function autoConnectIsoNodes(doc, toleranceMm) {
  const tol = toleranceMm==null || String(toleranceMm).trim()==='' ? NaN : Number(toleranceMm);
  if (!Number.isFinite(tol) || tol < 0 || tol > 500) return { ok: false, error: 'Enter a connection tolerance from 0 to 500 mm.' };
  const adjacency=buildIsoAdjacency(doc.segments);
  const groups=new Map(findIsoConnectedGroups(doc.nodes,doc.segments).flatMap((group,i)=>group.nodeIds.map(id=>[id,i])));
  const sourceIds=new Set(Object.values(doc.sourceTopologyBaseline?.anchors ?? doc.sourceMap?.anchors ?? {}));
  const ends=doc.nodes.filter(n=>{
    const spans=adjacency.get(n.id);
    return spans?.length===1 && spans[0].type==='PIPE' && !spans[0].meta?.manualLock && !spans[0].meta?.sourceComponentId &&
      !sourceIds.has(n.id) && (!n.restraint || n.restraint==='FREE') && !Object.keys(n.meta ?? {}).length;
  });
  const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
  const close=new Map(ends.map(a=>[a.id,ends.filter(b=>groups.get(a.id)!==groups.get(b.id) && distance(a,b)<=tol)]));
  const base = pushIsoHistory(doc);
  const merged=[], pairs=[], remap=new Map(), usedGroups=new Set();
  for (const keep of ends) {
    const [drop,...other]=close.get(keep.id);
    const left=groups.get(keep.id),right=groups.get(drop?.id);
    if (!drop || other.length || close.get(drop.id).length!==1 || usedGroups.has(left) || usedGroups.has(right)) continue;
    const segment=adjacency.get(drop.id)[0], farId=segment.startNodeId===drop.id?segment.endNodeId:segment.startNodeId;
    const far=doc.nodes.find(n=>n.id===farId);
    const run=[far.x-drop.x,far.y-drop.y,far.z-drop.z], next=[far.x-keep.x,far.y-keep.y,far.z-keep.z];
    if (Math.hypot(...next)<=0.002 || dot(norm(run),norm(next))<1-1e-8) continue;
    usedGroups.add(left); usedGroups.add(right);
    remap.set(drop.id,keep.id);
    merged.push(`${drop.id}->${keep.id}`);
    pairs.push({from:drop.id,to:keep.id,distance:distance(keep,drop)});
  }
  if (!merged.length) return { ok: false, error: `No unambiguous free pipe ends can connect within ${tol} mm.` };
  const nodes=doc.nodes.filter(n=>!remap.has(n.id));
  const segments=doc.segments.map(s=>({...s,startNodeId:remap.get(s.startNodeId)??s.startNodeId,endNodeId:remap.get(s.endNodeId)??s.endNodeId}));
  return {ok:true,merged,pairs,doc:{...base,nodes,segments,activeNodeId:remap.get(doc.activeNodeId)??doc.activeNodeId,
    selectedNodeId:remap.get(doc.selectedNodeId)??doc.selectedNodeId}};
}

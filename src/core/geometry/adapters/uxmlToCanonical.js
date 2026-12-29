import { reconciliationNote } from './accdbNodeCoordinates.js';
/**
 * UXML (GLB-PCF-2.5-Editor "Export UXML", schema uxml-topology-v1) to canonical-geometry-v1 for
 * 3D Calc. Geometry is drafted in the editor and analysed here. PCD's own reader parses the file
 * (fromUxmlXml); this file turns its components into one connected route:
 * - PIPE runs are the route. The editor draws a pipe corner to corner and lays its elbow over
 *   the corner, so such an elbow is not added again (3D Calc makes its own bend at the corner).
 *   An elbow whose pipes stop short of the corner (PCF style) becomes its two legs to the corner.
 * - A flange, valve or other inline part drawn over a pipe cuts the pipe and types that piece;
 *   one drawn between pipe ends is its own piece. A tee cuts the run and adds its branch.
 * - A support point on a pipe cuts it there; uxmlSupports.js gives what the support holds.
 * - Size from the component's bore (mm, or inch NPS) and SCHEDULE; a missing schedule is STD,
 *   said in a note. Points closer than 1 mm are one node.
 * - Coordinates are Z up in every UXML (contract uxml-axes/1, docs/UXML_AXES.md); a project with another
 *   up-axis is turned afterwards, in prepareSourceImport.js.
 * Anything not used is counted in a note; nothing is guessed silently.
 */
import { fromUxmlXml } from '../../pcd/pcdApi.js';
import { resolvePipeDimensions, npsToDn } from '../pipeSchedules.js';
import { readUxmlSupportEvidence } from './uxmlSupportEvidence.js';
import { uxmlSupport } from './uxmlSupports.js';
import {bindPtsGeneratedSpring,verifiedSpringLaw} from './uxmlPtsSpring.js';
import {ptsPrivateClearanceIssue} from './uxmlPtsClearance.js';
import { readUxmlAxes } from './uxmlAxes.js';
import {uxmlProcessProperties,sourcePtsElbowIssue} from './uxmlProcess.js';
import {bindOriginalPtsRigids} from './uxmlPtsRigid.js';
import {bindOriginalPtsReducers} from './uxmlPtsReducer.js';
import {bindOriginalPtsTeePorts} from './uxmlPtsTee.js';
import {uxmlStiffness} from './uxmlStiffness.js';

// Preserve a co-located source junction declaration; do not apply an isolated
// elbow SIF at this station. No output stress values are used.
function checkedAccdbSif(component,at){
  const a=component.rawAttributes??{};
  if(typeof a['ACCDB-SHA256']!=='string'||!/^[a-f0-9]{64}$/iu.test(a['ACCDB-SHA256']))return null;
  let source;
  try{source=JSON.parse(a['ACCDB-SOURCE-RECORD']);}catch{return null;}
  if(typeof source?.accdbElementId!=='string'||component.id!=='BEND-'+source.accdbElementId||
    source.toNodeId!==at||!Array.isArray(source.childFeatures))return null;
  const rows=source.childFeatures.filter(x=>x.kind==='SIF'&&String(x.rawAttributes?.NODE)===at);
  let ends=null;
  try{ends=JSON.parse(a['ACCDB-BEND-ENDS']);}catch{/* Older project or unknown end conditions. */}
  const verified=ends?.pointer===source.rawAttributes?.BEND_PTR&&Number.isInteger(ends?.pointer)&&ends.pointer>0&&
    [0,1,2].includes(ends.count)&&(ends.explicitK===null||Number.isFinite(ends.explicitK)&&ends.explicitK>0);
  return {sourceSifChecked:true,...(rows.length?{attachedSif:{node:at,types:rows.map(x=>x.rawAttributes.TYPE)}}:{}),
    ...(verified?{sourceBendEnds:{pointer:ends.pointer,count:ends.count,explicitK:ends.explicitK}}:{})};
}
const TOL_MM = 1;
const SCALE = { MM: 1, CM: 10, M: 1000, IN: 25.4, INCH: 25.4, FT: 304.8 };
const ELBOWS = new Set(['ELBOW', 'BEND']);
const TEES = new Set(['TEE', 'OLET', 'WELDOLET', 'SOCKOLET', 'THREDOLET']);
const OLETS = new Set(['OLET', 'WELDOLET', 'SOCKOLET', 'THREDOLET']);
const SKIP = new Set(['SUPPORT', 'GUIDE', 'ANNOTATION', 'DERIVED-SOLID', 'UNKNOWN']);

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const dist = (a, b) => Math.hypot(...sub(a, b));
const lerp = (a, b, t) => [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), a[2] + t * (b[2] - a[2])];

/** Where p falls on the piece a-b: t in [0, 1] when within TOL_MM of the line, else null. */
function onPiece(p, a, b) {
  const d = sub(b, a), L2 = dot(d, d);
  if (!(L2 > 0)) return null;
  const t = dot(sub(p, a), d) / L2, L = Math.sqrt(L2);
  if (t < -TOL_MM / L || t > 1 + TOL_MM / L) return null;
  return dist(p, lerp(a, b, Math.min(1, Math.max(0, t)))) <= TOL_MM ? Math.min(1, Math.max(0, t)) : null;
}

const along = ([a, b]) => { const d = sub(b, a), L = Math.hypot(...d); return d.map((x) => x / L); };
const parallel = (r, q) => Math.abs(dot(along(r), along(q))) > 1 - 1e-6;
const alongAxis = (r) => along(r).some((x) => Math.abs(x) > 1 - 1e-6);
const mainAxis = (a, b) => { const d = sub(b, a).map(Math.abs), m = Math.max(...d); return m > 0 ? 'xyz'[d.indexOf(m)] : null; };

function section(component, units, notes) {
  const attrs = component.rawAttributes || {};
  const boreUnit = String(component.boreUnit || units?.bore || 'MM').toUpperCase();
  const bore = Number(component.bore ?? attrs.SIZE);
  const dn = !(bore > 0) ? null : boreUnit.startsWith('IN') ? npsToDn(bore) : bore;
  const schedule = String(attrs.SCHEDULE || attrs.schedule || '').trim();
  // LFEA's source-backed order: explicit physical dimensions are already
  // millimetres and take precedence over the bore/schedule table.
  const physical = component.derived?.engineeringGeometry || {};
  const explicitOd = physical.odMm ?? attrs['OUTSIDE-DIAMETER'];
  const explicitWall = physical.wallThicknessMm ?? attrs['WALL-THICKNESS'];
  const hasBoth = explicitOd != null && explicitWall != null;
  if (!schedule && !hasBoth) notes.missingSchedule.add(component.id);
  const r = dn ? resolvePipeDimensions(dn, schedule || 'STD') : null;
  const dimension = (value, fallback) => value == null ? fallback ?? null : Number(value) > 0 && Number.isFinite(Number(value)) ? Number(value) : null;
  const od = dimension(explicitOd,r?.od), wall = dimension(explicitWall,r?.wt);
  const valid = od && wall && wall * 2 < od;
  if (!valid) notes.missingSize.add(component.id);
  return { dn_mm: dn, nps: r?.nps ?? null, schedule: schedule || (hasBoth ? null : 'STD'), od_mm: valid ? od : null, wall_mm: valid ? wall : null, material: attrs.MATERIAL || null };
}

// An inline part (flange, gasket, valve...) written with a nominal size but no schedule or
// physical section takes OD and wall from the pipe it sits in, not a guessed STD wall: the connected pipe(s) of the
// same DN reached through other such parts. All reachable pipes must agree; otherwise the
// part stays unresolved. Its own catalogue weight is kept as the component weight.
function inheritInlineSections(segments, byId, notes) {
  // notes.missingSchedule holds parts with neither a schedule nor an explicit OD + wall.
  const unresolved = (s) => s.type !== 'PIPE' && s.meta.dn_mm > 0 && notes.missingSchedule.has(s.sourceComponentId);
  const byNode = new Map();
  for (const s of segments) for (const n of [s.startNodeId, s.endNodeId]) { if (!byNode.has(n)) byNode.set(n, []); byNode.get(n).push(s); }
  const fixed = new Map();
  for (const start of segments.filter(unresolved)) {
    const seen = new Set([start]), queue = [start], donors = [];
    while (queue.length) {
      const s = queue.shift();
      for (const n of [s.startNodeId, s.endNodeId]) for (const t of byNode.get(n) || []) {
        if (seen.has(t)) continue; seen.add(t);
        if (unresolved(t) && t.meta.dn_mm === start.meta.dn_mm) queue.push(t);
        else if (t.type === 'PIPE' && t.meta.dn_mm === start.meta.dn_mm && t.meta.od_mm > 0 && t.meta.wall_mm > 0) donors.push(t);
      }
    }
    const kinds = new Set(donors.map((d) => d.meta.od_mm + '/' + d.meta.wall_mm));
    if (kinds.size !== 1) continue;
    const d = donors[0];
    fixed.set(start, d);
  }
  if (!fixed.size) return;
  const ids = new Set(), labels = new Set();
  for (const [s, d] of fixed) {
    Object.assign(s.meta, { od_mm: d.meta.od_mm, wall_mm: d.meta.wall_mm, schedule: d.meta.schedule, nps: d.meta.nps, sectionSource: 'ADJACENT_PIPE' });
    s.thickness = d.meta.wall_mm;
    ids.add(s.sourceComponentId); labels.add(`NPS ${d.meta.nps} Sch ${d.meta.schedule} (${d.meta.od_mm} x ${d.meta.wall_mm} mm)`);
  }
  for (const id of ids) {
    const parts = segments.filter((s) => s.sourceComponentId === id);
    if (parts.every((s) => s.meta.od_mm > 0)) { notes.missingSize.delete(id); notes.missingSchedule.delete(id); }
  }
  notes.text.push(`${ids.size} inline part(s) had a size but no schedule or section; they took OD and wall from the adjacent ${[...labels].join(', ')} pipe: ${[...ids].slice(0, 5).join(', ')}${ids.size > 5 ? ', …' : ''}. Their own weights are kept.`);
}

/**
 * @param {string} text UXML file text
 * @param {{ verticalAxis?: 'X'|'Y'|'Z' }} options
 * @returns {{ geometry: object, supportExtras: Record<string, { gap_mm: number }>, notes: string[] }}
 */
export function uxmlToCanonical(text, { verticalAxis = 'Z', graph: parsedGraph } = {}) {
  const clean = String(text || '').replace(/^\uFEFF/, '').replace(/^\s*<\?xml[^>]*\?>\s*/i, '').trim();
  const graph = parsedGraph ?? fromUxmlXml(clean);
  const axes = readUxmlAxes(graph);
  const unitKey = String(graph.units?.coordinates || 'MM').toUpperCase();
  const scale = SCALE[unitKey];
  if (!scale) throw new Error(`UXML coordinates are in "${unitKey}", which 3D Calc does not read (mm, cm, m, in, ft).`);
  const notes = { missingSchedule: new Set(), missingSize: new Set(), overlaidElbows: 0, unused: new Map(), loneGuides: [], weightGuides: [], twoWayRests: [], levelGaps: [], text: [] };
  const points = new Map(),anchorRoles=new Map(); // componentId -> { role: [x, y, z] mm }
  const ptsElbows=new Set((graph.components??[]).filter(c=>c.type==='ELBOW'&&c.rawAttributes?.SOURCE==='pipetools-iso3d').map(c=>c.id));
  for (const a of graph.anchors || []) {
    if (!a.point) continue;
    const p = [a.point.x, a.point.y, a.point.z].map((v) => Number(v) * scale);
    if (!p.every(Number.isFinite)) continue;
    if (!points.has(a.componentId)) points.set(a.componentId, {});
    points.get(a.componentId)[a.role] = p;
    if(ptsElbows.has(a.componentId)&&['EP1','EP2'].includes(a.role)){if(!anchorRoles.has(a.componentId))anchorRoles.set(a.componentId,new Map());const byRole=anchorRoles.get(a.componentId);byRole.set(a.role,[...(byRole.get(a.role)??[]),a.id]);}
  }
  const byId = new Map((graph.components || []).map((c) => [c.id, c]));
  const declaredNodeById = new Map();
  const rawTopology = (c) => c.rawAttributes?.['ENGINEERING-TOPOLOGY'];
  const explicitTopology = [...byId.values()].some(c => rawTopology(c) != null);
  const topology = new Map();
  if (explicitTopology) for (const c of byId.values()) {
    const type = String(c.type).toUpperCase();
    if (SKIP.has(type) && type !== 'SUPPORT') continue;
    let record;
    try { record = JSON.parse(rawTopology(c)); } catch { throw Error(c.id+': invalid or missing explicit topology record.'); }
    const expected = type==='SUPPORT'?'SUPPORT':ELBOWS.has(type)?'ELBOW':'SPAN';
    const keys=expected==='SPAN'?[['i','EP1'],['j','EP2']]:[['at',expected==='SUPPORT'?'SUPPORT_POINT':'CP']];
    if(record?.schema!=='uxml-source-node-ids/v1'||record.kind!==expected)
      throw Error(c.id+': explicit topology role does not match its component.');
    for(const [key,role] of keys){
      const id=record[key], p=points.get(c.id)?.[role];
      if(typeof id!=='string'||!/^[A-Za-z0-9_.:-]{1,96}$/.test(id)||!p)
        throw Error(c.id+': missing valid '+role+' source node.');
      const known=declaredNodeById.get(id);
      if(known&&dist(known,p)>1e-6)throw Error(c.id+': conflicting coordinates for source node '+id+'.');
      if(!known)declaredNodeById.set(id,p);
    }
    if(expected==='SPAN'&&(record.i===record.j||dist(points.get(c.id).EP1,points.get(c.id).EP2)<=1e-6))
      throw Error(c.id+': exact route has a zero-length or repeated-node span; no geometry was inferred.');
    topology.set(c.id,record);
  }
  const supportOf = new Map((graph.supports || []).map((s) => [s.componentId, s]));
  const sections = new Map();
  const sectionOf = (c) => { if (!sections.has(c.id)) sections.set(c.id, section(c, graph.units, notes)); return sections.get(c.id); };

  // 1. Pipes are the route; other parts are laid over them or added between them.
  const pieces = [];
  const piece = (a, b, c, type) => { if (dist(a, b) > TOL_MM) pieces.push({ a, b, comp: c, type, cuts: [0, 1], overlays: [] }); };
  const pipes = (graph.components || []).filter((c) => c.type === 'PIPE');
  for (const c of pipes) {
    const p = points.get(c.id) || {};
    if(!explicitTopology && p.EP1 && p.EP2) piece(p.EP1, p.EP2, c, 'PIPE');
  }
  const pipePieces = [...pieces];
  const host = (p) => { for (const pc of pipePieces) { const t = onPiece(p, pc.a, pc.b); if (t !== null) return { pc, t }; } return null; };
  const isPipeEnd = (p) => pipePieces.some((pc) => dist(p, pc.a) <= TOL_MM || dist(p, pc.b) <= TOL_MM);
  const cut = (p, roles = []) => { const h = host(p); if (h) h.pc.cuts.push(h.t); if (roles.length) roleAt.push({ p, roles }); return h; };
  const roleAt = [],overlaidElbows=[];
  // The run an olet sits on: the base point lies on a pipe's outside surface (within 2 mm of
  // OD/2 from its centreline, inside its length) and the outlet points away from that pipe.
  const oletSeat = (base, outlet) => {
    let best = null;
    for (const pc of pipePieces) {
      const d = sub(pc.b, pc.a), L2 = dot(d, d);
      if (!(L2 > 0)) continue;
      const t = dot(sub(base, pc.a), d) / L2, L = Math.sqrt(L2);
      if (t <= TOL_MM / L || t >= 1 - TOL_MM / L) continue;
      const foot = lerp(pc.a, pc.b, t), r = (sectionOf(pc.comp).od_mm || 0) / 2, gap = Math.abs(dist(base, foot) - r);
      if (!(r > 0) || gap > 2 || dot(sub(outlet, base), sub(base, foot)) <= 0) continue;
      if (!best || gap < best.gap) best = { pc, t, foot, outlet, gap, station: t * L };
    }
    return best;
  };
  const supportPoints = [];

  for (const c of graph.components || []) {
    if (!explicitTopology && c.type === 'PIPE') continue;
    const p = points.get(c.id) || {};
    const type = String(c.type || 'UNKNOWN').toUpperCase();
    if (explicitTopology && topology.has(c.id)) {
      const t=topology.get(c.id);
      if(t.kind==='SPAN'){
        pieces.push({a:p.EP1,b:p.EP2,comp:c,type,cuts:[0,1],overlays:[],sourceNodes:[t.i,t.j]});
      } else if(t.kind==='SUPPORT'){
        supportPoints.push({c,at:p.SUPPORT_POINT,sourceAt:t.at});
      } else {
        if(!p.EP1||!p.EP2)throw Error(c.id+': explicit elbow has missing tangent points.');
        const size=sectionOf(c);
        overlaidElbows.push({sourceId:c.id,sourceAt:t.at,corner:p.CP,tangents:[p.EP1,p.EP2],...checkedAccdbSif(c,t.at),
          pipe:{od_mm:size.od_mm,wall_mm:size.wall_mm,material:size.material},process:uxmlProcessProperties(c,false,undefined,undefined,graph.units).properties.sourceProcess??null});
      }
      continue;
    }
    if (type === 'SUPPORT') {
      const at = p.SUPPORT_POINT || p.CP || Object.values(p)[0];
      if (at) supportPoints.push({ c, at });
      continue;
    }
    if (SKIP.has(type)) { notes.unused.set(type, (notes.unused.get(type) || 0) + 1); continue; }
    if (ELBOWS.has(type)) {
      if (p.CP && isPipeEnd(p.CP)) {
        notes.overlaidElbows += 1;
        if(p.EP1&&p.EP2){
          const size=sectionOf(c);
          overlaidElbows.push({sourceId:c.id,corner:p.CP,tangents:[p.EP1,p.EP2],
            pipe:{od_mm:size.od_mm,wall_mm:size.wall_mm,material:size.material},
            process:uxmlProcessProperties(c,false,undefined,undefined,graph.units).properties.sourceProcess??null});
        }
        continue;
      }
      if (p.EP1 && p.EP2 && p.CP) { piece(p.EP1, p.CP, c, 'ELBOW'); piece(p.CP, p.EP2, c, 'ELBOW'); roleAt.push({ p: p.CP, roles: ['centre-point'] }); continue; }
    }
    // WT-01 SP-02: an olet given only by its base (on the run's outside surface) and its
    // outlet face joins its run at the run's centreline: the run is split there and the
    // olet runs from that point to its outlet face (run radius + olet height).
    if (OLETS.has(type) && !p.CP && p.EP1 && p.EP2) {
      const seat = oletSeat(p.EP1, p.EP2) || oletSeat(p.EP2, p.EP1);
      if (seat) {
        seat.pc.cuts.push(seat.t);
        roleAt.push({ p: seat.foot, roles: ['olet-origin'] });
        piece(seat.foot, seat.outlet, c, type);
        notes.text.push(`${c.id}: olet joined to its run at ${Math.round(seat.station)} mm along the run.`);
        continue;
      }
    }
    if (TEES.has(type) && p.CP) {
      const run = cut(p.CP, ['tee-origin']);
      if (!run) { if (p.EP1) piece(p.CP, p.EP1, c, 'PIPE'); if (p.EP2) piece(p.CP, p.EP2, c, 'PIPE'); }
      const reached = p.BP && pipePieces.some((pc) => (dist(pc.a, p.CP) <= TOL_MM && onPiece(p.BP, pc.a, pc.b) !== null) || (dist(pc.b, p.CP) <= TOL_MM && onPiece(p.BP, pc.a, pc.b) !== null));
      if (p.BP && !reached) piece(p.CP, p.BP, c, 'PIPE');
      continue;
    }
    if (p.EP1 && p.EP2) {
      const h1 = host(p.EP1), h2 = host(p.EP2);
      if (h1 && h2 && h1.pc === h2.pc) {
        h1.pc.cuts.push(h1.t, h2.t);
        h1.pc.overlays.push({ t0: Math.min(h1.t, h2.t), t1: Math.max(h1.t, h2.t), comp: c, type });
      } else {
        cut(p.EP1); cut(p.EP2);
        piece(p.EP1, p.EP2, c, type);
      }
      continue;
    }
    notes.unused.set(type, (notes.unused.get(type) || 0) + 1);
  }
  if(!explicitTopology)for (const s of supportPoints) s.host = cut(s.at);

  // 2. Nodes: points closer than TOL_MM are one node.
  const nodes = [];
  const explicitNodes = new Map();
  const nodeAt = (p, sourceId) => {
    if(sourceId!==undefined){
      if(!explicitNodes.has(sourceId)){
        const n={id:'N:'+sourceId,p:declaredNodeById.get(sourceId),roles:new Set(),support:null};
        explicitNodes.set(sourceId,n);nodes.push(n);
      }
      return explicitNodes.get(sourceId);
    }
    for (const n of nodes) if (dist(n.p, p) <= TOL_MM) return n;
    const n = { id: `U${nodes.length + 1}`, p: p.map((x) => Math.round(x * 1e6) / 1e6), roles: new Set(), support: null };
    nodes.push(n);
    return n;
  };
  const segments = [];
  for (const pc of pieces) {
    const ts = [...new Set(pc.cuts.map((t) => Math.round(t * 1e9) / 1e9))].sort((x, y) => x - y);
    for (let i = 1; i < ts.length; i += 1) {
      const a = lerp(pc.a, pc.b, ts[i - 1]), b = lerp(pc.a, pc.b, ts[i]);
      if (!pc.sourceNodes && dist(a, b) <= TOL_MM) continue;
      const mid = (ts[i - 1] + ts[i]) / 2, over = pc.overlays.find((o) => mid > o.t0 && mid < o.t1);
      const comp = over?.comp ?? pc.comp, type = over?.type ?? pc.type;
      const s = sectionOf(comp.type === 'PIPE' || !over ? pc.comp : comp);
      const n1 = nodeAt(a,pc.sourceNodes?.[0]), n2 = nodeAt(b,pc.sourceNodes?.[1]);
      if (n1 === n2) continue;
      const count = segments.filter((x) => x.sourceComponentId === comp.id).length;
      segments.push({
        id: count ? `${comp.id}.${count + 1}` : comp.id, type, startNodeId: n1.id, endNodeId: n2.id,
        diameter: s.dn_mm, thickness: s.wall_mm, material: s.material || undefined, sourceComponentId: comp.id,
        meta: { nps: s.nps, schedule: s.schedule, od_mm: s.od_mm, wall_mm: s.wall_mm, dn_mm: s.dn_mm, source: 'uxml', weight_kg: Number(comp.rawAttributes?.WEIGHT) || null,
          // WT-01 SP-07: the line each piece belongs to; the Sketcher groups pieces by it.
          ...((comp.pipelineRef ?? pc.comp.pipelineRef) ? { pipelineRef: String(comp.pipelineRef ?? pc.comp.pipelineRef) } : {}) },
      });
    }
  }
  inheritInlineSections(segments, byId, notes);
  // WT-01 R02: a tee's branch stub and an olet carry their branch length (BRLEN) from the
  // file, and the stub takes the branch size; before, the stub had the run size and no BRLEN,
  // so the branch screen reported BRLEN_REQUIRED (or matched a wrong same-size tee).
  for (const s of segments) {
    const comp = byId.get(s.sourceComponentId); if (!comp) continue;
    const ctype = String(comp.type || '').toUpperCase(), g = comp.derived?.engineeringGeometry || {}, raw = comp.rawAttributes || {};
    const a = nodes.find((n) => n.id === s.startNodeId)?.p, b = nodes.find((n) => n.id === s.endNodeId)?.p;
    if (ctype === 'TEE') {
      const bp = points.get(comp.id)?.BP;
      if (!bp || !a || !b || (dist(a, bp) > TOL_MM && dist(b, bp) > TOL_MM)) continue;
      const brlen = Number(raw.BRANCH_LENGTH);
      if (brlen > 0) s.meta.brlen_mm = brlen;
      if (Number(g.branchOdMm) > 0) { s.meta.od_mm = Number(g.branchOdMm); s.meta.branchStub = true; }
      if (Number(g.branchWallThicknessMm) > 0) { s.meta.wall_mm = Number(g.branchWallThicknessMm); s.thickness = s.meta.wall_mm; }
    } else if (OLETS.has(ctype)) {
      const face = Number(g.equipmentJoint?.faceDistanceMm);
      const brlen = face > 0 ? face : a && b ? dist(a, b) : 0;
      if (brlen > 0) s.meta.brlen_mm = Math.round(brlen * 100) / 100;
    }
  }
  const pieceCounts=new Map();
  for(const s of segments)pieceCounts.set(s.sourceComponentId,(pieceCounts.get(s.sourceComponentId)??0)+1);
  const sourceNodes=new Map(nodes.map(n=>[n.id,n.p]));
  const processByComponent=new Map();
  for(const s of segments){
    const id=s.sourceComponentId;
    const component=byId.get(id);
    const result=uxmlStiffness(component,s,pieceCounts.get(id),dist(sourceNodes.get(s.startNodeId),sourceNodes.get(s.endNodeId)),topology.get(id));
    if(!processByComponent.has(id)){
      const parsed=uxmlProcessProperties(component,pieceCounts.get(id)===1,result?.value?.rigid,topology.get(id),graph.units);
      processByComponent.set(id,parsed.properties);
      if(parsed.bad.length)notes.text.push(id+': source process fields not applied: '+parsed.bad.join(', ')+'.');
    }
    Object.assign(s.meta,processByComponent.get(id));
    const taper=component.derived?.engineeringGeometry?.directedReducer;
    if(taper){
      const t=topology.get(component.id);
      const {outletOdMm:od,outletWallMm:wall}=taper;
      if(taper.version===1&&taper.source==='CAESAR_ACCDB'&&s.type==='REDUCER-CONCENTRIC'&&pieceCounts.get(component.id)===1&&
        taper.from===t?.i&&taper.to===t?.j&&['DECLARED','UNIQUE_MATCHING_DOWNSTREAM'].includes(taper.wallBasis)&&
        Number.isFinite(od)&&Number.isFinite(wall)&&wall>0&&od>2*wall){
        s.meta.sourceReducer={...taper,sourceId:s.id,startNode:s.startNodeId,endNode:s.endNodeId,
          inletOdMm:s.meta.od_mm,inletWallMm:s.meta.wall_mm,spanMm:dist(sourceNodes.get(s.startNodeId),sourceNodes.get(s.endNodeId))};
      }else notes.text.push(component.id+': invalid directed reducer; outlet section not applied.');
    }
    if(result?.value)s.meta.sourceStiffness=result.value;
    else if(result?.warning)notes.text.push(component.id+': '+result.warning);
  }
  bindOriginalPtsTeePorts(graph,segments,points,sourceNodes,notes);
  bindOriginalPtsReducers(graph,segments,points,sourceNodes,notes);
  bindOriginalPtsRigids(graph,segments,points,sourceNodes,notes);
  // WT-01 SP-08: a corner turned into a bend in the Sketcher (SKETCHER-BEND, written by
  // exportEditedUxml on the two pieces that meet there) reopens as an elbow node.
  const bendAt = [];
  for (const c of graph.components || []) {
    const raw = c.rawAttributes?.['SKETCHER-BEND'];
    if (raw == null || raw === '') continue;
    let list = null;
    try { list = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch { notes.text.push(c.id + ': SKETCHER-BEND is not valid JSON; ignored.'); continue; }
    for (const b of Array.isArray(list) ? list : []) {
      if (!Array.isArray(b?.point) || b.point.length !== 3 || !b.point.every(Number.isFinite)) continue;
      roleAt.push({ p: b.point, roles: ['bend-point'] });
      bendAt.push(b);
    }
  }
  for (const { p, roles } of roleAt) { const n = nodes.find((x) => dist(x.p, p) <= TOL_MM); if (n) roles.forEach((r) => n.roles.add(r)); }
  for (const b of bendAt) { const n = nodes.find((x) => dist(x.p, b.point) <= TOL_MM); if (n && b.radius_mm > 0) n.bendRadius_mm = b.radius_mm; }

  for(const elbow of overlaidElbows){
    if(elbow.process?.ptsElbow){
      const roles=anchorRoles.get(elbow.sourceId),ep1=roles?.get('EP1'),ep2=roles?.get('EP2');
      if(ep1?.length===1&&ep2?.length===1&&typeof ep1[0]==='string'&&typeof ep2[0]==='string'&&ep1[0]!==ep2[0])elbow.sourceTangentAnchors=[ep1[0],ep2[0]];
      const issue=sourcePtsElbowIssue(elbow.process,elbow.corner,elbow.tangents);
      if(issue)notes.text.push(elbow.sourceId+': '+issue+'; source member case requires review.');
      else if(elbow.process.ptsElbow.massBasis==='EXPLICIT_SOURCE_DRY_BODY')notes.text.push(elbow.sourceId+': original PTS dry elbow mass '+elbow.process.ptsElbow.dryMass_kg+' kg; applied in imported member process arc case, not the drawable corner.');
    }
    const n=explicitTopology?explicitNodes.get(elbow.sourceAt):nodes.find(x=>dist(x.p,elbow.corner)<=TOL_MM);
    if(explicitTopology&&!n)notes.text.push(elbow.sourceId+': referenced source node is not an endpoint of the route.');
    if(n)(n.uxmlElbows??=[]).push(elbow);
  }

  // 3. Supports on the nodes they cut.
  const supportExtras = {};
  const sourceRestraints = [];
  let springIndices;
  const v = String(verticalAxis).toLowerCase();
  const nodeOf = (s) => explicitTopology?explicitNodes.get(s.sourceAt):nodes.find((x) => dist(x.p, s.at) <= TOL_MM);
  // Only one support is kept at a point; the others there may hold the weight a guide does not.
  const supportsAt = new Map();
  for (const s of supportPoints) { const n = nodeOf(s); supportsAt.set(n, [...(supportsAt.get(n) ?? []), s]); }
  const othersAt = (s, n) => supportsAt.get(n).filter((o) => o !== s)
    .filter((o) => { const r = supportOf.get(o.c.id), held = uxmlSupport(o.c, r, null, v, readUxmlSupportEvidence(o.c, r).rows); return !(held.loneGuide || held.lineStopOnly) || held.mayCarry.length > 0; })
    .map((o) => o.c.name || o.c.id);
  for (const s of supportPoints) {
    const n = nodeOf(s);
    const record = supportOf.get(s.c.id), evidence = readUxmlSupportEvidence(s.c, record);
    const name = evidence.name;
    sourceRestraints.push({...evidence, nodeId: n?.id ?? null});
    if (n) (n.uxmlSupportRecords ??= []).push(evidence);
    if (evidence.invalid) notes.text.push(`Support ${name}: invalid ENGINEERING-RESTRAINTS retained for review.`);
    if (!n) { notes.text.push(`Support ${name} is not on the pipe; it was left out.`); continue; }
    for (const text of evidence.review ?? []) notes.text.push(`Support ${name}: ${text}.`);
    const privateIssue=ptsPrivateClearanceIssue(evidence);if(privateIssue)notes.text.push(`Support ${name}: HOLD · ${privateIssue}.`);
    if (n.support) { notes.text.push(`Supports ${n.support.name} and ${name} are at one point; ${n.support.name} was kept.`); continue; }
    // The certain host's pipe gives a guide or line stop its direction. Without one, the pipes at the
    // support must all run the same way; at a corner the direction is unknown, not the first pipe's.
    const own = evidence.hostId ? points.get(evidence.hostId) : null;
    const runs = pipePieces.filter((pc) => onPiece(s.at, pc.a, pc.b) !== null).map((pc) => [pc.a, pc.b]);
    const straight = runs.length > 0 && runs.every((r) => parallel(r, runs[0]));
    const run = own?.EP1 && own?.EP2 ? [own.EP1, own.EP2] : straight ? runs[0] : null;
    const axis = run ? mainAxis(...run) : null;
    const m = uxmlSupport(s.c, record, axis, v, evidence.rows);
    if (m.kind === 'GUIDE' && own && axis && runs.length > 1 && !straight)
      for (const k of 'xyz') if (k !== axis && (k !== v || axis === v)) m.flags[k] = true; else if (axis === v && k === v) m.flags[k] = false;
    if (m.stops && run && !alongAxis(run)) notes.text.push(`Support ${name}: its pipe runs at an angle; 3D Calc holds the nearest axis (${axis}) for the line stop.`);
    if (m.loneGuide) {
      const carriers = [...m.mayCarry, ...othersAt(s, n)];
      if (!carriers.length) m.flags[v] = false;
      if (axis !== v) carriers.length ? notes.weightGuides.push(`${name} (${carriers.join(', ')})`) : notes.loneGuides.push(name);
    }
    if (m.twoWayRest) notes.twoWayRests.push(name);
    if (m.levelGap) notes.levelGaps.push(name);
    const oneWay = evidence.contract ? evidence.rows.filter((r) => r.kind === 'RESTRAINT' && (r.unilateral || r.direction === 'CUSTOM')).map((r) => r.direction) : [];
    if (m.kind && oneWay.length) notes.text.push(`Support ${name}: its ${oneWay.join(', ')} hold is not assigned in 3D Calc (one-way or at an angle).`);
    // An explicitly hosted single spring only. No generic stiffness or
    // unreviewed preload is silently converted to a native fixed support.
    const exactSpringHost=m.kind==='SPRING'&&supportsAt.get(n)?.length===1&&
      Boolean(own?.EP1&&own?.EP2&&onPiece(s.at,own.EP1,own.EP2)!==null);
    if(exactSpringHost){
      springIndices??={anchors:new Map(graph.anchors.map(a=>[a.id,a])),segments:new Map(graph.segments.map(s=>[s.id,s]))};
      bindPtsGeneratedSpring(graph,s.c,record,evidence,true,springIndices);
    }
    const springLaw=exactSpringHost?verifiedSpringLaw(evidence,v.toUpperCase()):null;
    const springFields=springLaw?{spring_N_per_mm:springLaw.rate,spring_preload_N:springLaw.preload}:{};
    if (m.note&&!springLaw) notes.text.push(!m.kind && evidence.rows.length && m.sketcherType === 'free' ? `Support ${name}: ${evidence.rows.length} source restraint row(s) retained; no solver restraint assigned from those rows.` : m.note);
    // A uniquely declared original one-way global vertical rest can carry an
    // explicit friction coefficient. Positive friction requires the original
    // PTS reviewed ideal-rest mapping with an exact matching clearance.
    const sole=evidence.rows?.[0],attrs=s.c.rawAttributes??{};
    const privateClearance=attrs['PIPETOOLS-SUPPORT-CLEARANCES'];
    let reviewedIdealRest=false;
    if(typeof privateClearance==='string')try{
      const x=JSON.parse(privateClearance),row=x?.clearances?.[0];
      reviewedIdealRest=attrs['PIPETOOLS-SUPPORT-PRESET']==='REST'&&x?.mappedRest===true&&
        Object.keys(x).every(k=>['clearances','mappedRest'].includes(k))&&Array.isArray(x.clearances)&&x.clearances.length===1&&
        Boolean(own?.EP1&&own?.EP2&&onPiece(s.at,own.EP1,own.EP2)!==null)&&
        row?.role==='rest'&&row.axis==='Z'&&row.neg===sole?.gap&&row.pos==='free'&&
        Object.keys(row).every(k=>['role','axis','neg','pos'].includes(k));
    }catch{}
    const explicitRestFriction=evidence.contract===true&&!evidence.invalid&&!evidence.review?.length&&
      supportsAt.get(n)?.length===1&&evidence.rows.length===1&&
      !Object.hasOwn(attrs,'ENGINEERING-RESTRAINTS')&&m.kind==='REST'&&m.sketcherType==='support'&&
      String(record?.supportKind??attrs['SUPPORT-KIND']).toUpperCase()==='REST'&&
      sole.kind==='REST'&&sole.frame==='GLOBAL'&&sole.direction===v.toUpperCase()&&sole.unilateral===true&&
      Number.isFinite(sole.frictionCoefficient)&&sole.frictionCoefficient>=0&&sole.frictionCoefficient<=1&&
      (sole.frictionCoefficient===0&&privateClearance==null||reviewedIdealRest)&&Number.isFinite(sole.gap)&&sole.gap>=0&&sole.stiffness==null&&
      Object.keys(sole).every(k=>['kind','frame','direction','unilateral','gap','stiffness','frictionCoefficient'].includes(k));
    n.support = { name, ...m, ...springFields, ...(explicitRestFriction?{frictionFactor:sole.frictionCoefficient}:{}) };
    if (m.gap_mm !== null || explicitRestFriction || springLaw) supportExtras[n.id] = {
      ...(springLaw?{supportType:'spring',...springFields}:{}),
      ...(m.gap_mm!==null?{gap_mm:m.gap_mm}:{}),...(explicitRestFriction?{frictionFactor:sole.frictionCoefficient}:{})
    };
  }

  const canonicalNodes = nodes.map((n) => ({
    id: n.id, x: n.p[0], y: n.p[1], z: n.p[2],
    restraint: n.support?.restraint ?? 'FREE',
    meta: {
      sketcherType: n.support?.sketcherType ?? (n.roles.has('tee-origin') ? 'tee' : n.roles.has('centre-point') || n.roles.has('bend-point') ? 'elbow' : n.roles.has('olet-origin') ? 'olet' : 'free'),
      sourceRoles: [...n.roles],
      ...(explicitTopology ? {sourceTopology: 'uxml-source-node-ids/v1'} : {}),
      ...(n.bendRadius_mm ? { bendRadius_mm: n.bendRadius_mm } : {}),
      ...(n.uxmlElbows?{uxmlElbows:n.uxmlElbows}:{}),
      ...(n.uxmlSupportRecords ? {uxmlSupportRecords:n.uxmlSupportRecords} : {}),
      ...(n.support ? { sketcherSupport: { supportType: n.support.sketcherType, supportTag: n.support.name, restraint: n.support.lineStopOnly?{x:false,y:false,z:false,...n.support.flags}:n.support.flags, ...(n.support.gap_mm!==null?{gap_mm:n.support.gap_mm}:{}), ...(Number.isFinite(n.support.frictionFactor)?{frictionFactor:n.support.frictionFactor}:{}), ...(Number.isFinite(n.support.spring_N_per_mm)?{spring_N_per_mm:n.support.spring_N_per_mm,spring_preload_N:n.support.spring_preload_N}:{}) }, supportComponentUids: [n.support.name] } : {}),
    },
  }));
  const out = axes.warning ? [axes.warning] : [];
  const coordinateNote = reconciliationNote(graph.header?.accdbCoordinateReconciliation);
  if (coordinateNote) out.push(coordinateNote);
  const adjustedBends=graph.components.filter(c=>c.rawAttributes?.['ACCDB-BEND-RADIUS-BASIS']==='BOUNDED_SOURCE_TAKEOUT_ROUNDING');
  if(adjustedBends.length)out.push(`${adjustedBends.length} ACCDB bend radius adjustment(s) for rounded tangent lengths; nominal radii retained in the source. Review the geometry before stress analysis.`);
  if(explicitTopology)out.push('Explicit source node IDs used. Short spans and distinct nearby points were not merged.');
  if (notes.missingSchedule.size) out.push(`No schedule in the file for ${notes.missingSchedule.size} part(s); STD was used. Check the wall in Properties.`);
  if (notes.missingSize.size) out.push(`No pipe size found for ${notes.missingSize.size} part(s): ${[...notes.missingSize].slice(0, 5).join(', ')}.`);
  if (notes.overlaidElbows) out.push(`${notes.overlaidElbows} elbow(s) drawn over a pipe corner: tangent evidence retained separately from the straight route.`);
  for (const [type, n] of notes.unused) out.push(`${n} ${type} part(s) not used by 3D Calc.`);
  out.push(...notes.text);
  const listed = (names) => `${names.slice(0, 5).join(', ')}${names.length > 5 ? ', …' : ''}`;
  if (notes.loneGuides.length) out.push(`${notes.loneGuides.length} guide(s) have no rest in the file, so they hold the pipe sideways only and carry no weight: ${listed(notes.loneGuides)}. Tick Rest on them in the Sketcher if they should.`);
  if (notes.weightGuides.length) out.push(`${notes.weightGuides.length} guide(s) have no rest in the file but keep carrying weight, because something else there may hold it: ${listed(notes.weightGuides)}. Check them in the Sketcher.`);
  if (notes.twoWayRests.length) out.push(`${notes.twoWayRests.length} rest(s) hold the pipe both up and down in the file; a 3D Calc rest lets it lift: ${listed(notes.twoWayRests)}.`);
  if (notes.levelGaps.length) out.push(`${notes.levelGaps.length} support(s) have a gap sideways in the file; 3D Calc holds them without it: ${listed(notes.levelGaps)}.`);
  const geometry = {
    schemaVersion: 'canonical-geometry-v1', source: 'uxml', unit: 'mm', valid: true,
    nodes: canonicalNodes, segments, diagnostics: [],
    summary: { components: byId.size, nodeCount: canonicalNodes.length, segmentCount: segments.length, supports: canonicalNodes.filter((n) => n.restraint !== 'FREE').length },
  };
  return { geometry, supportExtras, sourceRestraints, axes, notes: out };
}

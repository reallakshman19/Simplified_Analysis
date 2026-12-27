/**
 * Long-radius elbow arcs for Load cases (PCD): step S6c of docs/PLAN_3D_ONE_TAB_2026-12-10.md.
 * The 3D Calc model draws every bend as a sharp corner. At each corner where exactly two pipes meet,
 * this puts in a B16.9 long-radius elbow: R = 1.5 x NPS (1.5 in for NPS 1/2). Both straight runs are
 * cut back by T = R tan(theta/2), and a circular arc joins the two cut points. PCD then meshes the arc
 * (5 degree pieces) and applies the elbow's flexibility.
 * - Flexibility k = 1.65/h, SIF i_i = 0.9/h^(2/3), i_o = 0.75/h^(2/3), h = t R / r^2 (ASME B31.3
 *   App D, not below 1), with t and r from the pipe's own wall and OD. The model's own SIF row for
 *   the leg (fittingData, as per leg) is used for i when it has one; k is always App D.
 * - Weight: the arc carries the weight of the two cut-back pieces (2T per length), spread along it,
 *   so the total weight is the model's, the same as every other method (a real 90 degree elbow is
 *   about (2 - pi/2) R shorter; that small difference is left out on purpose).
 * - A corner keeps its chord, with a note, when a support, a movement or a point mass sits on it,
 *   when the two pipes differ in size, when the OD is not a standard NPS, or when a leg is too short
 *   for the cut-backs at both its ends. Three or more pipes (a tee) keep the chord too.
 */
import {sourcePtsElbowIssue} from '../../core/geometry/adapters/uxmlProcess.js';
import {segmentMass} from './segmentMass.js';

const MM_PER_IN = 25.4;
const STRAIGHT_RAD = Math.PI / 180; // a turn under 1 degree is a straight run
const NPS_BY_OD_IN = [[0.84, 0.5], [1.05, 0.75], [1.315, 1], [1.66, 1.25], [1.9, 1.5], [2.375, 2], [2.875, 2.5], [3.5, 3], [4, 3.5], [4.5, 4], [5.563, 5], [6.625, 6], [8.625, 8], [10.75, 10], [12.75, 12]];
export const ELBOW_K_SOURCE = 'ASME B31.3 App D flexibility k = 1.65/h for an assumed B16.9 long-radius elbow';

const sub = (a, b) => a.map((v, i) => v - b[i]);
const add = (a, b) => a.map((v, i) => v + b[i]);
const mul = (a, s) => a.map((v) => v * s);
const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
const norm = (a) => Math.hypot(...a);
const unit = (a) => mul(a, 1 / norm(a));
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** NPS (in) for a standard pipe OD in mm, else null. NPS 14 and up: NPS = OD. */
export function npsOfOd(od_mm) {
  const d = Number(od_mm) / MM_PER_IN;
  if (d >= 13.9) return Math.abs(d - Math.round(d)) <= 0.02 ? Math.round(d) : null;
  return NPS_BY_OD_IN.find(([od]) => Math.abs(od - d) <= 0.01 * od)?.[1] ?? null;
}

/** B16.9 long-radius 90 elbow centre-to-end = bend radius, mm. */
export function longRadiusMm(nps) {
  if (!(nps > 0)) return null;
  return (nps >= 0.75 ? 1.5 * nps : nps === 0.5 ? 1.5 : null) * MM_PER_IN || null;
}

/** App D factors for a bend of radius R (mm) on this pipe. */
export function appDElbow(pipe, R) {
  const t = pipe.wall_mm, r = (pipe.od_mm - t) / 2, h = (t * R) / r ** 2;
  return { h, k: Math.max(1, 1.65 / h), i_i: Math.max(1, 0.9 / h ** (2 / 3)), i_o: Math.max(1, 0.75 / h ** (2 / 3)) };
}

/**
 * @param {object} geometry PCD geometry (nodes {id,x,y,z,meta}, straight PIPE segments with meta.pipe, massKg)
 * @param {object} options keep: Set of node ids that must stay corners; fitting: model fittingData by segment id
 * @returns {{geometry, corners: Map<string, string[]>, notes: string[]}} corners: corner id -> its two cut points
 */
export function elbowArcs(geometry, { keep = new Set(), fitting = {}, sourceElbows = null, useSourceProcess = true, installationF, preserveVerifiedSubMillimetreSpans = false } = {}) {
  const at = new Map(geometry.nodes.map((n) => [n.id, [n.x, n.y, n.z]]));
  const lengthOf = (s) => norm(sub(at.get(s.endNodeId), at.get(s.startNodeId)));
  const ends = new Map();
  for (const s of geometry.segments) for (const [id, far] of [[s.startNodeId, s.endNodeId], [s.endNodeId, s.startNodeId]]) ends.set(id, [...(ends.get(id) || []), { s, far }]);
  const notes = [], plan = [];
  for (const [c, list] of ends) {
    if (list.length !== 2 || list.some(({ s }) => s.meta.arc || s.type === 'RIGID')) continue;
    const p = at.get(c), [u1, u2] = list.map(({ far }) => unit(sub(at.get(far), p)));
    const theta = Math.PI - Math.acos(Math.max(-1, Math.min(1, dot(u1, u2))));
    if (theta < STRAIGHT_RAD) continue;
    const [a, b] = list.map((x) => x.s.meta.pipe);
    const [m1,m2]=list.map(({s})=>s.meta);
    const processMismatch=(m1.sourceProcess||m2.sourceProcess)&&[
      [m1.tOperate,m2.tOperate],[m1.pressure?.internalMPa,m2.pressure?.internalMPa],
      [m1.sourceCorrosionMm,m2.sourceCorrosionMm],[list[0].s.material,list[1].s.material],
    ].some(([x,y])=>x!==y);
    const source=sourceElbows?.get(c);
    const witness=source?.length===1?declaredElbow(source[0],p,u1,u2,theta,a,b,installationF,useSourceProcess):null;
    const nps = npsOfOd(a.od_mm), R = sourceElbows?witness?.radius:longRadiusMm(nps);
    let why = null;
    if (keep.has(c)) why = 'a support, a movement or a point mass sits on the corner';
    else if (Math.abs(a.od_mm - b.od_mm) > 0.01 || Math.abs(a.wall_mm - b.wall_mm) > 0.01) why = 'the two pipes differ in size';
    else if(sourceElbows&&!witness)why=source?.length?'the declared elbow tangents, section or process do not match this route':'there is no declared source elbow at this corner';
    else if(!witness&&processMismatch) why='the two members have different imported process inputs; the arc load cannot be assigned without its own source values';
    else if (!R) why = `OD ${a.od_mm} mm is not a standard NPS`;
    if (why) { notes.push(`Corner ${c}: ${why}, so it stays a sharp corner (chord).`); continue; }
    plan.push({ c, p, list, u1, u2, theta, R, T: R * Math.tan(theta / 2), witness });
  }
  const cut = new Map(), inferred = new Set();
  for (const k of plan) for (const { s } of k.list) {
    cut.set(s.id, (cut.get(s.id) || 0) + k.T);
    if(!k.witness)inferred.add(s.id);
  }
  const nodes = [...geometry.nodes], segs = new Map(geometry.segments.map((s) => [s.id, { ...s }])), corners = new Map(), arcs = [];
  const rate = new Map(geometry.segments.map((s) => [s.id, (Number(s.meta.massKg) || 0) / lengthOf(s)]));
  for (const k of plan) {
    // A declared tangent may leave a real sub-mm straight span. Do not use
    // the legacy drafting allowance to erase it; still reject overlap/coincidence.
    if (k.list.some(({ s }) => lengthOf(s)-cut.get(s.id) <= (inferred.has(s.id)?1:preserveVerifiedSubMillimetreSpans?1e-6:0.01))) { notes.push(`Corner ${k.c}: a leg is too short for the elbow, so it stays a sharp corner (chord).`); continue; }
    const [p1,p2]=k.witness?.tangents??[add(k.p,mul(k.u1,k.T)),add(k.p,mul(k.u2,k.T))];
    const ids = [`${k.c}~e1`, `${k.c}~e2`];
    [p1, p2].forEach(([x, y, z], j) => nodes.push({ id: ids[j], x, y, z, meta: { sketcherSupport: { restraint: {} }, massKg: 0 } }));
    k.list.forEach(({ s }, j) => { const g = segs.get(s.id); if (g.startNodeId === k.c) g.startNodeId = ids[j]; else g.endNodeId = ids[j]; });
    const center = add(k.p, mul(unit(add(k.u1, k.u2)), Math.hypot(k.R, k.T)));
    const normal = unit(cross(sub(p1, center), sub(p2, center)));
    const pipe = k.list[0].s.meta.pipe, f = appDElbow(pipe, k.R);
    const row = k.list.map(({ s }) => fitting[s.id]).find((r) => Math.max(Number(r?.i_i) || 1, Number(r?.i_o) || 1) > 1);
    const sif = row ? { i_i: Math.max(1, Number(row.i_i) || 1), i_o: Math.max(1, Number(row.i_o) || 1) } : { i_i: f.i_i, i_o: f.i_o };
    const deg = (k.theta * 180) / Math.PI;
    arcs.push({
      id: `${k.c}~elbow`, type: 'ELBOW', startNodeId: ids[0], endNodeId: ids[1],
      ...((k.witness?.material??k.list[0].s.material)?{material:k.witness?.material??k.list[0].s.material}:{}),
      meta: {
        ...k.list[0].s.meta, massKg: (rate.get(k.list[0].s.id) + rate.get(k.list[1].s.id)) * k.T,
        ...(k.witness?.meta??{}),
        arc: { centerMm: center, normal, sweepRad: k.theta },
        bendFactors: { method: 'B31_3_APP_D_LR_ELBOW', source: ELBOW_K_SOURCE, h: f.h, flexibilityInPlane: f.k, flexibilityOutOfPlane: f.k, sifInPlane: sif.i_i, sifOutOfPlane: sif.i_o },
        elbow: {
          corner: k.c, radius_mm: k.R, angle_deg: deg, k: f.k, ...sif,
          ...(row?{explicitSif:true}:{}),
          ...(k.witness?{sourceElbowId:k.witness.sourceId}:{}),
          ...(k.witness?.sourceTangentAnchors?{sourceTangentAnchors:k.witness.sourceTangentAnchors}:{}),
          ...(k.witness?.sourceBendEnds?{sourceBendEnds:k.witness.sourceBendEnds}:{}),
          ...(k.witness?.sourceSifChecked?{sourceSifChecked:true}:{}),
          ...(k.witness?.attachedSif?{attachedSif:k.witness.attachedSif}:{}),
          source: k.witness?'UXML tangent geometry; App D factors unless supplied in the fitting row':row ? 'B31.3 App D SIF from the model fitting data, on the elbow arc' : 'B31.3 App D SIF of an assumed B16.9 long-radius elbow, on the elbow arc',
          note: `${k.witness?k.witness.sourceId:'LR elbow'} R ${Math.round(k.R)} mm, ${deg.toFixed(0)}°, k = ${f.k.toFixed(2)}, i = ${sif.i_i.toFixed(2)} / ${sif.i_o.toFixed(2)}${row ? ' (model row)' : ''}`,
        },
      },
    });
    corners.set(k.c, ids);
  }
  // Each cut-back leg keeps its weight per length.
  const pos = new Map(nodes.map((n) => [n.id, [n.x, n.y, n.z]]));
  const segments = [...segs.values()].map((s) => ({ ...s, meta: { ...s.meta, massKg: rate.get(s.id) * norm(sub(pos.get(s.endNodeId), pos.get(s.startNodeId))) } }));
  const used = new Set([...segments, ...arcs].flatMap((s) => [s.startNodeId, s.endNodeId]));
  return { geometry: { ...geometry, nodes: nodes.filter((n) => used.has(n.id) || !corners.has(n.id)), segments: [...segments, ...arcs] }, corners, notes };
}

/** Recover a circular bend only when the source's two tangent points fit
 * the live, straight incoming and outgoing runs. No nearest-port conversion. */
function declaredElbow(source,corner,u1,u2,theta,a,b,installationF,useSourceProcess=true){
  const tol=0.01,angle=Math.tan(theta/2),pipe=source.pipe??{},p=source.process??{};
  if(!source.tangents?.every(t=>t?.length===3&&t.every(Number.isFinite))||
    !source.corner?.every(Number.isFinite)||norm(sub(source.corner,corner))>tol||
    !(pipe.od_mm>2*pipe.wall_mm&&pipe.wall_mm>0&&a.od_mm>0&&b.od_mm>0)||
    Math.abs(pipe.od_mm-a.od_mm)>tol||Math.abs(pipe.od_mm-b.od_mm)>tol||
    Math.abs(pipe.wall_mm-a.wall_mm)>tol||Math.abs(pipe.wall_mm-b.wall_mm)>tol||
    !(angle>0)||!Number.isFinite(angle))return null;
  if(useSourceProcess&&(!Number.isFinite(installationF)||!pipe.material||
    !Number.isFinite(p.temperature_C)||p.temperature_C<=-273.15||
    !Number.isFinite(p.pressure_MPa)||p.pressure_MPa<0))return null;
  const to=(t,v)=>{
    const delta=sub(t,corner),length=dot(delta,v);
    return length>tol&&norm(sub(delta,mul(v,length)))<=tol?length:null;
  };
  let [t1,t2]=source.tangents,T1=to(t1,u1),T2=to(t2,u2),sourceTangentAnchors=source.sourceTangentAnchors;
  if(T1===null||T2===null){[t1,t2]=[t2,t1];T1=to(t1,u1);T2=to(t2,u2);if(sourceTangentAnchors)sourceTangentAnchors=[...sourceTangentAnchors].reverse();}
  if(T1===null||T2===null||Math.abs(T1-T2)>tol)return null;
  const radius=(T1+T2)/(2*angle);
  if(!(radius>pipe.od_mm/2))return null;
  const geometry={radius,tangents:[t1,t2],sourceId:source.sourceId,...(sourceTangentAnchors?{sourceTangentAnchors}:{}),sourceBendEnds:source.sourceBendEnds,sourceSifChecked:source.sourceSifChecked,attachedSif:source.attachedSif};
  if(!useSourceProcess)return geometry;
  if(sourcePtsElbowIssue(p,source.corner,source.tangents))return null;
  // Explicit original PTS dry body mass replaces (not adds to) tube metal.
  // Fluid and insulation on the actual developed arc still apply once.
  const dry=p.ptsElbow?.massBasis==='EXPLICIT_SOURCE_DRY_BODY'?p.ptsElbow.dryMass_kg:null;
  const mass=segmentMass({type:dry==null?'PIPE':'ELBOW',...(dry==null?{}:{component:{weightIncludesBody:true,componentWeight_kg:dry}}),pipe:{...pipe,materialDensity_kg_m3:p.metalDensity_kg_m3},
    length_mm:radius*theta,contents:{fluidDensity_kg_m3:p.fluidDensity_kg_m3},
    insulation:{thickness_mm:p.insulation_mm,density_kg_m3:p.insulationDensity_kg_m3}});
  if(mass.incomplete)return null;
  return {...geometry,material:pipe.material,meta:{
    pipe,massKg:mass.knownMass_kg,...(dry==null?{}:{sourceElbowDryMass_kg:dry,sourceElbowMassBasis:'EXPLICIT_SOURCE_DRY_BODY',sourceElbowFluidMass_kg:mass.masses.fluidMass_kg,sourceElbowInsulationMass_kg:mass.masses.insulationMass_kg}),tOperate:p.temperature_C*9/5+32,tInstall:installationF,sourceProcess:p,
    pressure:{internalMPa:p.pressure_MPa,axialBasis:'CLOSED_END_EXTENSION'},
    sourceCorrosionMm:p.corrosion_mm,
  }};
}

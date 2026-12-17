/**
 * Result readers for Load cases (PCD) (pcdLoadCases.js): each support's six load parts and contact
 * state per case, and how each model node moves. Split out in S6c to keep files short.
 */
import { fromFrameMemberEnd } from '../../core/pcd/pcdApi.js';
import { cross, dot, norm, sub, unit } from '../view/vectorMath.js';

const AXES = ['X', 'Y', 'Z'];
const STATE_WORDS = { STICK: 'holding', NORMAL: 'holding', BEARING: 'holding', SLIP: 'sliding', SLIDE: 'sliding', OPEN: 'lifted off' };
const lower = (v) => String(v || '').toLowerCase();

/** One case's rows: each support's six parts, its contact state and how its point moves. */
export function caseRows(model, input, frame) {
  const { find } = input, r = frame.results;
  const share = new Map();
  for (const s of model.supports || []) share.set(find(s.nodeId), (share.get(find(s.nodeId)) || 0) + 1);
  return (model.supports || []).map((s) => {
    const id = find(s.nodeId), node = r.nodeResults[id], contact = r.contactResults?.[id];
    const contactSpec = input.baseSettings.nodeOverrides?.[id]?.contact;
    // WT-01 SP-06: a preset spring carries its installed load on top of its spring reaction.
    const vIndex = (input.acceleration || []).findIndex((a) => a !== 0), preload = input.preloadOf?.get(id) || 0;
    const parts = (node?.reaction || [0, 0, 0, 0, 0, 0]).map((x, i) => (x + (i === vIndex ? preload : 0)) / share.get(id) / (i < 3 ? 1 : 1000));
    const d = node?.displacement || [0, 0, 0];
    return {
      supportId: s.id, nodeId: s.nodeId, type: s.type,
      F_N: Object.fromEntries(AXES.map((a, i) => [a, parts[i]])), M_Nm: Object.fromEntries(AXES.map((a, i) => [a, parts[i + 3]])),
      state: contact ? STATE_WORDS[contact.mode] ?? STATE_WORDS[contact.state] ?? lower(contact.mode) : null,
      contactAxis: contact ? contact.axis ?? contactSpec?.axis ?? null : null,
      // PCD's solved directions include bearing or sticking DOFs when active. An open rest leaves other rigid DOFs held.
      fixedDofs: r.contactConverged !== false && Array.isArray(node?.fixed) ? [...node.fixed] : null,
      frictionLimit_N: contact ? contact.frictionLimitN / share.get(id) : null,
      gap_mm: contact ? contactSpec?.gapMm ?? null : null,
      clearance_mm: contact ? contact.clearanceMm : null,
      move_mm: Object.fromEntries(AXES.map((a, i) => [a, d[i]])),
    };
  });
}

/** How each model node moves (global axes; mm and rad). */
export function displacements(model, input, frame) {
  const out = {};
  for (const id of Object.keys(model.nodes || {})) {
    // A corner that became an elbow moves as the mean of its two cut points.
    const cut = input.corners.get(input.find(id))?.map((c) => frame.results.nodeResults[c]?.displacement);
    const d = frame.results.nodeResults[input.find(id)]?.displacement ?? (cut?.every(Boolean) ? cut[0].map((v, i) => (v + cut[1][i]) / 2) : null);
    if (d) out[id] = { dx_mm: d[0], dy_mm: d[1], dz_mm: d[2], rx_rad: d[3], ry_rad: d[4], rz_rad: d[5] };
  }
  return out;
}

/**
 * The largest axial force and bending moment along each listed member (N, N·mm), for the flange
 * check (S8a). Reads both PCD shapes: the frame's section recovery and the force method's stations.
 */
function rigidEndSections(results, geometry, id) {
  if (!geometry || !results.rigidResults?.[id]) return null;
  try {
    const start = fromFrameMemberEnd({ results }, geometry, id, 'START');
    const end = fromFrameMemberEnd({ results }, geometry, id, 'END');
    const axis = unit(sub(end.pointMm, start.pointMm));
    return axis && [start, end].map(port => ({
      axialN: dot(axis, port.forceN), bendingNmm: norm(cross(axis, port.momentNmm)), torsionNmm: dot(axis, port.momentNmm),
    }));
  } catch {
    return null;
  }
}

export function memberSections(results, ids = [], groups, geometry) {
  const out = {};
  for (const id of ids) {
    const parts = (groups?.get(id) ?? [id]).flatMap((piece) => results?.componentMesh?.[piece]?.children ?? [piece]);
    const recovered = parts.map((p) => results?.elementResults?.[p]?.sectionRecovery?.sections
      ?? results?.memberResults?.[p]?.stations ?? rigidEndSections(results, geometry, p));
    if (!recovered.length || recovered.some((stations) => !stations?.length)) continue;
    const at = recovered.flat();
    const most = (f) => Math.max(...at.map((s) => Math.abs(f(s))));
    const axial_N = most((s) => s.axialN), bending_Nmm = most((s) => s.bendingResultantNmm ?? s.bendingNmm), torsion_Nmm = most((s) => s.torsionNmm);
    if ([axial_N, bending_Nmm, torsion_Nmm].every(Number.isFinite)) out[id] = { axial_N, bending_Nmm, torsion_Nmm, stations: at.length };
  }
  return out;
}

/** The original flange can span several beam pieces after adding code-stress bend zones. */
export function flangeMemberGroups(codeSetup, ids) {
  const members = new Map(ids.map((id) => [id, []]));
  for (const [piece, { segmentId }] of Object.entries(codeSetup?.pieceOf ?? {})) members.get(segmentId)?.push(piece);
  return new Map([...members].filter(([, pieces]) => pieces.length));
}


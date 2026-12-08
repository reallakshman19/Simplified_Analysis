/**
 * Vessel nozzle check at 3D Calc anchors (step 4 of docs/PLAN_MERGE_3D_SOLVER_INTO_3D_CALC.md,
 * nozzle only; owner 2026-12-08). An anchor marked as a vessel nozzle gets:
 *   - the piping loads on the nozzle from the chosen method (per leg or lumped route);
 *   - the MIST shell shakedown screen the former 3D Solver used (mistShell), with those loads;
 *   - a comparison with the vendor's allowable nozzle loads, where given.
 *
 * Loads are magnitudes in global axes, then read in the nozzle's local axes (WRC 107 names):
 *   F_r radial (along the nozzle), V_L along the vessel axis, V_C circumferential;
 *   M_L moment in the vessel's longitudinal plane (vector circumferential),
 *   M_C moment in the circumferential plane (vector along the vessel axis), M_T torsion.
 * Screening only: signs are not tracked, and torsion from adjacent legs is not included.
 */
import designStress from '../../../calc-extended/db/design_stress.json' with { type: 'json' };
import pipeProps from '../../../calc-extended/db/pipe_properties.json' with { type: 'json' };
import { mistShell, vendorInteraction } from '../equipment/equipmentLoads.js';
import { toLumpedMaterial } from './calcMethods.js';

const AXES = ['X', 'Y', 'Z'];
const third = (a, b) => AXES.find((x) => x !== a && x !== b);
const num = (v) => (v === '' || v === null || v === undefined ? null : Number.isFinite(Number(v)) ? Number(v) : null);
const zero = () => ({ X: 0, Y: 0, Z: 0 });

export const NOZZLE_ALLOWABLE_KEYS = Object.freeze(['F_r', 'V_L', 'V_C', 'M_L', 'M_C', 'M_T']);

/** Main axis of a segment: its `axis`, or the largest coordinate difference of its end nodes. */
export function segmentAxis(seg, nodes) {
  if (AXES.includes(seg?.axis)) return seg.axis;
  const a = nodes?.[seg?.startNode]?.pos;
  const b = nodes?.[seg?.endNode]?.pos;
  if (!a || !b) return null;
  const d = [0, 1, 2].map((i) => Math.abs(b[i] - a[i]));
  return AXES[d.indexOf(Math.max(...d))];
}

const segmentsAt = (segments, id) => segments.filter((s) => s.startNode === id || s.endNode === id);
const otherEnd = (seg, id) => (seg.startNode === id ? seg.endNode : seg.startNode);

/**
 * Nozzle data of an anchor, completed with defaults: nozzle OD from the pipe at the anchor,
 * radial axis along that pipe, vessel axis Z (or X when the nozzle is vertical), allowable shell
 * stress from the 3D Solver's design-stress table for the pipe material.
 */
export function nozzleOf(nodeId, { nodes = {}, segments = [], params = {} } = {}) {
  const node = nodes[nodeId];
  if (node?.type !== 'anchor' || !node.nozzle) return null;
  const raw = node.nozzle;
  const seg = segmentsAt(segments, nodeId)[0];
  const pipeAxis = seg ? segmentAxis(seg, nodes) : null;
  const radialAxis = AXES.includes(raw.radialAxis) ? raw.radialAxis : (pipeAxis || 'X');
  const vesselAxisRaw = AXES.includes(raw.vesselAxis) ? raw.vesselAxis : 'Z';
  const vesselAxis = vesselAxisRaw === radialAxis ? (radialAxis === 'X' ? 'Y' : 'X') : vesselAxisRaw;
  const tableOD = pipeProps.find((r) => r.nominal_size === Number(seg?.nps ?? seg?.pipe?.nps))?.OD;
  const pipeOD = num(seg?.od_in) ?? (num(seg?.od_mm ?? seg?.pipe?.od_mm) ?? NaN) / 25.4;
  const tableStress = designStress.find((row) => row.material === toLumpedMaterial(seg?.material))?.f_psi ?? null;
  const allowables = Object.fromEntries(NOZZLE_ALLOWABLE_KEYS.map((k) => [k, num(raw.allowables?.[k])]).filter(([, v]) => v !== null && v > 0));
  return {
    nodeId,
    vesselOD_in: num(raw.vesselOD_in),
    vesselThk_in: num(raw.vesselThk_in),
    nozzleOD_in: num(raw.nozzleOD_in) ?? (Number.isFinite(pipeOD) ? pipeOD : num(tableOD)),
    radialAxis, vesselAxis, circAxis: third(radialAxis, vesselAxis),
    allowStress_psi: num(raw.allowStress_psi) ?? tableStress ?? num(params.Sh_psi),
    allowStressSource: num(raw.allowStress_psi) !== null ? 'INPUT' : tableStress !== null ? 'design_stress.json' : 'Sh',
    allowables,
  };
}

/**
 * Per leg: the leg at the anchor (axis A) gives the shear along each perpendicular axis P and
 * the moment about the third axis; the legs meeting its far end give the axial force along A
 * (the largest of their forces along A).
 */
export function perLegAnchorLoads(nodeId, { nodes = {}, segments = [], legResults = [] }) {
  const byId = new Map(legResults.map((l) => [l.legId, l]));
  const F = zero();
  const M = zero();
  const legIds = [];
  for (const seg of segmentsAt(segments, nodeId)) {
    const A = segmentAxis(seg, nodes);
    const leg = byId.get(seg.id);
    if (!A || !leg) continue;
    legIds.push(seg.id);
    for (const [P, c] of Object.entries(leg.components || {})) {
      F[P] += Math.abs(c.F_lbf);
      M[third(A, P)] += Math.abs(c.M_inlbf);
    }
    // Walk to the far end of this straight leg.
    let node = otherEnd(seg, nodeId);
    let prev = seg;
    for (let guard = 0; guard < segments.length; guard += 1) {
      const next = segmentsAt(segments, node).find((s) => s !== prev && leg.straightLegId && byId.get(s.id)?.straightLegId === leg.straightLegId);
      if (!next) break;
      prev = next;
      node = otherEnd(next, node);
    }
    const axial = segmentsAt(segments, node).filter((s) => s !== prev).map((s) => Math.abs(byId.get(s.id)?.components?.[A]?.F_lbf ?? 0));
    F[A] += Math.max(0, ...axial);
  }
  return { F_lbf: F, M_inlbf: M, legIds, basis: 'PER_LEG' };
}

/**
 * Lumped route: the force along each axis is the route force for that axis; for each axis P
 * across the anchor's pipe (axis A) the moment about the third axis is M = S·Z, the guided
 * cantilever moment behind the axis stress.
 */
export function lumpedAnchorLoads(nodeId, { nodes = {}, segments = [], lumped }) {
  const F = zero();
  const M = zero();
  const seg = segmentsAt(segments, nodeId)[0];
  const A = seg ? segmentAxis(seg, nodes) : null;
  const I = num(lumped?.meta?.I_eff);
  const OD = num(lumped?.meta?.OD);
  const Z = I && OD ? (2 * I) / OD : null;
  for (const P of AXES) {
    const axis = lumped?.axes?.[P];
    if (Number.isFinite(axis?.force)) F[P] = Math.abs(axis.force);
    if (A && P !== A && Z && Number.isFinite(axis?.stress)) M[third(A, P)] += Math.abs(axis.stress) * Z;
  }
  return { F_lbf: F, M_inlbf: M, legIds: seg ? [seg.id] : [], basis: 'LUMPED_ROUTE' };
}

/** Global loads → nozzle local loads (magnitudes). */
export function toNozzleLocal(loads, nozzle) {
  const { radialAxis: r, vesselAxis: l, circAxis: c } = nozzle;
  return {
    F_r: loads.F_lbf[r], V_L: loads.F_lbf[l], V_C: loads.F_lbf[c],
    M_L: loads.M_inlbf[c], M_C: loads.M_inlbf[l], M_T: loads.M_inlbf[r],
  };
}

/** MIST and vendor checks at one nozzle. */
export function checkNozzle(nozzle, loads) {
  const local = toNozzleLocal(loads, nozzle);
  const shell = mistShell({
    R: nozzle.vesselOD_in === null ? null : nozzle.vesselOD_in / 2, T: nozzle.vesselThk_in,
    r: nozzle.nozzleOD_in === null ? null : nozzle.nozzleOD_in / 2, f: nozzle.allowStress_psi,
    F_r: local.F_r, M_l: local.M_L, M_c: local.M_C,
  });
  const mistStatus = shell.interactionRatio === null ? 'NOT_QUALIFIED' : shell.interactionRatio <= 1 ? 'PASS' : 'FAIL';
  const given = Object.keys(nozzle.allowables);
  // vendorInteraction names: F_l = V_L, F_c = V_C, M_r = M_T, M_l = M_L, M_c = M_C.
  const rename = { F_r: 'F_r', V_L: 'F_l', V_C: 'F_c', M_T: 'M_r', M_L: 'M_l', M_C: 'M_c' };
  const vendor = given.length
    ? (() => {
      const values = Object.fromEntries(Object.entries(local).map(([k, v]) => [rename[k], v]));
      const allow = Object.fromEntries(given.map((k) => [rename[k], nozzle.allowables[k]]));
      const out = vendorInteraction(values, allow, 'max');
      const back = Object.fromEntries(Object.entries(rename).map(([k, v]) => [v, k]));
      return {
        ratio: out.ratio, ratios: Object.fromEntries(Object.entries(out.ratios).map(([k, v]) => [back[k], v])),
        compared: given, status: out.ratio === null ? 'NOT_QUALIFIED' : out.ratio <= 1 ? 'PASS' : 'FAIL',
      };
    })()
    : { ratio: null, ratios: {}, compared: [], status: 'NOT_GIVEN' };
  const status = mistStatus === 'FAIL' || vendor.status === 'FAIL' ? 'FAIL'
    : mistStatus === 'NOT_QUALIFIED' ? 'NOT_QUALIFIED' : 'PASS';
  return {
    nodeId: nozzle.nodeId, status, nozzle, loads, local,
    mist: { K: shell.K, stress_radial: shell.stress_radial, stress_long: shell.stress_long, stress_circ: shell.stress_circ, interactionRatio: shell.interactionRatio, status: mistStatus },
    vendor,
  };
}

/**
 * Nozzle checks for every anchor marked as a vessel nozzle. `legResults` for per leg, or
 * `lumped` (runLumpedMethodFor3DCalc result) for the lumped methods.
 */
export function runNozzleChecks({ nodes = {}, segments = [], params = {}, legResults = [], lumped = null } = {}) {
  const checks = [];
  const diagnostics = [];
  for (const nodeId of Object.keys(nodes)) {
    const nozzle = nozzleOf(nodeId, { nodes, segments, params });
    if (!nozzle) continue;
    if (lumped && !lumped.axes) {
      diagnostics.push({ severity: 'WARNING', code: 'NOZZLE_CHECK_NOT_RUN', message: `Nozzle ${nodeId}: not checked; the lumped route did not run.`, data: { nodeId } });
      continue;
    }
    const loads = lumped ? lumpedAnchorLoads(nodeId, { nodes, segments, lumped }) : perLegAnchorLoads(nodeId, { nodes, segments, legResults });
    const check = checkNozzle(nozzle, loads);
    checks.push(check);
    if (check.status === 'FAIL') {
      const parts = [check.mist.status === 'FAIL' ? `MIST ratio ${check.mist.interactionRatio.toFixed(2)}` : null, check.vendor.status === 'FAIL' ? `vendor ratio ${check.vendor.ratio.toFixed(2)}` : null].filter(Boolean);
      diagnostics.push({ severity: 'ERROR', code: 'NOZZLE_CHECK_FAIL', message: `Nozzle ${nodeId} exceeds: ${parts.join(', ')}.`, data: { nodeId } });
    } else if (check.status === 'NOT_QUALIFIED') {
      diagnostics.push({ severity: 'WARNING', code: 'NOZZLE_DATA_INCOMPLETE', message: `Nozzle ${nodeId}: vessel OD, vessel wall and nozzle OD are needed for the MIST check.`, data: { nodeId } });
    }
  }
  const status = !checks.length ? null : checks.some((c) => c.status === 'FAIL') ? 'FAIL'
    : checks.some((c) => c.status === 'NOT_QUALIFIED') ? 'NOT_QUALIFIED' : 'PASS';
  return { checks, diagnostics, status };
}

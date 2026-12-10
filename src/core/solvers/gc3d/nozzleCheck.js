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
 * Step S9a: a nozzle may carry a flange (nozzleFlange.js, the 3D Solver's Koves screen), and its
 * vendor comparison takes a combine rule and signed limits (nozzleVendor.js).
 * Step S9b: a nozzle may take typed loads in its local axes (loadsFrom 'TYPED'), as the 3D Solver
 * took its vendor nozzle loads for MIST and the flange; they replace the method's loads there.
 */
import designStress from '../../../calc-extended/db/design_stress.json' with { type: 'json' };
import pipeProps from '../../../calc-extended/db/pipe_properties.json' with { type: 'json' };
import { mistShell } from '../equipment/equipmentLoads.js';
import { NOZZLE_ALLOWABLE_KEYS, INTERACTION_METHODS, compareVendor } from './nozzleVendor.js';
import { nozzleFlangeOf, screenNozzleFlange } from './nozzleFlange.js';
import { toLumpedMaterial } from './calcMethods.js';
import { AXES, third, num, segmentAxis, segmentsAt, perLegAnchorLoads, lumpedAnchorLoads, frameAnchorLoads, toNozzleLocal } from './nozzleAnchorLoads.js';

export { segmentAxis, perLegAnchorLoads, lumpedAnchorLoads, frameAnchorLoads, toNozzleLocal } from './nozzleAnchorLoads.js';

export { NOZZLE_ALLOWABLE_KEYS, INTERACTION_METHODS, INTERACTION_LABELS } from './nozzleVendor.js';
export { NOZZLE_FLANGE_LOADS, NOZZLE_FLANGE_LOAD_LABELS } from './nozzleFlange.js';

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
  const limits = (map) => Object.fromEntries(NOZZLE_ALLOWABLE_KEYS.map((k) => [k, num(map?.[k])]).filter(([, v]) => v !== null && v > 0));
  const allowables = limits(raw.allowables);
  return {
    nodeId,
    vesselOD_in: num(raw.vesselOD_in),
    vesselThk_in: num(raw.vesselThk_in),
    nozzleOD_in: num(raw.nozzleOD_in) ?? (Number.isFinite(pipeOD) ? pipeOD : num(tableOD)),
    radialAxis, vesselAxis, circAxis: third(radialAxis, vesselAxis),
    allowStress_psi: num(raw.allowStress_psi) ?? tableStress ?? num(params.Sh_psi),
    allowStressSource: num(raw.allowStress_psi) !== null ? 'INPUT' : tableStress !== null ? 'design_stress.json' : 'Sh',
    allowables,
    allowablesNegative: limits(raw.allowablesNegative),
    interaction: INTERACTION_METHODS.includes(raw.interaction) ? raw.interaction : 'max',
    flange: nozzleFlangeOf(raw.flange),
    typedLoads: raw.loadsFrom === 'TYPED' ? Object.fromEntries(NOZZLE_ALLOWABLE_KEYS.map((k) => [k, num(raw.typedLoads?.[k]) ?? 0])) : null,
    pipe: { nps: seg?.nps ?? seg?.pipe?.nps ?? null, material: seg?.material ?? '' },
  };
}

/** MIST, vendor and (when the nozzle has one) flange checks at one nozzle. */
export function checkNozzle(nozzle, loads, { temperature_F = null, pressure_psi = null } = {}) {
  const typed = loads.basis === 'TYPED' ? loads.typed : null;
  const local = typed ? Object.fromEntries(Object.entries(typed).map(([k, v]) => [k, Math.abs(v)])) : toNozzleLocal(loads, nozzle);
  const signedLocal = typed || (loads.signed ? toNozzleLocal(loads.signed, nozzle) : null);
  const shell = mistShell({
    R: nozzle.vesselOD_in === null ? null : nozzle.vesselOD_in / 2, T: nozzle.vesselThk_in,
    r: nozzle.nozzleOD_in === null ? null : nozzle.nozzleOD_in / 2, f: nozzle.allowStress_psi,
    F_r: local.F_r, M_l: local.M_L, M_c: local.M_C,
  });
  const mistStatus = shell.interactionRatio === null ? 'NOT_QUALIFIED' : shell.interactionRatio <= 1 ? 'PASS' : 'FAIL';
  const vendor = compareVendor(nozzle, local, signedLocal);
  const flange = nozzle.flange ? screenNozzleFlange(nozzle.flange, { local, seg: nozzle.pipe, temperature_F, pressure_psi }) : null;
  const status = mistStatus === 'FAIL' || vendor.status === 'FAIL' || flange?.status === 'EXCEEDS' ? 'FAIL'
    : mistStatus === 'NOT_QUALIFIED' ? 'NOT_QUALIFIED' : 'PASS';
  return {
    nodeId: nozzle.nodeId, status, nozzle, loads, local,
    mist: { K: shell.K, stress_radial: shell.stress_radial, stress_long: shell.stress_long, stress_circ: shell.stress_circ, interactionRatio: shell.interactionRatio, status: mistStatus },
    vendor,
    ...(flange ? { flange } : {}),
  };
}

/**
 * Nozzle checks for every anchor marked as a vessel nozzle. `legResults` for per leg, or
 * `lumped` (runLumpedMethodFor3DCalc result) for the lumped methods. With `frame` (step S3b),
 * the loads come from the PCD frame's operating case instead: { pending: true } while it runs,
 * then the solveNozzleFrameLoads result.
 */
export function runNozzleChecks({ nodes = {}, segments = [], params = {}, legResults = [], lumped = null, frame = null, flangePressure_psi = null } = {}) {
  const checks = [];
  const diagnostics = [];
  let pending = false;
  for (const nodeId of Object.keys(nodes)) {
    const nozzle = nozzleOf(nodeId, { nodes, segments, params });
    if (!nozzle) continue;
    const typed = nozzle.typedLoads ? { basis: 'TYPED', typed: nozzle.typedLoads } : null;
    if (!typed && frame?.pending) {
      pending = true;
      diagnostics.push({ severity: 'INFO', code: 'NOZZLE_LOADS_RUNNING', message: `Nozzle ${nodeId}: the frame loads are running; the check appears when they end.`, data: { nodeId } });
      continue;
    }
    if (!typed && frame && !frameAnchorLoads(nodeId, frame)) {
      diagnostics.push({ severity: 'WARNING', code: 'NOZZLE_CHECK_NOT_RUN', message: `Nozzle ${nodeId}: not checked; ${frame.message || 'the frame gave no load at this anchor.'}`, data: { nodeId } });
      continue;
    }
    if (!typed && lumped && !lumped.axes) {
      diagnostics.push({ severity: 'WARNING', code: 'NOZZLE_CHECK_NOT_RUN', message: `Nozzle ${nodeId}: not checked; the lumped route did not run.`, data: { nodeId } });
      continue;
    }
    const loads = typed || (frame ? frameAnchorLoads(nodeId, frame) : lumped ? lumpedAnchorLoads(nodeId, { nodes, segments, lumped }) : perLegAnchorLoads(nodeId, { nodes, segments, legResults }));
    const check = checkNozzle(nozzle, loads, { temperature_F: num(params.designTemp_F), pressure_psi: flangePressure_psi });
    checks.push(check);
    if (check.status === 'FAIL') {
      const parts = [check.mist.status === 'FAIL' ? `MIST ratio ${check.mist.interactionRatio.toFixed(2)}` : null, check.vendor.status === 'FAIL' ? `vendor ratio ${check.vendor.ratio.toFixed(2)}` : null,
        check.flange?.status === 'EXCEEDS' ? (check.flange.ratio > 1 ? `flange Koves ratio ${check.flange.ratio.toFixed(2)}` : `flange pressure ${check.flange.pressure_psi} psi over its ${check.flange.rating_psi} psi rating`) : null].filter(Boolean);
      diagnostics.push({ severity: 'ERROR', code: 'NOZZLE_CHECK_FAIL', message: `Nozzle ${nodeId} exceeds: ${parts.join(', ')}.`, data: { nodeId } });
    } else if (check.status === 'NOT_QUALIFIED') {
      diagnostics.push({ severity: 'WARNING', code: 'NOZZLE_DATA_INCOMPLETE', message: `Nozzle ${nodeId}: vessel OD, vessel wall and nozzle OD are needed for the MIST check.`, data: { nodeId } });
    }
    if (check.flange?.status === 'NEEDS_INPUT') {
      diagnostics.push({ severity: 'WARNING', code: 'NOZZLE_FLANGE_NEEDS_INPUT', message: `Nozzle ${nodeId} flange not screened: ${check.flange.missing.join('; ')}.`, data: { nodeId } });
    }
  }
  const status = !checks.length ? null : checks.some((c) => c.status === 'FAIL') ? 'FAIL'
    : checks.some((c) => c.status === 'NOT_QUALIFIED') ? 'NOT_QUALIFIED' : 'PASS';
  return { checks, diagnostics, status, ...(pending ? { pending } : {}) };
}

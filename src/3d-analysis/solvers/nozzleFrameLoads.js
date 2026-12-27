/**
 * Anchor loads for the nozzle check from PCD's spatial frame (step S3b, nozzle part, of
 * docs/PLAN_3D_ONE_TAB_2026-12-10.md). It runs in the 3D Calc worker (run/tasks.js).
 *
 * Two linear solves on the same frame as the weight case (frameSupportLoads.js builds it, with
 * the same guards: an anchor holds six directions, every segment carries its own mass):
 * - operating: weight + heat + imposed anchor movement (this is what the nozzle check uses);
 * - heat: heat + imposed anchor movement only (to compare with per leg, which is heat only).
 * Heat uses the 3D Calc inputs, the same as per leg: strain = alpha × deltaT, E = E_psi (Ea, S5a).
 * `hot` is the operating load with its heat part × Em/Ea (B31.3 319.5.1); the check uses `operating`.
 * Loads are what the pipe puts on each anchor (minus the support reaction): signed, global axes.
 */
import { runPcdSolver } from '../../core/pcd/pcdApi.js';
import { frameInput, invalidSpringMessage } from './frameSupportLoads.js';
import { memberSections } from './pcdLoadCaseRows.js';
import { hotReaction } from '../model/materialBasis.js';

export const NOZZLE_FRAME_METHOD_ID = 'NZ-F-PCD-SPATIAL-FRAME-OPERATING';
const PSI_TO_MPA = 0.006894757293168;
const MM_PER_IN = 25.4;
const LBF_PER_N = 1 / 4.4482216152605;
const INLBF_PER_NMM = 1 / 112.98482933;
const AXES = ['X', 'Y', 'Z'];

function solveCase(geometry, settings) {
  const run = runPcdSolver('spatial-frame-3d', { geometry, settings });
  const nodeResults = run.results?.nodeResults;
  return { solved: run.status !== 'UNDEFINED' && Boolean(nodeResults), nodeResults: nodeResults || {}, results: run.results, warnings: run.warnings || [] };
}

/** The load the pipe puts on one anchor, from its 6-part reaction (N, N·mm). */
export function loadOnAnchor(reaction) {
  const on = reaction.map((v) => -v);
  return {
    F_N: Object.fromEntries(AXES.map((a, i) => [a, on[i]])),
    M_Nm: Object.fromEntries(AXES.map((a, i) => [a, on[i + 3] / 1000])),
    F_lbf: Object.fromEntries(AXES.map((a, i) => [a, on[i] * LBF_PER_N])),
    M_inlbf: Object.fromEntries(AXES.map((a, i) => [a, on[i + 3] * INLBF_PER_NMM])),
  };
}

/**
 * @param {object} model 3D Calc model contract (mm)
 * @param {object} options verticalAxis; params {E_psi, alpha_in_in_F, deltaT_F}; movements_in {nodeId: {x, y, z}} in inches
 */
export function solveNozzleFrameLoads(model = {}, { verticalAxis = 'Z', params = {}, movements_in = {}, flangeIds = null } = {}) {
  const E_MPa = Number(params.E_psi) * PSI_TO_MPA;
  const thermalStrain = Number(params.alpha_in_in_F) * Number(params.deltaT_F);
  const out = { methodId: NOZZLE_FRAME_METHOD_ID, status: 'UNDEFINED', E_MPa, thermalStrain, anchors: {}, message: null };
  const { geometry, acceleration, find, missingSection, invalidSprings } = frameInput(model, verticalAxis);
  if (invalidSprings.length) return {...out,message:invalidSpringMessage(invalidSprings)};
  if (missingSection.length) return { ...out, message: `${missingSection.length} segment(s) have no pipe size, so the frame cannot be built.` };
  if (!(E_MPa > 0) || !Number.isFinite(thermalStrain)) return { ...out, message: 'E, the expansion rate or the temperature change is missing.' };

  const nodeOverrides = {};
  for (const [id, move] of Object.entries(movements_in)) {
    const movement = Object.fromEntries(['x', 'y', 'z'].filter((a) => Number(move?.[a])).map((a) => [a, Number(move[a]) * MM_PER_IN]));
    if (Object.keys(movement).length) nodeOverrides[find(id)] = { movement };
  }
  const base = { modulusMPa: E_MPa, thermalStrain, thermalEnabled: true, fluidDensityKgM3: 0, insulationMm: 0, linearSolver: 'auto', nodeOverrides };
  const operating = solveCase(geometry, { ...base, accelerationMmS2: acceleration });
  const heat = solveCase(geometry, { ...base, accelerationMmS2: [0, 0, 0] });
  if (!operating.solved || !heat.solved) return { ...out, message: `The frame could not be solved: ${[...operating.warnings, ...heat.warnings].at(-1) ?? 'no result'}` };

  for (const s of model.supports || []) {
    if (String(s.type || '').toLowerCase() !== 'anchor') continue;
    const id = find(s.nodeId);
    const all = operating.nodeResults[id].reaction, hot = heat.nodeResults[id].reaction;
    out.anchors[s.nodeId] = { operating: loadOnAnchor(all), heat: loadOnAnchor(hot),
      ...(params.hotModulusRatio ? { hot: loadOnAnchor(hotReaction(all.map((v, i) => v - hot[i]), all, params.hotModulusRatio)) } : {}) };
  }
  if (flangeIds) out.sections = { OPE: memberSections(operating.results, flangeIds, undefined, geometry) }; // S8a flange check
  return { ...out, status: 'CALCULATED', ...(params.hotModulusRatio ? { hotModulusRatio: params.hotModulusRatio } : {}), warnings: [...new Set(operating.warnings)] };
}

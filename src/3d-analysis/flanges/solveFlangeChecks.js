/**
 * The flange check run (step S8a of docs/PLAN_3D_ONE_TAB_2026-12-10.md), in the worker
 * (run/tasks.js 'pcd-flange-check'): solve the chosen PCD solver with the flange members listed,
 * load PCD's gasket and flange rows, then check each flange (flangeCheck.js).
 */
import { flangeScreen, resolveFlangePressureBasis, loadPcdFlangeCatalog } from '../../core/pcd/pcdApi.js';
import { solvePcdLoadCases } from '../solvers/pcdLoadCases.js';
import { solvePcdFlexibility } from '../solvers/pcdFlexibility.js';
import { solveNozzleFrameLoads } from '../solvers/nozzleFrameLoads.js';
import { checkFlanges, isFlange } from './flangeCheck.js';

const MPA_PER_PSI = 0.006894757293168;

/**
 * @param {object} model 3D Calc model contract (mm), weight defaults already applied
 * @param {object} options settings (model/flangeCheck.js); defaultClass; temperature_F; pressure_MPa;
 *   and the solver options: verticalAxis, params, movements_in, occasional, elbows
 */
export async function solveFlangeChecks(model = {}, { settings = {}, defaultClass = 150, temperature_F = null, pressure_MPa = 0, loadCaseRun, ...solve } = {}) {
  const flangeIds = (model.segments || []).filter(isFlange).map((s) => s.id);
  if (!flangeIds.length) return { status: 'NONE', rows: [] };
  const basis = settings.basis || 'LOAD_CASES_PCD';
  let run, sections;
  if (basis === 'FRAME_PCD') {
    run = solveNozzleFrameLoads(model, { ...solve, flangeIds });
    sections = run.sections;
  } else {
    const options = { ...solve, pressure_MPa, code: null, flangeIds };
    run = basis === 'FLEX_PCD' ? solvePcdFlexibility(model, { ...options, compare: false }) : loadCaseRun ?? solvePcdLoadCases(model, options);
    sections = Object.fromEntries(run.cases.map((c) => [c.id, c.contactConverged === false ? null : c.sections]));
  }
  if (run.status === 'UNDEFINED') return { status: 'UNDEFINED', basis, rows: [], message: run.message };
  const catalog = await loadPcdFlangeCatalog();
  const out = checkFlanges(model, { sections, pressure_psi: pressure_MPa / MPA_PER_PSI, temperature_F, settings, defaultClass, catalog, screen: flangeScreen, resolveRating: resolveFlangePressureBasis });
  return { ...out, basis };
}

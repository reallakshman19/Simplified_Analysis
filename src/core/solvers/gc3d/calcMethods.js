/**
 * 3D Calc calculation methods, side by side (step 2 of docs/PLAN_MERGE_3D_SOLVER_INTO_3D_CALC.md).
 *
 * - Per leg (GC3D): every straight leg between direction changes is a guided cantilever.
 * - Lumped route (Guided Cantilever + MIST) and Lumped route (2D Bundle, friction): the former
 *   Pipe Solver › 3D Solver engine (runExtendedSolver), unchanged, fed from the 3D Calc model.
 *
 * Owner decisions (2026-12-07): keep both force conventions, 12EI (guided) by default; 3D Calc
 * opens on the per-leg method.
 */
import { PIPE_SECTIONS_IN as pipeProps } from '../../pcd/pipeCatalog.js';
import { runExtendedSolver } from '../../../calc-extended/solver/ExtendedSolver.js';
import { gc3dToLumpedRoute } from './lumpedRouteAdapter.js';
import { anchorMovement } from './expansionRules.js';

export const CALC_METHODS = Object.freeze([
  {
    id: 'PER_LEG', label: 'Per leg (GC3D)', short: 'GC3D',
    note: 'Each straight leg between direction changes is a guided cantilever; node stresses combine by SRSS. Any network: tees, several anchors.',
  },
  {
    id: 'LUMPED_GUIDED_CANTILEVER', label: 'Lumped route (Guided Cantilever)', short: 'Lumped GC', methodology: 'GUIDED_CANTILEVER',
    note: 'Former Pipe Solver 3D Solver: one route, two anchors; per axis, the net anchor-to-anchor growth is taken by the sum of the perpendicular runs.',
  },
  {
    id: 'LUMPED_2D_BUNDLE', label: 'Lumped route (2D Bundle, friction)', short: 'Lumped 2D Bundle', methodology: '2D_BUNDLE',
    note: 'As the lumped guided cantilever, with the force raised by (1 + friction factor) for a bundle on sleepers.',
  },
  {
    // Owner, 2026-12-11: the solver stress is a Stress method, not only a support-load option.
    id: 'CODE_PCD', label: 'B31.3 code stress (Load cases, PCD)', short: 'B31.3 (PCD)', codeStress: true,
    note: 'PCD solves SUS, OPE and EXP (and OCC when set) as a 3D frame with rests that lift off and friction, then B31.3: S_L vs Sh, S_E vs S_A, OCC vs 1.33 Sh. Ratios need a source on the allowables card. The per-leg screen still runs underneath for the nozzle check.',
  },
]);
export const DEFAULT_CALC_METHOD = 'PER_LEG';
export const isLumpedMethod = (id) => Boolean(CALC_METHODS.find((m) => m.id === id)?.methodology);
/** The Stress method that takes its stresses from the PCD load-case solve. */
export const isCodeStressMethod = (id) => Boolean(CALC_METHODS.find((m) => m.id === id)?.codeStress);

export const FORCE_CONVENTIONS = Object.freeze([
  { id: '12EI', label: '12EI (guided)', note: 'Guided cantilever: F = 12EIΔ/L³, consistent with the bending stress 3EDΔ/L².' },
  { id: '3EI', label: '3EI (Pipe Solver legacy)', note: 'Free cantilever force F = 3EIΔ/L³, as the former 3D Solver reported it: ¼ of the guided force. Stress is unchanged.' },
]);
export const DEFAULT_FORCE_CONVENTION = '12EI';

/** Short drops are ignored by default in the lumped methods (as the 3D Solver did) and counted in per leg. */
export const defaultIgnoreShortDrops = (methodId) => isLumpedMethod(methodId);

/** Per-leg results are 12EI; the 3EI convention reports ¼ of the force. Moments and stresses are unchanged. */
export function applyForceConventionToLegs(legResults = [], convention = DEFAULT_FORCE_CONVENTION) {
  if (convention !== '3EI') return legResults;
  return legResults.map((leg) => ({
    ...leg, F_lbf: leg.F_lbf / 4, forceConvention: '3EI',
    ...(leg.components ? { components: Object.fromEntries(Object.entries(leg.components).map(([axis, c]) => [axis, { ...c, F_lbf: c.F_lbf / 4 }])) } : {}),
  }));
}

/** Lumped-route results are 3EI; the 12EI convention reports 4 × the force. Stresses are unchanged. */
export function applyForceConventionToLumped(result, convention = DEFAULT_FORCE_CONVENTION) {
  if (!result?.axes || convention !== '12EI') return result;
  const axes = Object.fromEntries(Object.entries(result.axes).map(([axis, value]) => [
    axis, { ...value, force: Number.isFinite(value.force) ? value.force * 4 : value.force },
  ]));
  return { ...result, axes, meta: { ...result.meta, forceConvention: '12EI' } };
}

// 3D Calc material names → the lumped-route material tables (Config & DB).
export function toLumpedMaterial(material) {
  const text = String(material ?? '').toLowerCase();
  if (/austenitic|stainless|tp3\d\d|a312|a358|a403/.test(text)) return 'Austenitic Stainless Steel 18 Cr 8 Ni';
  if (/carbon|a106|a53\b|a53-|api 5l|a333|a234|a105/.test(text)) return 'Carbon Steel';
  return String(material ?? '');
}

// NPS and schedule from the segment, or from its OD and wall against the pipe table. The catalog's
// metric OD is rounded (NPS 24 is 610 mm, not 609.6), hence 0.02 in.
function pipeOf(seg) {
  const nps = Number(seg.nps ?? seg.pipe?.nps);
  const schedule = String(seg.schedule ?? seg.pipe?.schedule ?? '').trim();
  if (Number.isFinite(nps) && nps > 0 && schedule) return { pipeSize: nps, schedule };
  const od = Number(seg.od_in ?? (seg.od_mm ?? seg.pipe?.od_mm) / 25.4);
  const wt = Number(seg.wt_in ?? (seg.wall_mm ?? seg.pipe?.wall_mm) / 25.4);
  const row = pipeProps.find((r) => Math.abs(r.OD - od) < 0.02 && Math.abs(r.t - wt) < 0.005);
  return row ? { pipeSize: row.nominal_size, schedule: row.schedule } : { pipeSize: Number.isFinite(nps) ? nps : null, schedule: schedule || null };
}

/**
 * Lumped-route settings from the 3D Calc model and parameters. The lumped methods take one
 * pipe size, schedule and material for the whole route.
 */
export function lumpedSettingsFrom3DCalc({ segments = [], params = {}, methodId, frictionFactor = 0.3, ignoreShortDrops = true, shortDropLimit_ft = 3 }) {
  const methodology = CALC_METHODS.find((m) => m.id === methodId)?.methodology;
  if (!methodology) return { ok: false, code: 'LUMPED_ROUTE_METHOD_UNKNOWN', message: `Unknown lumped-route method "${methodId}".` };
  const pipes = segments.map((seg) => ({ ...pipeOf(seg), material: toLumpedMaterial(seg.material) }));
  const keys = new Set(pipes.map((p) => `${p.pipeSize}|${p.schedule}|${p.material}`));
  if (keys.size > 1) {
    return { ok: false, code: 'LUMPED_ROUTE_MIXED_PIPE', message: 'The lumped-route method takes one pipe size, schedule and material for the whole route; this model mixes them. Use the per-leg method.' };
  }
  const [pipe = {}] = pipes;
  return {
    ok: true,
    settings: {
      material: pipe.material, pipeSize: pipe.pipeSize, schedule: pipe.schedule,
      tInstall: params.installTemp_F, tOperate: params.designTemp_F,
      corrosionAllowance: params.corrosionAllowance_in ?? 0, millTolerance: params.millTolerance_pct ?? 0,
      frictionFactor, maxStress: params.Sa_psi,
      // The nozzle check runs in 3D Calc at anchors marked as vessel nozzles (nozzleCheck.js);
      // the flange checks are not run here yet.
      vessel: { flangeCheckApplicable: false },
      shortDropLimit_ft: ignoreShortDrops ? shortDropLimit_ft : 0,
      methodology,
    },
  };
}


/**
 * Run a lumped-route method on the 3D Calc model. Status is the pipe stress check per axis;
 * the nozzle check runs separately (nozzleCheck.js); the flange checks are not run yet.
 */
export function runLumpedMethodFor3DCalc(model, { params, methodId, forceConvention = DEFAULT_FORCE_CONVENTION, frictionFactor, ignoreShortDrops, shortDropLimit_ft } = {}) {
  const built = lumpedSettingsFrom3DCalc({ segments: model?.segments, params, methodId, frictionFactor, ignoreShortDrops, shortDropLimit_ft });
  if (!built.ok) return { status: 'NOT_QUALIFIED', diagnostics: [{ severity: 'ERROR', code: built.code, message: built.message }] };
  const bridged = gc3dToLumpedRoute(model, built.settings);
  if (!bridged.ok) return { status: 'NOT_QUALIFIED', diagnostics: [{ severity: 'ERROR', code: bridged.code, message: bridged.message }] };
  let raw = runExtendedSolver(bridged.payload);
  if (!raw.axes) return { ...raw, diagnostics: raw.diagnostics || [] };

  // Imposed anchor movement (step 3). The 3D Solver takes delta = |net|·e + boundary; the pipe
  // must absorb |net·e + m1 − m2| (free growth from anchor 1 to 2, less how far anchor 2 moved
  // relative to anchor 1), so boundary = that − |net|·e. e comes from the first run.
  const { anchor1, anchor2 } = bridged.payload.anchors;
  const m1 = anchorMovement(model.nodes[anchor1]);
  const m2 = anchorMovement(model.nodes[anchor2]);
  let anchorMovementTrace = null;
  if (['X', 'Y', 'Z'].some((axis) => m1[axis] !== 0 || m2[axis] !== 0)) {
    const at = (id) => bridged.payload.nodes.find((n) => n.id === id);
    const [p1, p2] = [at(anchor1), at(anchor2)];
    const net = { X: p2.x - p1.x, Y: p2.y - p1.y, Z: p2.z - p1.z };
    const e = raw.meta.e;
    const boundary = Object.fromEntries(['X', 'Y', 'Z'].map((axis) => [axis, Math.abs(net[axis] * e + m1[axis] - m2[axis]) - Math.abs(net[axis]) * e]));
    raw = runExtendedSolver({ ...bridged.payload, boundaryMovement: { x: boundary.X, y: boundary.Y, z: boundary.Z } });
    if (!raw.axes) return { ...raw, diagnostics: raw.diagnostics || [] };
    anchorMovementTrace = { anchor1, anchor2, movement1_in: m1, movement2_in: m2, boundaryMovement_in: boundary };
  }
  const result = applyForceConventionToLumped({ ...raw, meta: { ...raw.meta, forceConvention: '3EI' } }, forceConvention);
  const axisStatuses = ['X', 'Y', 'Z'].map((axis) => result.axes[axis]?.status);
  const status = axisStatuses.includes('FAIL') ? 'FAILED'
    : axisStatuses.every((s) => s === 'PASS') ? 'PASSED' : 'NOT_QUALIFIED';
  const diagnostics = [
    ...(raw.diagnostics || []).filter((d) => !/MIST|FLANGE|NOZZLE|VESSEL/i.test(d.code || '')),
    { severity: 'INFO', code: 'LUMPED_ROUTE_FLANGE_NOT_RUN', message: 'The lumped route runs no flange check of its own: 3D Calc checks every flange (Flange check) and the flange at each vessel nozzle (nozzle panel).' },
  ];
  if (result.meta?.shortDropsIgnored > 0) {
    diagnostics.push({ severity: 'WARNING', code: 'LUMPED_ROUTE_SHORT_DROPS_IGNORED', message: `${result.meta.shortDropsIgnored} vertical drop(s) of ${result.meta.shortDropLimit_ft} ft or less were ignored.` });
  }
  if (anchorMovementTrace) {
    diagnostics.push({ severity: 'INFO', code: 'LUMPED_ROUTE_ANCHOR_MOVEMENT', message: `Imposed anchor movement included: anchor ${anchorMovementTrace.anchor1} and ${anchorMovementTrace.anchor2}.`, data: anchorMovementTrace });
  }
  return { ...result, status, solverStatus: raw.status, diagnostics, ...(anchorMovementTrace ? { anchorMovement: anchorMovementTrace } : {}) };
}

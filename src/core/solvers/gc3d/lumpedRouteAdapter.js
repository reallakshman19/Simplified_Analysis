/**
 * Run a 3D Calc model through the lumped-route method (Pipe Solver › 3D Solver,
 * runExtendedSolver), unchanged. Step 1 of docs/PLAN_MERGE_3D_SOLVER_INTO_3D_CALC.md:
 * the bridge and its parity tests; no UI uses it yet.
 *
 * The lumped-route method needs one route with exactly two anchors. 3D Calc models
 * hold node positions (mm by default) and anchor node types; the 3D Solver takes
 * coordinates in feet and an explicit anchor pair.
 */
import { runExtendedSolver } from '../../../calc-extended/solver/ExtendedSolver.js';

const TO_FEET = Object.freeze({ mm: 1 / 304.8, in: 1 / 12, ft: 1 });
// mm → ft is inexact in binary; round to 1e-6 ft (0.0003 mm) so exact feet stay exact.
const feet = (value, factor) => Math.round(Number(value) * factor * 1e6) / 1e6;

/**
 * @param {{ nodes: Record<string, {pos: number[], type?: string}>, segments: Array<{id: string, startNode: string, endNode: string}> }} model 3D Calc (GC3D) model
 * @param {object} settings method inputs: material, pipeSize, schedule, tInstall, tOperate,
 *   corrosionAllowance, millTolerance, frictionFactor, maxStress, vessel, boundaryMovement,
 *   shortDropLimit_ft, methodology, and optionally anchors {anchor1, anchor2}
 * @param {{ posUnit?: 'mm'|'in'|'ft' }} [options]
 * @returns {{ ok: true, payload: object } | { ok: false, code: string, message: string }}
 */
export function gc3dToLumpedRoute(model, settings = {}, { posUnit = 'mm' } = {}) {
  const factor = TO_FEET[posUnit];
  if (!factor) return { ok: false, code: 'LUMPED_ROUTE_UNIT_UNKNOWN', message: `Unknown position unit "${posUnit}".` };
  const nodes = model?.nodes || {};
  const segments = model?.segments || [];

  let anchors = settings.anchors;
  if (!anchors) {
    const isAnchor = (id) => String(nodes[id]?.type || '').toLowerCase() === 'anchor';
    // Anchors in route order: the first one met along the segment list is anchor 1.
    const ordered = [...new Set(segments.flatMap((s) => [s.startNode, s.endNode]))].filter(isAnchor);
    const all = Object.keys(nodes).filter(isAnchor);
    if (all.length !== 2 || ordered.length !== 2) {
      return {
        ok: false, code: 'LUMPED_ROUTE_NEEDS_TWO_ANCHORS',
        message: `The lumped-route method needs one route with exactly two anchors; this model has ${all.length}. Use the per-leg method.`,
      };
    }
    anchors = { anchor1: ordered[0], anchor2: ordered[1] };
  }

  const payload = {
    nodes: Object.entries(nodes).map(([id, node]) => ({ id, x: feet(node.pos[0], factor), y: feet(node.pos[1], factor), z: feet(node.pos[2], factor) })),
    segments: segments.map((s) => ({ id: s.id, startNodeId: s.startNode, endNodeId: s.endNode })),
    anchors,
    inputs: {
      material: settings.material,
      pipeSize: settings.pipeSize,
      schedule: settings.schedule,
      tInstall: settings.tInstall,
      tOperate: settings.tOperate,
      corrosionAllowance: settings.corrosionAllowance ?? 0,
      millTolerance: settings.millTolerance ?? 0,
      frictionFactor: settings.frictionFactor,
    },
    vessel: settings.vessel,
    boundaryMovement: settings.boundaryMovement ?? { x: 0, y: 0, z: 0 },
    constraints: { maxStress: settings.maxStress },
    shortDropLimit_ft: settings.shortDropLimit_ft,
    methodology: settings.methodology,
  };
  return { ok: true, payload };
}

/** Lumped-route result for a 3D Calc model, or a NOT_QUALIFIED rejection naming why. */
export function runLumpedRoute(model, settings, options) {
  const bridged = gc3dToLumpedRoute(model, settings, options);
  if (!bridged.ok) {
    return { status: 'NOT_QUALIFIED', diagnostics: [{ severity: 'ERROR', code: bridged.code, message: bridged.message }] };
  }
  return runExtendedSolver(bridged.payload);
}

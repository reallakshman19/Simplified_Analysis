/**
 * Load cases (PCD) as a support-load method (step S6a of docs/PLAN_3D_ONE_TAB_2026-12-10.md).
 * The support load is the SUS case (weight), as for every other method; a rest that lifts off
 * carries nothing. Every case's six parts, contact states and movements stay in `loadCases`
 * for the case table and the nozzle check. Runs in the 3D Calc worker (run/tasks.js).
 */
import { segmentMass, segmentLoadRow, MASS_FORMULAS } from './segmentMass.js';
import { finishSupportLoads } from './supportLoadResult.js';
import { solvePcdLoadCases, LOAD_CASES_METHOD_ID } from './pcdLoadCases.js';

const AXES = ['X', 'Y', 'Z'];

export function solveLoadCaseSupportLoads(model = {}, { verticalAxis = 'Z', cases = {} } = {}) {
  const run = solvePcdLoadCases(model, { verticalAxis, ...cases });
  const sus = run.cases.find((c) => c.id === 'SUS');
  const rowOf = new Map((sus?.rows || []).map((r) => [r.supportId, r]));
  const masses = new Map((model.segments || []).map((s) => [s.id, segmentMass(s)]));
  const incomplete = !sus || [...masses.values()].some((m) => m.incomplete);
  const v = AXES.indexOf(verticalAxis.toUpperCase());
  const supportMap = new Map((model.supports || []).map((s) => {
    const r = rowOf.get(s.id);
    const parts = r ? { fx_N: r.F_N.X, fy_N: r.F_N.Y, fz_N: r.F_N.Z, mx_Nm: r.M_Nm.X, my_Nm: r.M_Nm.Y, mz_Nm: r.M_Nm.Z } : null;
    return [s.nodeId, {
      supportId: s.id, nodeId: s.nodeId, type: s.type, restraint: s.restraint, frictionFactor: s.frictionFactor,
      knownReaction_N: r ? r.F_N[AXES[v]] : 0, reactionComponents: parts, contactState: r?.state ?? null,
      incomplete, released: r?.state === 'lifted off', pullsDown: false, notVertical: s.restraint?.[verticalAxis.toLowerCase()] === false,
      assignedSegments: [], routeIds: [],
    }];
  }));
  const diagnostics = [];
  if (run.status === 'UNDEFINED') diagnostics.push({ severity: 'warn', code: 'SUPPORT_LOAD_LOAD_CASES_NOT_SOLVED', message: `Load cases (PCD) could not be solved: ${run.message}`, data: {} });
  for (const note of run.notes) diagnostics.push({ severity: 'info', code: 'SUPPORT_LOAD_LOAD_CASES_NOTE', message: note, data: {} });
  for (const s of supportMap.values()) if (s.released) diagnostics.push({ severity: 'warn', code: 'SUPPORT_LOAD_LIFTS_OFF', message: `The pipe lifts off support ${s.supportId} under its own weight, so it carries nothing in SUS.`, data: { supportId: s.supportId } });
  for (const s of model.segments || []) if (masses.get(s.id).incomplete) diagnostics.push({ severity: 'warn', code: 'SUPPORT_LOAD_MASS_UNRESOLVED', message: `Segment ${s.id} has unresolved mass terms. Review its dimensions, densities and component weight.`, data: { segmentId: s.id, missingMassTerms: masses.get(s.id).missingMassTerms } });
  const supportNodeIds = sus ? [...supportMap.values()].filter((s) => !s.notVertical).map((s) => s.nodeId) : [];
  const segmentLoads = (model.segments || []).map((s) => ({ ...segmentLoadRow(s, masses.get(s.id)), supportNodeIds, reactionShare_N: null, knownReactionShare_N: null, formulaIds: [...MASS_FORMULAS.map((f) => f.id), LOAD_CASES_METHOD_ID] }));
  return {
    ...finishSupportLoads({
      methodId: LOAD_CASES_METHOD_ID,
      upstreamMethod: 'PipeComponentData piping-load-cases',
      verticalAxis,
      assumptions: [
        'Support load = the SUS case (weight) from a linear 3D frame solve with one-way rests: a rest or guide pushes up and never pulls down, so the pipe can lift off it.',
        'Each rest or guide: gap = clearance under the pipe; friction mu limits sliding to mu x N in its free directions (one load step from the installed position). Its other held directions are rigid.',
        'SUS includes the design pressure on closed ends (it stretches the pipe). OPE adds heat (alpha x deltaT, E as per leg) and anchor movements; OCC adds the g-load.',
        'Corners are B16.9 long-radius elbow arcs (R = 1.5 NPS, App D flexibility k = 1.65/h) unless Sharp corners is chosen; a corner with a support, a movement or a tee stays sharp.',
        'An anchor holds all six directions. Same segment weights as the other methods.',
      ],
      formulas: [...MASS_FORMULAS, { id: LOAD_CASES_METHOD_ID, expression: 'K·u = F per case, with contact: N ≥ 0, gap ≥ 0, N·gap = 0; |friction| ≤ mu·N' }],
      segmentLoads, supportMap, routes: [], diagnostics,
    }),
    loadCases: run,
    frame: sus ? { status: sus.status, softRotationSprings: run.softRotationSprings, modulusMPa: run.E_MPa, nodeDisplacements: sus.nodeDisplacements } : null,
  };
}

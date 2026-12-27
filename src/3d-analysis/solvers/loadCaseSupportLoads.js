/**
 * Load cases (PCD) as a support-load method (step S6a of docs/PLAN_3D_ONE_TAB_2026-12-10.md).
 * The reported vertical load is from SUS. At lift-off the vertical bearing carries zero force.
 * Every case's six parts, contact states and movements stay in `loadCases`
 * for the case table and the nozzle check. Runs in the 3D Calc worker (run/tasks.js).
 * Flexibility (PCD) (step S7, pcdFlexibility.js) uses the same rows: its rests hold both ways, and a
 * rest the model needs to pull down is a warning that points to Load cases (PCD) for lift-off.
 */
import { segmentMass, segmentLoadRow, MASS_FORMULAS, GRAVITY_M_S2 } from './segmentMass.js';
import { finishSupportLoads } from './supportLoadResult.js';
import { solvePcdLoadCases, LOAD_CASES_METHOD_ID } from './pcdLoadCases.js';
import { solvePcdFlexibility, pullDownMessage, FLEX_METHOD_ID } from './pcdFlexibility.js';

const AXES = ['X', 'Y', 'Z'];

const SOLVERS = {
  LOAD_CASES: {
    methodId: LOAD_CASES_METHOD_ID, upstream: 'PipeComponentData piping-load-cases', solve: solvePcdLoadCases, name: 'Load cases (PCD)',
    rests: [
      'Support load = the SUS case (weight) from a linear 3D frame solve with one-way rests: a rest or guide pushes up and never pulls down, so the pipe can lift off it.',
    ],
    formula: 'K·u = F per case, with contact: N ≥ 0, gap ≥ 0, N·gap = 0; |friction| ≤ mu·N',
  },
  FLEXIBILITY: {
    methodId: FLEX_METHOD_ID, upstream: 'PipeComponentData physical-flexibility-cases', solve: solvePcdFlexibility, name: 'Flexibility (PCD)',
    rests: [
      'Support load = the SUS case (weight) from a physical force-method (flexibility) solve: member compliances, redundant forces from compatibility; no stiffness matrix or mesh.',
      'It has no contact: each rest or guide holds both ways, with no gap or friction. Where the model needs a rest to pull down, the pipe really lifts off; Load cases (PCD) shows that.',
    ],
    formula: 'Force method: equilibrium + compatibility of the redundant forces, f·X = −δ per case',
  },
};

/** solver: 'LOAD_CASES' (S6a) or 'FLEXIBILITY' (S7). */
export function solveLoadCaseSupportLoads(model = {}, { verticalAxis = 'Z', cases = {}, solver = 'LOAD_CASES' } = {}) {
  const how = SOLVERS[solver];
  const run = how.solve(model, { verticalAxis, ...cases });
  const frictionAssumption = run.includeFriction === false
    ? 'Friction is off (μ = 0). Rests and guides retain their gaps, bearing contact and specified restraints.'
    : 'Each rest or guide: gap = clearance under the pipe; friction mu limits sliding to mu x N in its free directions (one load step from the installed position). Its other held directions are rigid.';
  const pulled = new Set((run.pullDowns || []).filter((p) => p.caseId === 'SUS').map((p) => p.supportId));
  const sustained=run.cases.find(c=>c.id==='SUS');
  const contactUnavailable=sustained?.contact?.converged===false;
  const sus=contactUnavailable?null:sustained;
  const rowOf = new Map((sus?.rows || []).map((r) => [r.supportId, r]));
  const masses = new Map((model.segments || []).map((s) => [s.id, segmentMass(s)]));
  const sourcePhysical=run.memberProcess?.physicalGravityLedger;
  const sourceBodyRows=[...(run.memberProcess?.sourceTeeAssemblies??[]).flatMap(t=>t.arms),...(run.memberProcess?.sourcePtsReducers??[]),...(run.memberProcess?.sourcePtsRigids??[])];
  // Same physical IDs for original tee arms/reducer; restore exact dry share
  // and contents instead of the earlier tube-only drawing row.
  for(const a of sourceBodyRows)if(masses.has(a.memberId)&&[a.dryMass_kg,a.fluidMass_kg,a.insulationMass_kg,a.totalMass_kg].every(Number.isFinite))masses.set(a.memberId,{masses:{metalMass_kg:0,componentMass_kg:a.dryMass_kg,fluidMass_kg:a.fluidMass_kg,insulationMass_kg:a.insulationMass_kg},missingMassTerms:[],incomplete:false,knownMass_kg:a.totalMass_kg,knownWeight_N:a.totalMass_kg*GRAVITY_M_S2});
  const partialSourceTaper=Boolean(run.memberProcess?.sourcePtsReducers?.length)&&run.status==='PARTIAL';
  const incomplete = !sus || partialSourceTaper || [...masses.values()].some((m) => m.incomplete);
  const v = AXES.indexOf(verticalAxis.toUpperCase());
  const supportMap = new Map((model.supports || []).map((s) => {
    const r = rowOf.get(s.id);
    const parts = r ? { fx_N: r.F_N.X, fy_N: r.F_N.Y, fz_N: r.F_N.Z, mx_Nm: r.M_Nm.X, my_Nm: r.M_Nm.Y, mz_Nm: r.M_Nm.Z } : null;
    return [s.nodeId, {
      supportId: s.id, nodeId: s.nodeId, type: s.type, restraint: s.restraint, frictionFactor: s.frictionFactor,
      knownReaction_N: r ? r.F_N[AXES[v]] : contactUnavailable?null:0, reactionComponents: parts, contactState: r?.state ?? null,
      incomplete, released: r?.state === 'lifted off', pullsDown: pulled.has(s.id), notVertical: s.restraint?.[verticalAxis.toLowerCase()] === false,
      assignedSegments: [], routeIds: [],
    }];
  }));
  const diagnostics = [];
  if (run.status === 'UNDEFINED') diagnostics.push({ severity: 'warn', code: 'SUPPORT_LOAD_LOAD_CASES_NOT_SOLVED', message: `${how.name} could not be solved: ${run.message}`, data: {} });
  for (const note of run.notes) diagnostics.push({ severity: 'info', code: 'SUPPORT_LOAD_LOAD_CASES_NOTE', message: note, data: {} });
  for (const p of run.pullDowns || []) diagnostics.push({ severity: 'warn', code: 'SUPPORT_LOAD_FLEX_PULLS_DOWN', message: pullDownMessage(p), data: p });
  for (const s of supportMap.values()) if (s.released) diagnostics.push({ severity: 'warn', code: 'SUPPORT_LOAD_LIFTS_OFF', message: `The ${verticalAxis} bearing at support ${s.supportId} lifts off in SUS. Its vertical reaction is zero.`, data: { supportId: s.supportId } });
  for (const s of model.segments || []) if (masses.get(s.id).incomplete) diagnostics.push({ severity: 'warn', code: 'SUPPORT_LOAD_MASS_UNRESOLVED', message: `Segment ${s.id} has unresolved mass terms. Review its dimensions, densities and component weight.`, data: { segmentId: s.id, missingMassTerms: masses.get(s.id).missingMassTerms } });
  const supportNodeIds = sus ? [...supportMap.values()].filter((s) => !s.notVertical).map((s) => s.nodeId) : [];
  const segmentLoads = (model.segments || []).map((s) => ({ ...segmentLoadRow(s, masses.get(s.id)), supportNodeIds, reactionShare_N: null, knownReactionShare_N: null, formulaIds: [...MASS_FORMULAS.map((f) => f.id), how.methodId] }));
  return {
    ...finishSupportLoads({
      methodId: how.methodId,
      upstreamMethod: how.upstream,
      verticalAxis,
      assumptions: [
        ...how.rests,
        ...(solver === 'LOAD_CASES' ? [frictionAssumption] : []),
        cases.useMemberProcess
          ? 'SUS and OPE use imported member pressure. OPE uses the imported member temperature relative to the project installation temperature, with PCD material curves.'
          : cases.pressureAxialBasis === 'MEMBRANE_ONLY'
            ? 'Pressure contributes membrane stress. OPE adds heat and anchor movements. OCC adds the g-load.'
            : 'SUS includes the design pressure on closed ends (it stretches the pipe). OPE adds heat (alpha x deltaT, E as per leg) and anchor movements; OCC adds the g-load.',
        cases.useMemberProcess
          ? 'Source elbows use the declared tangent geometry where it fits the live run. Other corners stay sharp; source bend stress/flexibility factors are not inferred from CAESAR results.'
          : 'Corners are B16.9 long-radius elbow arcs (R = 1.5 NPS, App D flexibility k = 1.65/h) unless Sharp corners is chosen; a corner with a support, a movement or a tee stays sharp.',
        'An anchor holds all six directions.',
        ...(sourcePhysical?['Checked physical source member mass ledger supplies the gravity summary; drawn route rows may differ at actual elbow cutbacks.']:['Same segment weights as the other methods.']),
      ],
      formulas: [...MASS_FORMULAS, { id: how.methodId, expression: how.formula }],
      segmentLoads, supportMap, routes: [], diagnostics,...(sus&&sourcePhysical?{physicalGravityLedger:sourcePhysical}:{}),
    }),
    loadCases: run,
    frame: sus ? { status: sus.status, softRotationSprings: run.softRotationSprings, modulusMPa: run.E_MPa, nodeDisplacements: sus.nodeDisplacements } : null,
  };
}

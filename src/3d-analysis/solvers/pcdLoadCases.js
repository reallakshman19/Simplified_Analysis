/**
 * Load cases (PCD) with contact and friction: step S6a of docs/PLAN_3D_ONE_TAB_2026-12-10.md.
 * It runs in the 3D Calc worker (run/tasks.js), so the PCD copy never loads on the main thread.
 *
 * The frame is built by frameSupportLoads.js (same guards as Frame (PCD): an anchor holds six
 * directions, every segment carries its own mass, E and strain are explicit). Then:
 * - a rest or guide that holds the vertical becomes a one-way contact: it pushes up and never
 *   pulls down, so the pipe can lift off. Its gap is the clearance under the pipe; its friction
 *   factor mu limits the sliding force to mu x N in the free directions. Its other held
 *   directions stay rigid. An anchor and a spring are not contacts.
 * - cases from the S4b editor: SUS (weight + pressure), OPE (+ heat + anchor movement), and OCC
 *   (SUS + g-load) when it is on. Heat uses the 3D Calc inputs, as per leg: strain = alpha x
 *   deltaT, E = E_psi. Pressure acts on closed ends: it stretches the pipe (S6b).
 * - code stress (S6b, pcdCodeStress.js): B31.3 S_L for SUS and OCC, S_E for EXP = SUS to OPE.
 * - elbows (S6c, pcdArcs.js): each corner of two pipes becomes a B16.9 LR elbow arc with App D
 *   flexibility, unless options.elbows is 'CHORDS'. A corner that became an arc moves as the mean of
 *   its two cut points.
 * Loads are the six parts each support puts on the pipe (signed, global axes, N and N·m).
 */
import { runPcdSolver } from '../../core/pcd/pcdApi.js';
import { frameInput } from './frameSupportLoads.js';
import { loadOnAnchor } from './nozzleFrameLoads.js';
import { codeSetup, codeResults } from './pcdCodeStress.js';
import { elbowArcs } from './pcdArcs.js';
import { caseRows, displacements, flangeMemberGroups, memberSections } from './pcdLoadCaseRows.js';
import { solveEquipmentFromCases } from './equipmentFromCases.js';
import { DOF_KEYS } from '../model/supportPresets.js';

export const LOAD_CASES_METHOD_ID = 'SL-F-PCD-PIPING-LOAD-CASES';
const PSI_TO_MPA = 0.006894757293168;
const MM_PER_IN = 25.4;
const G_MM_S2 = 9806.65;
const SOFT_ROTATION_NMM_PER_RAD = 1000;
const AXES = ['X', 'Y', 'Z'];
const CONTACT_TYPES = new Set(['rest', 'support', 'guide']);
export const CASE_LABELS = Object.freeze({ SUS: 'SUS: weight', OPE: 'OPE: weight + heat', OCC: 'OCC: weight + g-load' });

const lower = (v) => String(v || '').toLowerCase();
const isContact = (s, v) => CONTACT_TYPES.has(lower(s.type)) && s.restraint?.[v] === true && !(s.spring_N_per_mm > 0);

function caseMemberInputs(geometry, params, axialBasis) {
  const install = (Number(params.installTemp_F ?? 70) - 32) * 5 / 9;
  const overrides = {};
  const pressureOverrides = {};
  for (const segment of geometry.segments) {
    if (segment.type === 'RIGID') continue;
    const load = segment.meta.operating;
    if (Number.isFinite(load?.temperature_C)) {
      const alpha = load.meanExpansion_per_C ?? Number(params.alpha_in_in_F) * 9 / 5;
      overrides[segment.id] = { thermalStrain: alpha * (load.temperature_C - install) };
    }
    if (Number.isFinite(load?.pressure_barg)) {
      pressureOverrides[segment.id] = { internalMPa: load.pressure_barg / 10, axialBasis };
    }
  }
  return { overrides, pressureOverrides };
}

/** Frame input with rests as contacts, and the PCD case list. Plain data. */
export function loadCaseInput(model = {}, { verticalAxis = 'Z', params = {}, movements_in = {}, occasional = null, pressure_MPa = 0, pressureAxialBasis = 'CLOSED_END_EXTENSION', poisson, code = null, elbows = 'ARCS', includeFriction = true, twoWayRests = false, solverId = 'piping-load-cases' } = {}) {
  const v = verticalAxis.toLowerCase();
  const input = frameInput(model, verticalAxis);
  const { find, acceleration, anchorSprings } = input;
  const anchored = new Set((model.supports || []).filter((s) => lower(s.type) === 'anchor').map((s) => find(s.nodeId)));
  const nodeOverrides = {}, contactSupports = new Map(), notes = [];
  for (const s of model.supports || []) {
    const id = find(s.nodeId);
    if (twoWayRests || !isContact(s, v) || anchored.has(id)) continue; // twoWayRests: Flexibility (PCD), which has no contact
    if (contactSupports.has(id)) { notes.push(`Supports ${contactSupports.get(id).id} and ${s.id} share one point; ${contactSupports.get(id).id}'s gap and friction are used.`); continue; }
    contactSupports.set(id, s);
    nodeOverrides[id] = { contact: {
      axis: v, sign: 1, gapMm: Math.max(0, Number(s.gap_mm) || 0),
      frictionCoefficient: includeFriction ? Math.max(0, Number(s.frictionFactor) || 0) : 0,
    } };
  }
  const nodes = input.geometry.nodes.map((n) => (contactSupports.has(n.id)
    ? { ...n, meta: { ...n.meta, sketcherSupport: { restraint: { ...n.meta.sketcherSupport.restraint, [v]: false } } } }
    : n));
  const springBaseMoves = {};
  for (const [id, move] of Object.entries(movements_in)) {
    const nodeId = find(id), rates = anchorSprings.get(nodeId);
    const movement = {}, loads = {};
    for (const axis of ['x', 'y', 'z']) {
      const mm = Number(move?.[axis]) * MM_PER_IN;
      if (!Number.isFinite(mm) || mm === 0) continue;
      // For a spring to moving ground, k * ground travel is an OPE nodal load.
      if (rates?.[axis]) loads[axis] = rates[axis] * mm;
      else movement[axis] = mm;
    }
    if (Object.keys(movement).length) nodeOverrides[nodeId] = { ...nodeOverrides[nodeId], movement };
    if (Object.keys(loads).length) springBaseMoves[nodeId] = { loads: { ...springBaseMoves[nodeId]?.loads, ...loads } };
  }
  const E_MPa = Number(params.E_psi) * PSI_TO_MPA;
  const thermalStrain = Number(params.alpha_in_in_F) * Number(params.deltaT_F);
  const cases = [{ id: 'SUS', kind: 'SUSTAINED', category: 'SUSTAINED', settings: { thermalStrain: 0 } },
    { id: 'OPE', kind: 'OPERATING', category: 'OPERATING',
      ...(Object.keys(springBaseMoves).length ? { settings: { nodeOverrides: springBaseMoves } } : {}) }];
  if (occasional?.enabled) {
    const g = [occasional.gx, occasional.gy, occasional.gz].map((x) => Number(x) || 0);
    cases.push({ id: 'OCC', kind: 'OCCASIONAL', category: 'OCCASIONAL', occasionalIncludesSustained: true, settings: { thermalStrain: 0, accelerationMmS2: acceleration.map((a, i) => a + g[i] * G_MM_S2) } });
  }
  const pressure = { internalMPa: Math.max(0, Number(pressure_MPa) || 0), axialBasis: pressureAxialBasis };
  const baseSettings = { accelerationMmS2: acceleration, modulusMPa: E_MPa, thermalStrain, thermalEnabled: true, fluidDensityKgM3: 0, insulationMm: 0, linearSolver: 'dense', nodeOverrides, pressure,
    ...(poisson != null ? { poisson } : {}) };
  let geometry = { ...input.geometry, nodes }, corners = new Map();
  if (elbows !== 'CHORDS') {
    // A corner with a support, movement or point mass stays sharp (S6c, pcdArcs.js).
    const keep = new Set(nodes.filter((n) => Object.values(n.meta.sketcherSupport?.restraint || {}).some(Boolean) || n.meta.springs || n.meta.massKg > 0 || nodeOverrides[n.id]).map((n) => n.id));
    const arcs = elbowArcs(geometry, { keep, fitting: model.fittingData || {} });
    ({ geometry, corners } = arcs);
    notes.push(...arcs.notes);
  }
  const built = { ...input, solverId, geometry, corners, cases, ranges: [], baseSettings, contactSupports, springBaseMoves, verticalAxis, E_MPa, thermalStrain, notes };
  const setup = codeSetup(model, built, code);
  const finalGeometry = setup?.geometry ?? geometry;
  const { overrides, pressureOverrides } = caseMemberInputs(finalGeometry, params, pressureAxialBasis);
  if (Object.keys(overrides).length) cases[1].settings = { ...cases[1].settings, memberCaseOverrides: overrides };
  if (Object.keys(pressureOverrides).length) baseSettings.pressureOverrides = pressureOverrides;
  return { ...built, geometry: finalGeometry, ranges: setup?.ranges ?? [], baseSettings: { ...baseSettings, ...setup?.settings }, setup };
}

function runCases(input, softAt = []) {
  const springs = { rx: SOFT_ROTATION_NMM_PER_RAD, ry: SOFT_ROTATION_NMM_PER_RAD, rz: SOFT_ROTATION_NMM_PER_RAD };
  const nodeOverrides = { ...input.baseSettings.nodeOverrides };
  for (const id of softAt) nodeOverrides[id] = { ...nodeOverrides[id], springs: { ...springs, ...input.anchorSprings.get(id) } };
  return runPcdSolver(input.solverId, { geometry: input.geometry, cases: input.cases, ranges: input.ranges, baseSettings: { ...input.baseSettings, nodeOverrides } });
}

// Recover the entire moving-base reaction for support rows and equipment wrenches.
function withSpringBaseReactions(run, input) {
  const ope = run.results?.cases?.OPE?.frame?.results?.nodeResults;
  if (!ope) return run;
  for (const [id, { loads }] of Object.entries(input.springBaseMoves)) {
    const node = ope[id];
    if (node) node.reaction = node.reaction.map((reaction, i) => reaction + (loads[DOF_KEYS[i]] ?? 0));
  }
  return run;
}

// Load cases reports freeResidualMax; Flexibility (PCD) reports its equilibrium residual in diagnostics.
const residualOf = (r) => r?.freeResidualMax ?? r?.diagnostics?.equilibriumResidualScaledN ?? Infinity;
const solvedCase = (c, tolN) => c?.frame && c.status !== 'UNDEFINED' && Math.abs(residualOf(c.frame.results)) <= tolN;

/**
 * @param {object} model 3D Calc model contract (mm)
 * @param {object} options verticalAxis; params {E_psi, alpha_in_in_F, deltaT_F}; movements_in {nodeId: {x, y, z}} in inches;
 *   occasional {enabled, gx, gy, gz}; pressure_MPa; code (model/codeAllowables.js) to add code stress;
 *   elbows 'ARCS' | 'CHORDS'; twoWayRests and solverId for Flexibility (PCD) (pcdFlexibility.js);
 *   includeFriction: false sets contact μ to zero; flangeIds: also return forces in those members
 */
export function solvePcdLoadCases(model = {}, options = {}) {
  const out = { methodId: LOAD_CASES_METHOD_ID, status: 'UNDEFINED', cases: [], anchors: {}, notes: [], message: null };
  if (options.includeFriction === false && !options.twoWayRests) out.includeFriction = false;
  const input = loadCaseInput(model, options);
  out.notes.push(...input.notes);
  const weight = [...input.masses.values()].reduce((sum, m) => sum + m.knownWeight_N, 0);
  const tolN = Math.max(0.01, 1e-6 * weight);
  const equipmentResults = (run, softRotationSprings = false, unavailability) => options.equipment ? {
    equipmentLoads: solveEquipmentFromCases({ input, run, equipment: options.equipment, residualToleranceN: tolN, softRotationSprings, unavailability }),
  } : {};
  const blocked = (message) => ({ ...out, message, ...equipmentResults(null, false, message) });
  if (input.missingSection.length) return blocked(`${input.missingSection.length} segment(s) have no pipe size, so the frame cannot be built.`);
  if (!(input.E_MPa > 0) || !Number.isFinite(input.thermalStrain)) return blocked('E, the expansion rate or the temperature change is missing.');
  const allSolved = (run) => input.cases.every((c) => solvedCase(run.results?.cases?.[c.id], tolN));
  const primary = runCases(input);
  let run = primary, soft = false;
  if (!allSolved(run)) { run = runCases(input, input.supportedIds); soft = allSolved(run); }
  if (!allSolved(run)) {
    const failedCaseId = input.cases.find((c) => !solvedCase(run.results?.cases?.[c.id], tolN)).id;
    const failed = run.results?.cases?.[failedCaseId];
    return { ...out, failedCaseId, message: `The ${failedCaseId} case could not be solved: ${failed?.warnings?.at(-1) ?? failed?.frame?.warnings?.at(-1) ?? 'the pipe may be free to move; check the supports.'}`, ...equipmentResults(withSpringBaseReactions(primary, input)) };
  }
  withSpringBaseReactions(run, input);
  if (soft) out.notes.push('The supports alone let the pipe spin about its own axis, so a very soft rotation spring (1 N·m/rad) was added at each support.');
  const flangeMembers = options.flangeIds && flangeMemberGroups(input.setup, options.flangeIds);
  for (const c of input.cases) {
    const frame = run.results.cases[c.id].frame;
    const contactConverged = frame.results.contactConverged ?? null;
    if (contactConverged === false) out.notes.push(`${c.id}: the contact states did not settle; treat its loads with care.`);
    const sections = flangeMembers ? { sections: memberSections(frame.results, options.flangeIds, flangeMembers, input.geometry) } : {};
    out.cases.push({ id: c.id, label: CASE_LABELS[c.id], status: frame.status, contactConverged, freeResidual_N: residualOf(frame.results), rows: caseRows(model, input, frame), nodeDisplacements: displacements(model, input, frame), ...sections });
  }
  const sus = run.results.cases.SUS.frame.results.nodeResults, ope = run.results.cases.OPE.frame.results.nodeResults;
  for (const s of model.supports || []) {
    if (lower(s.type) !== 'anchor') continue;
    const id = input.find(s.nodeId);
    out.anchors[s.nodeId] = { operating: loadOnAnchor(ope[id].reaction), heat: loadOnAnchor(ope[id].reaction.map((x, i) => x - sus[id].reaction[i])) };
  }
  out.code = codeResults(run, input.setup);
  if (out.code?.some(category => category.rows.some(row => row.warnings.some(message => /^Incomplete load basis/u.test(message))))) {
    const membraneOnly = Object.values(run.results.cases).some(item =>
      item.frame?.warnings?.some(message => /pressure membrane stress only/iu.test(message)));
    out.ratioBasis = membraneOnly
      ? 'PCD calculated stress using membrane-only pressure. Pressure extension and pressure-induced moments are omitted, so utilization ratios are unavailable.'
      : 'PCD calculated stress from a partial load basis. Utilization ratios are unavailable.';
  }
  return { ...out, status: out.cases.every((c) => c.status === 'CALCULATED') ? 'CALCULATED' : 'PARTIAL', basis: 'LOAD_CASES_PCD_OPE', E_MPa: input.E_MPa, thermalStrain: input.thermalStrain, softRotationSprings: soft, ...equipmentResults(run, soft) };
}

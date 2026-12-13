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
import { caseRows, displacements, memberSections } from './pcdLoadCaseRows.js';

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

/** Frame input with rests as contacts, and the PCD case list. Plain data. */
export function loadCaseInput(model = {}, { verticalAxis = 'Z', params = {}, movements_in = {}, occasional = null, pressure_MPa = 0, code = null, elbows = 'ARCS', useMemberProcess = false, twoWayRests = false, solverId = 'piping-load-cases' } = {}) {
  const v = verticalAxis.toLowerCase();
  const input = frameInput(model, verticalAxis);
  const { find, acceleration } = input;
  const anchored = new Set((model.supports || []).filter((s) => lower(s.type) === 'anchor').map((s) => find(s.nodeId)));
  const nodeOverrides = {}, contactSupports = new Map(), notes = [];
  for (const s of model.supports || []) {
    const id = find(s.nodeId);
    if (twoWayRests || !isContact(s, v) || anchored.has(id)) continue; // twoWayRests: Flexibility (PCD), which has no contact
    if (contactSupports.has(id)) { notes.push(`Supports ${contactSupports.get(id).id} and ${s.id} share one point; ${contactSupports.get(id).id}'s gap and friction are used.`); continue; }
    contactSupports.set(id, s);
    nodeOverrides[id] = { contact: { axis: v, sign: 1, gapMm: Math.max(0, Number(s.gap_mm) || 0), frictionCoefficient: Math.max(0, Number(s.frictionFactor) || 0) } };
  }
  const nodes = input.geometry.nodes.map((n) => (contactSupports.has(n.id)
    ? { ...n, meta: { ...n.meta, sketcherSupport: { restraint: { ...n.meta.sketcherSupport.restraint, [v]: false } } } }
    : n));
  for (const [id, move] of Object.entries(movements_in)) {
    const movement = Object.fromEntries(['x', 'y', 'z'].filter((a) => Number(move?.[a])).map((a) => [a, Number(move[a]) * MM_PER_IN]));
    if (Object.keys(movement).length) nodeOverrides[find(id)] = { ...nodeOverrides[find(id)], movement };
  }
  const E_MPa = Number(params.E_psi) * PSI_TO_MPA;
  const thermalStrain = Number(params.alpha_in_in_F) * Number(params.deltaT_F);
  const cases = [{ id: 'SUS', kind: 'SUSTAINED', category: 'SUSTAINED', settings: { thermalStrain: 0 } }, { id: 'OPE', kind: 'OPERATING', category: 'OPERATING' }];
  if (occasional?.enabled) {
    const g = [occasional.gx, occasional.gy, occasional.gz].map((x) => Number(x) || 0);
    cases.push({ id: 'OCC', kind: 'OCCASIONAL', category: 'OCCASIONAL', occasionalIncludesSustained: true, settings: { thermalStrain: 0, accelerationMmS2: acceleration.map((a, i) => a + g[i] * G_MM_S2) } });
  }
  const pressure = { internalMPa: Math.max(0, Number(pressure_MPa) || 0), axialBasis: 'CLOSED_END_EXTENSION' };
  const baseSettings = { accelerationMmS2: acceleration, thermalEnabled: true, fluidDensityKgM3: 0, insulationMm: 0, linearSolver: 'auto', nodeOverrides,
    ...(!useMemberProcess?{modulusMPa:E_MPa,thermalStrain,pressure}:{}),
  };
  let geometry = { ...input.geometry, nodes }, corners = new Map();
  const processMissing=[];
  if(useMemberProcess){
    const members=new Map((model.segments??[]).map(s=>[s.id,s]));
    geometry={...geometry,segments:geometry.segments.map(s=>{
      const member=members.get(s.id),source=member?.sourceProcess;
      const {temperature_C,pressure_MPa,corrosion_mm}=source??{};
      if(source?.format!=='UXML'||!Number.isFinite(temperature_C)||temperature_C<=-273.15||
        !Number.isFinite(pressure_MPa)||pressure_MPa<0){processMissing.push(s.id);return s;}
      return {...s,material:member.pipe.material,meta:{...s.meta,
        tInstall:params.installTemp_F,tOperate:temperature_C*9/5+32,sourceProcess:source,
        pressure:{internalMPa:pressure_MPa,axialBasis:'CLOSED_END_EXTENSION'},
        ...(Number.isFinite(corrosion_mm)&&corrosion_mm>=0?{sourceCorrosionMm:corrosion_mm}:{}),
      }};
    })};
    notes.push('PCD case uses imported per-member T1/P1, project installation temperature and PCD material curves; no global operating temperature or pressure was substituted.');
  }
  if (elbows !== 'CHORDS') {
    // A corner with a support, movement or point mass stays sharp (S6c, pcdArcs.js).
    const keep = new Set(nodes.filter((n) => Object.values(n.meta.sketcherSupport?.restraint || {}).some(Boolean) || n.meta.springs || n.meta.massKg > 0 || nodeOverrides[n.id]).map((n) => n.id));
    const arcs = elbowArcs(geometry, { keep, fitting: model.fittingData || {} });
    ({ geometry, corners } = arcs);
    notes.push(...arcs.notes);
  }
  const built = { ...input, solverId, geometry, corners, cases, ranges: [], baseSettings, contactSupports, E_MPa, thermalStrain, notes, useMemberProcess, processMissing };
  const setup = codeSetup(model, built, code);
  if (!setup) return { ...built, setup };
  return { ...built, geometry: setup.geometry, ranges: setup.ranges, baseSettings: { ...baseSettings, ...setup.settings }, setup };
}

function runCases(input, softAt = []) {
  const springs = { rx: SOFT_ROTATION_NMM_PER_RAD, ry: SOFT_ROTATION_NMM_PER_RAD, rz: SOFT_ROTATION_NMM_PER_RAD };
  const nodeOverrides = { ...input.baseSettings.nodeOverrides };
  for (const id of softAt) nodeOverrides[id] = { ...nodeOverrides[id], springs };
  return runPcdSolver(input.solverId, { geometry: input.geometry, cases: input.cases, ranges: input.ranges, baseSettings: { ...input.baseSettings, nodeOverrides } });
}

// Load cases reports freeResidualMax; Flexibility (PCD) reports its equilibrium residual in diagnostics.
const residualOf = (r) => r?.freeResidualMax ?? r?.diagnostics?.equilibriumResidualScaledN ?? Infinity;
const solvedCase = (c, tolN) => c?.frame && c.status !== 'UNDEFINED' && Math.abs(residualOf(c.frame.results)) <= tolN;

/**
 * @param {object} model 3D Calc model contract (mm)
 * @param {object} options verticalAxis; params {E_psi, alpha_in_in_F, deltaT_F}; movements_in {nodeId: {x, y, z}} in inches;
 *   occasional {enabled, gx, gy, gz}; pressure_MPa; code (model/codeAllowables.js) to add code stress;
 *   elbows 'ARCS' | 'CHORDS'; twoWayRests and solverId for Flexibility (PCD) (pcdFlexibility.js);
 *   flangeIds: also return each case's forces in those members (flanges/solveFlangeChecks.js)
 */
export function solvePcdLoadCases(model = {}, options = {}) {
  const out = { methodId: LOAD_CASES_METHOD_ID, status: 'UNDEFINED', cases: [], anchors: {}, notes: [], message: null };
  const input = loadCaseInput(model, options);
  out.notes.push(...input.notes);
  if (input.missingSection.length) return { ...out, message: `${input.missingSection.length} segment(s) have no pipe size, so the frame cannot be built.` };
  if(input.useMemberProcess){
    if(!Number.isFinite(options.params?.installTemp_F)||options.params.installTemp_F<=-459.67)
      return {...out,message:'Enter the actual installation temperature to use imported member temperatures.'};
    if(input.processMissing.length)return {...out,message:'Missing or invalid imported T1/P1 on: '+input.processMissing.join(', ')+'. No global values were substituted.'};
  }
  if (!input.useMemberProcess&&(!(input.E_MPa > 0) || !Number.isFinite(input.thermalStrain))) return { ...out, message: 'E, the expansion rate or the temperature change is missing.' };
  const weight = [...input.masses.values()].reduce((sum, m) => sum + m.knownWeight_N, 0);
  const tolN = Math.max(0.01, 1e-6 * weight);
  const allSolved = (run) => input.cases.every((c) => solvedCase(run.results?.cases?.[c.id], tolN));
  let run = runCases(input), soft = false;
  if (!allSolved(run)) { run = runCases(input, input.supportedIds); soft = allSolved(run); }
  if (!allSolved(run)) {
    const failed = input.cases.map((c) => run.results?.cases?.[c.id]).find((c) => !solvedCase(c, tolN));
    return { ...out, message: `The ${failed?.id ?? 'load'} case could not be solved: ${failed?.warnings?.at(-1) ?? failed?.frame?.warnings?.at(-1) ?? 'the pipe may be free to move; check the supports.'}` };
  }
  if (soft) out.notes.push('The supports alone let the pipe spin about its own axis, so a very soft rotation spring (1 N·m/rad) was added at each support.');
  for (const c of input.cases) {
    const frame = run.results.cases[c.id].frame;
    if (frame.results.contactConverged === false) out.notes.push(`${c.id}: the contact states did not settle; treat its loads with care.`);
    const sections = options.flangeIds ? { sections: memberSections(frame.results, options.flangeIds) } : {}; // S8a flange check
    if(input.useMemberProcess){
      (out.memberProcess??={installation_F:options.params.installTemp_F,caseInputs:{}}).caseInputs[c.id]=Object.entries(frame.results.elementResults??{}).map(([memberId,result])=>({
        memberId,operating_F:result.propertyTrace?.operatingF??null,pressure_MPa:result.pressure?.internalMPa??null,
        thermalStrain:result.thermalStrain??null,
      }));
    }
    out.cases.push({ id: c.id, label: CASE_LABELS[c.id], status: frame.status, rows: caseRows(model, input, frame), nodeDisplacements: displacements(model, input, frame), ...sections });
  }
  const sus = run.results.cases.SUS.frame.results.nodeResults, ope = run.results.cases.OPE.frame.results.nodeResults;
  for (const s of model.supports || []) {
    if (lower(s.type) !== 'anchor') continue;
    const id = input.find(s.nodeId);
    out.anchors[s.nodeId] = { operating: loadOnAnchor(ope[id].reaction), heat: loadOnAnchor(ope[id].reaction.map((x, i) => x - sus[id].reaction[i])) };
  }
  out.code = codeResults(run, input.setup);
  return { ...out, status: out.cases.every((c) => c.status === 'CALCULATED') ? 'CALCULATED' : 'PARTIAL', basis: 'LOAD_CASES_PCD_OPE', E_MPa: input.useMemberProcess?null:input.E_MPa, thermalStrain: input.useMemberProcess?null:input.thermalStrain, softRotationSprings: soft };
}

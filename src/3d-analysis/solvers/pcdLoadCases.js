import {rigidMovementStations} from './pcdRigidMovementStations.js';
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
 *   deltaT, E = E_psi (Ea at 70 °F, S5a). hotReactions: SUS + (OPE - SUS) x Em/Ea. Pressure acts on closed ends: it stretches the pipe (S6b).
 * - code stress (S6b, pcdCodeStress.js): B31.3 S_L for SUS and OCC, S_E for EXP = SUS to OPE.
 * - elbows (S6c, pcdArcs.js): each corner of two pipes becomes a B16.9 LR elbow arc with App D
 *   flexibility, unless options.elbows is 'CHORDS'. A corner that became an arc moves as the mean of
 *   its two cut points.
 * Loads are the six parts each support puts on the pipe (signed, global axes, N and N·m).
 */
import { runPcdSolver } from '../../core/pcd/pcdApi.js';
import {normalizeCaseFriction,normalizeTangentialStiffness} from '../model/loadCases.js';
import { frameInput, invalidSpringMessage, invalidSpringSupports } from './frameSupportLoads.js';
import { loadOnAnchor } from './nozzleFrameLoads.js';
import { hotReaction, meanAlpha_in_in_F } from '../model/materialBasis.js';
import { codeSetup, codeResults } from './pcdCodeStress.js';
import {arcMovementStations} from './pcdArcMovementStations.js';
import {pcdStationAudit} from './pcdStationAudit.js';
import {applySourceMechanics} from './pcdSourceMechanics.js';
import {bindSourceStiffness,sourceStiffnessCases} from './pcdSourceStiffness.js';
import { elbowArcs } from './pcdArcs.js';
import {bindDirectedReducer} from './pcdDirectedReducer.js';
import { caseRows, displacements, flangeMemberGroups, memberSections } from './pcdLoadCaseRows.js';
import { solveEquipmentFromCases } from './equipmentFromCases.js';
import {bindPtsRigidBodies} from './pcdPtsRigid.js';
import {sourcePtsRigidIssue} from '../../core/geometry/adapters/uxmlPtsRigid.js';
import {orientRigidMembers} from '../model/rigidMembers.js';
import {bindPtsReducerBodies} from './pcdPtsReducer.js';
import {sourcePtsReducerIssue} from '../../core/geometry/adapters/uxmlPtsReducer.js';
import {bindPtsTeeBodies} from './pcdPtsTee.js';
import {sourcePtsTeeProcessIssue} from '../../core/geometry/adapters/uxmlPtsTee.js';
import {sourceProcessPressureIssue,sourcePtsElbowIssue} from '../../core/geometry/adapters/uxmlProcess.js';
import {ptsSourceGradeCurves,ptsStraightSourceRoute,PTS_GRADE_CURVE_SOURCE} from './ptsSourceProcessBasis.js';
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
const normalAxisOf=(s,v)=>s.bilateralVerticalAxis?.toLowerCase()??v;
const isContact = (s, v) => CONTACT_TYPES.has(lower(s.type)) && s.restraint?.[normalAxisOf(s,v)] === true && !(s.spring_N_per_mm > 0) && (!s.bilateralVerticalAxis || s.frictionFactor>0);

// #51: per-member operating temperature and pressure carried on the model's own segments
// (`segment.meta.operating`). Used only when WT-01's imported member process is off, so a member
// never gets both.
function caseMemberInputs(geometry, params, axialBasis) {
  const install_F = Number(params.installTemp_F ?? 70), install = (install_F - 32) * 5 / 9;
  const curveAlpha = (T_C) => (params.expansionMaterial ? meanAlpha_in_in_F(params.expansionMaterial, install_F, T_C * 9 / 5 + 32) : null);
  const overrides = {};
  const pressureOverrides = {};
  for (const segment of geometry.segments) {
    if (segment.type === 'RIGID') continue;
    const load = segment.meta.operating;
    if (Number.isFinite(load?.temperature_C)) {
      const alpha = load.meanExpansion_per_C ?? (curveAlpha(load.temperature_C) ?? Number(params.alpha_in_in_F)) * 9 / 5;
      overrides[segment.id] = { thermalStrain: alpha * (load.temperature_C - install) };
    }
    if (Number.isFinite(load?.pressure_barg)) {
      pressureOverrides[segment.id] = { internalMPa: load.pressure_barg / 10, axialBasis };
    }
  }
  return { overrides, pressureOverrides };
}

/** Frame input with rests as contacts, and the PCD case list. Plain data. */
export function loadCaseInput(model = {}, { verticalAxis = 'Z', params = {}, movements_in = {}, occasional = null, pressure_MPa = 0, pressureAxialBasis = 'CLOSED_END_EXTENSION', poisson, code = null, elbows = 'ARCS', includeFriction = true, useMemberProcess = false, usePtsSourceGradeCurves = false, componentStiffnessChoices = {}, sourceMechanics = null, sourceMemberElastic = null, preserveVerifiedSubMillimetreSpans = false, twoWayRests = false, frictionMultipliers = null, tangentialStiffnessNPerMm = null, solverId = 'piping-load-cases' } = {}) {
  const v = verticalAxis.toLowerCase();
  const input = frameInput(model, verticalAxis);
  if(input.invalidSprings.length) throw Error(invalidSpringMessage(input.invalidSprings));
  const { find, acceleration, anchorSprings } = input;
  const anchored = new Set((model.supports || []).filter((s) => lower(s.type) === 'anchor').map((s) => find(s.nodeId)));
  const nodeOverrides = {}, contactSupports = new Map(), notes = [];
  for (const s of model.supports || []) {
    const id = find(s.nodeId);
    if (twoWayRests || !isContact(s, v) || anchored.has(id)) continue; // twoWayRests: Flexibility (PCD), which has no contact
    if (contactSupports.has(id)) { notes.push(`Supports ${contactSupports.get(id).id} and ${s.id} share one point; ${contactSupports.get(id).id}'s gap and friction are used.`); continue; }
    const axis=normalAxisOf(s,v),bilateral=Boolean(s.bilateralVerticalAxis);
    if(bilateral&&s.gap_mm>0)throw Error('Two-way friction restraint '+s.id+' requires zero normal gap.');
    contactSupports.set(id, s);
    nodeOverrides[id] = { contact: { axis, sign: 1, ...(bilateral?{bilateral:true}:{}), gapMm: Math.max(0, Number(s.gap_mm) || 0), frictionCoefficient: includeFriction ? Math.max(0, Number(s.frictionFactor) || 0) : 0 } };
  }
  const nodes = input.geometry.nodes.map((n) => (contactSupports.has(n.id)
    ? { ...n, meta: { ...n.meta, sketcherSupport: { restraint: { ...n.meta.sketcherSupport.restraint, [nodeOverrides[n.id].contact.axis]: false } } } }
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
  if(solverId==='piping-load-cases'&&!twoWayRests){
    const factors=normalizeCaseFriction(frictionMultipliers,notes);
    for(const c of cases){
      const override=factors[c.id], applied=override??1;
      if(override===undefined)continue;
      c.friction={override,applied,contacts:contactSupports.size};
      if(applied===1)continue; // Exact legacy input for the neutral override.
      const changed=Object.fromEntries([...contactSupports.keys()].map(id=>{
        const contact=nodeOverrides[id].contact;
        const effective=contact.frictionCoefficient*applied;
        if(!Number.isFinite(effective))throw Error(c.id+': friction multiplier produces a non-finite coefficient.');
        return [id,{contact:{...contact,frictionCoefficient:effective}}];
      }));
      c.settings={...c.settings,nodeOverrides:{...c.settings?.nodeOverrides,...changed}};
    }
  }
  const pressure = { internalMPa: Math.max(0, Number(pressure_MPa) || 0), axialBasis: pressureAxialBasis };
  const kt=solverId==='piping-load-cases'&&!twoWayRests?normalizeTangentialStiffness(tangentialStiffnessNPerMm,notes):null;
  const baseSettings = { ...(kt==null?{}:{tangentialStiffnessNPerMm:kt}), accelerationMmS2: acceleration, thermalEnabled: true, fluidDensityKgM3: 0, insulationMm: 0, linearSolver: 'auto', nodeOverrides,
    ...(!useMemberProcess?{modulusMPa:E_MPa,thermalStrain,pressure}:{}),
    ...(poisson != null ? { poisson } : {}),
  };
  let geometry = { ...input.geometry, nodes }, corners = new Map();
  const reducerIds=new Set((model.segments??[]).filter(s=>s.sourceReducer).map(s=>s.id));
  const processMissing=[],processBasisIssues=[];
  if(useMemberProcess){
    const members=new Map((model.segments??[]).map(s=>[s.id,s]));
    geometry={...geometry,segments:geometry.segments.map(s=>{
      const member=members.get(s.id),source=member?.sourceProcess;
      const {temperature_C,pressure_MPa,corrosion_mm}=source??{};
      if(source?.format!=='UXML'||!Number.isFinite(temperature_C)||temperature_C<=-273.15||
        !Number.isFinite(pressure_MPa)||pressure_MPa<0){processMissing.push(s.id);return s;}
      const issue=sourceProcessPressureIssue(source)??sourcePtsTeeProcessIssue(source)??sourcePtsReducerIssue(source)??sourcePtsRigidIssue(source);
      if(issue)processBasisIssues.push(s.id+': '+issue);
      if(source.ptsElbow)processBasisIssues.push(s.id+': original PTS elbow has no recovered overlay arc; its mass and factor ownership cannot be inferred from a split chord.');
      if(Number.isFinite(source.temperatureInstall_C)&&Math.abs(params.installTemp_F-(source.temperatureInstall_C*9/5+32))>1e-6)
        notes.push(s.id+': project installation temperature differs from retained source '+source.temperatureInstall_C+' °C; selected project basis used.');
      const elastic=sourceMemberElastic?.get(s.id);
      const ptsCurves=usePtsSourceGradeCurves?ptsSourceGradeCurves(member,params.installTemp_F):null;
      if(usePtsSourceGradeCurves&&(!ptsCurves||elastic||sourceMechanics&&Object.keys(sourceMechanics).length))
        processBasisIssues.push(s.id+': PTS grade-screening option needs exact A106-B source PIPE, matching installation temperature, explicit zero external/closed-end pressure, and no competing source mechanics.');
      return {...s,material:member.pipe.material,meta:{...s.meta,
        ...(elastic?{modulusMPa:elastic.E_MPa,shearModulusMPa:elastic.G_MPa,poisson:elastic.poisson}:{}),
        tInstall:params.installTemp_F,tOperate:temperature_C*9/5+32,sourceProcess:source,
        ...(ptsCurves?{materialCurves:ptsCurves}:{}),
        pressure:{internalMPa:pressure_MPa,axialBasis:'CLOSED_END_EXTENSION'},
        ...(Number.isFinite(corrosion_mm)&&corrosion_mm>=0?{sourceCorrosionMm:corrosion_mm}:{}),
      }};
    })};
    notes.push('PCD case uses imported per-member T1/P1, project installation temperature and PCD material curves; no global operating temperature or pressure was substituted.');
  }
  if(useMemberProcess&&solverId==='piping-load-cases')geometry=bindSourceStiffness(geometry,model,notes,componentStiffnessChoices);
  const sourceElbows=new Map();
  const explicitSource=Object.entries(model.nodes??{}).some(([id,n])=>{
    const meta=n.raw?.rawProperties?.sketcherSourceMeta;
    return meta?.sourceTopology==='uxml-source-node-ids/v1'||(id.startsWith('N:')&&meta?.sourceRoles);
  });
  if(useMemberProcess||explicitSource)for(const [id,n] of Object.entries(model.nodes??{})){
    const raw=n.raw?.rawProperties?.sketcherSourceMeta?.uxmlElbows;
    if(raw?.length)sourceElbows.set(input.find(id),[...(sourceElbows.get(input.find(id))??[]),...raw]);
  }
  if(useMemberProcess){
    for(const group of sourceElbows.values())for(const record of group){
      const issue=sourceProcessPressureIssue(record.process)??sourcePtsElbowIssue(record.process,record.corner,record.tangents);
      if(issue)processBasisIssues.push(record.sourceId+': '+issue);
    }
    if(usePtsSourceGradeCurves&&(sourceElbows.size||!ptsStraightSourceRoute(geometry)))processBasisIssues.push('PTS grade-screening option supports only a connected straight source PIPE chain, without source elbows.');
    if(usePtsSourceGradeCurves)notes.push(PTS_GRADE_CURVE_SOURCE+'; exact original grade alias option, not code qualification.');
  }
  if (elbows !== 'CHORDS') {
    // A corner with a support, movement or point mass stays sharp (S6c, pcdArcs.js).
    const keep = new Set(nodes.filter((n) => Object.values(n.meta.sketcherSupport?.restraint || {}).some(Boolean) || n.meta.springs || n.meta.massKg > 0 || nodeOverrides[n.id]).map((n) => n.id));
    for(const s of geometry.segments)if(s.meta.sourceStiffness||s.meta.stiffnessOnly||reducerIds.has(s.id)){keep.add(s.startNodeId);keep.add(s.endNodeId);}
    const arcs = elbowArcs(geometry, { keep, fitting: model.fittingData || {},
      sourceElbows:useMemberProcess||explicitSource?sourceElbows:null,useSourceProcess:useMemberProcess,installationF:params.installTemp_F,preserveVerifiedSubMillimetreSpans });
    if(useMemberProcess&&sourceElbows.size===0)notes.push('No declared elbow tangents loaded. The source member case keeps sharp corners; reimport UXML to recover any available elbow evidence.');
    ({ geometry, corners } = arcs);
    notes.push(...arcs.notes);
  }
  if(useMemberProcess)for(const group of sourceElbows.values())for(const record of group){
    if(record.process?.ptsElbow?.massBasis==='EXPLICIT_SOURCE_DRY_BODY'&&!geometry.segments.some(s=>s.meta.elbow?.sourceElbowId===record.sourceId&&s.meta.sourceElbowDryMass_kg===record.process.ptsElbow.dryMass_kg))
      processBasisIssues.push(record.sourceId+': declared source elbow body mass has no verified physical arc; do not replace it with a corner.');
  }
  if(useMemberProcess&&solverId==='piping-load-cases'){
    const members=new Map((model.segments??[]).map(s=>[s.id,s]));
    geometry={...geometry,segments:geometry.segments.map(s=>bindDirectedReducer(s,members.get(s.id),notes))};
  }
  let sourceTeeAssemblies=[],sourcePtsReducers=[],sourcePtsRigids=[];
  if(useMemberProcess){const rigids=bindPtsRigidBodies(geometry,model,params.installTemp_F);geometry=rigids.receipts.length?{...rigids.geometry,segments:orientRigidMembers(rigids.geometry.segments)}:rigids.geometry;processBasisIssues.push(...rigids.issues);sourcePtsRigids=rigids.receipts;if(sourcePtsRigids.length)notes.push('Original PTS exact rigid body link, declared dry mass once; assumed midpoint COG as original, physical COG/inertia and local code withheld.');
    const reducers=bindPtsReducerBodies(geometry,model,params.installTemp_F);geometry=reducers.geometry;processBasisIssues.push(...reducers.issues);sourcePtsReducers=reducers.receipts;if(sourcePtsReducers.length)notes.push('Original PTS concentric reducer body and tapered gravity stiffness/mass retained. Partial mechanical result; taper pressure extension and local component code stress withheld.');
    const bound=bindPtsTeeBodies(geometry,model,params.installTemp_F);geometry=bound.geometry;processBasisIssues.push(...bound.issues);sourceTeeAssemblies=bound.receipts;
    if(sourceTeeAssemblies.length)notes.push('Original PTS tee dry body allocated once over exact developed ports; nominal straight-arm stiffness only. Local fitting/code stress withheld.');
  }
  const built = { ...input, solverId, geometry, corners, cases, ranges: [], baseSettings, contactSupports, springBaseMoves, verticalAxis, E_MPa, thermalStrain, notes, useMemberProcess, processMissing,processBasisIssues,usePtsSourceGradeCurves,sourceTeeAssemblies,sourcePtsReducers,sourcePtsRigids };
  const setup = codeSetup(model, built, code);
  const assembled=setup?{ ...built, geometry: setup.geometry, ranges: setup.ranges, baseSettings: { ...baseSettings, ...setup.settings }, setup }:{...built,setup};
  const result = sourceStiffnessCases(useMemberProcess&&solverId==='piping-load-cases'&&!processMissing.length&&
    Number.isFinite(params.installTemp_F)&&params.installTemp_F>-459.67
    ?applySourceMechanics(assembled,sourceMechanics,params.installTemp_F):assembled);
  if (!useMemberProcess) {
    const { overrides, pressureOverrides } = caseMemberInputs(result.geometry, params, pressureAxialBasis);
    const ope = result.cases.find((c) => c.id === 'OPE');
    if (ope && Object.keys(overrides).length) ope.settings = { ...ope.settings, memberCaseOverrides: overrides };
    if (Object.keys(pressureOverrides).length) result.baseSettings = { ...result.baseSettings, pressureOverrides };
  }
  return result;
}

const contactConverged=frame=>frame?.results?.contactConverged!==false;
const CONTACT_RETRY_BUDGETS=[160,320];

function runCases(input, softAt = [], retry = {}) {
  const springs = { rx: SOFT_ROTATION_NMM_PER_RAD, ry: SOFT_ROTATION_NMM_PER_RAD, rz: SOFT_ROTATION_NMM_PER_RAD };
  const nodeOverrides = { ...input.baseSettings.nodeOverrides };
  for (const id of softAt) nodeOverrides[id] = { ...nodeOverrides[id], springs: { ...springs, ...input.anchorSprings?.get(id) } };
  const cases=input.cases.map(c=>retry[c.id]?{...c,settings:{...c.settings,contactMaxIterations:retry[c.id]}}:c);
  return runPcdSolver(input.solverId, { geometry: input.geometry, cases, ranges: input.ranges, baseSettings: { ...input.baseSettings, nodeOverrides } });
}

// Load cases reports freeResidualMax; Flexibility (PCD) reports its equilibrium residual in diagnostics.
const residualOf = (r) => r?.freeResidualMax ?? r?.diagnostics?.equilibriumResidualScaledN ?? Infinity;
const solvedCase = (c, tolN) => c?.frame && c.status !== 'UNDEFINED' && Math.abs(residualOf(c.frame.results)) <= tolN;
// #51: recover the whole moving-base reaction for support rows and equipment wrenches.
function withSpringBaseReactions(run, input) {
  const ope = run?.results?.cases?.OPE?.frame?.results?.nodeResults;
  if (!ope) return run;
  for (const [id, { loads }] of Object.entries(input.springBaseMoves || {})) {
    const node = ope[id];
    if (node) node.reaction = node.reaction.map((reaction, i) => reaction + (loads[DOF_KEYS[i]] ?? 0));
  }
  return run;
}

export function describeFailedPcdCase(failed,tolN){
  const frame=failed?.frame;
  const residual=Math.abs(residualOf(frame?.results));
  if(Number.isFinite(residual)&&residual>tolN)
    return 'Free-DOF equilibrium residual '+residual.toPrecision(4)+' N exceeds the '+tolN.toPrecision(4)+' N limit. Results were withheld.';
  return failed?.warnings?.at(-1)??frame?.warnings?.at(-1)??'The pipe may be free to move; check the supports.';
}

/**
 * @param {object} model 3D Calc model contract (mm)
 * @param {object} options verticalAxis; params {E_psi, alpha_in_in_F, deltaT_F}; movements_in {nodeId: {x, y, z}} in inches;
 *   occasional {enabled, gx, gy, gz}; pressure_MPa; code (model/codeAllowables.js) to add code stress;
 *   elbows 'ARCS' | 'CHORDS'; twoWayRests and solverId for Flexibility (PCD) (pcdFlexibility.js);
 *   flangeIds: also return each case's forces in those members (flanges/solveFlangeChecks.js)
 */
export function solvePcdLoadCases(model = {}, options = {}) {
  const out = { methodId: LOAD_CASES_METHOD_ID, status: 'UNDEFINED', cases: [], anchors: {}, notes: [], message: null };
  const invalidSprings=invalidSpringSupports(model);
  if(invalidSprings.length) return {...out,message:invalidSpringMessage(invalidSprings)};
  if (options.includeFriction === false && !options.twoWayRests) out.includeFriction = false;
  const input = loadCaseInput(model, options);
  out.notes.push(...input.notes);
  const equipmentResults = (run, softRotationSprings = false, unavailability) => options.equipment ? {
    equipmentLoads: solveEquipmentFromCases({ input, run, equipment: options.equipment, residualToleranceN: Math.max(0.01, 1e-6 * [...input.masses.values()].reduce((sum, m) => sum + m.knownWeight_N, 0)), softRotationSprings, unavailability }),
  } : {};
  if (input.missingSection.length) { const message = `${input.missingSection.length} segment(s) have no pipe size, so the frame cannot be built.`; return { ...out, message, ...equipmentResults(null, false, message) }; }
  if(input.useMemberProcess){
    if(!Number.isFinite(options.params?.installTemp_F)||options.params.installTemp_F<=-459.67)
      return {...out,message:'Enter the actual installation temperature to use imported member temperatures.'};
    if(input.processBasisIssues.length)return {...out,message:'Unsupported imported process basis: '+input.processBasisIssues.join('; ')+'. No substitute result.'};
    if(input.processMissing.length)return {...out,message:'Missing or invalid imported T1/P1 on: '+input.processMissing.join(', ')+'. No global values were substituted.'};
  }
  if (!input.useMemberProcess&&(!(input.E_MPa > 0) || !Number.isFinite(input.thermalStrain))) return { ...out, message: 'E, the expansion rate or the temperature change is missing.' };
  const weight = [...input.masses.values()].reduce((sum, m) => sum + m.knownWeight_N, 0);
  const tolN = Math.max(0.01, 1e-6 * weight);
  // Re-evaluate equilibrium using physical beam deformations when the source
  // model supplies member properties. The existing numerical limit is unchanged.
  // Leave a numerical margin for independently accumulating the global wrench.
  // This is the correction target, not a change to the whole-model acceptance limit.
  if(input.useMemberProcess&&input.solverId==='piping-load-cases')input.baseSettings.elasticResidualTolerance=tolN/1000;
  const allSolved = (run) => input.cases.every((c) => solvedCase(run.results?.cases?.[c.id], tolN));
  const primary = runCases(input);
  let run = primary, soft = false;
  if (!allSolved(run)) { run = runCases(input, input.supportedIds); soft = allSolved(run); }
  if (!allSolved(run)) {
    const failed = input.cases.map((c) => run.results?.cases?.[c.id]).find((c) => !solvedCase(c, tolN));
    const failedCaseId = input.cases.find((c) => !solvedCase(run.results?.cases?.[c.id], tolN))?.id;
    const message = `The ${failedCaseId ?? 'load'} case could not be solved: ${describeFailedPcdCase(failed,tolN)}`;
    return { ...out, failedCaseId, message, ...equipmentResults(withSpringBaseReactions(primary, input), false, message) };
  }
  let retry={};
  if(input.solverId==='piping-load-cases'&&[...input.contactSupports.values()].some(s=>s.frictionFactor>0)){
    for(const budget of CONTACT_RETRY_BUDGETS){
      const unsettled=input.cases.filter(c=>!contactConverged(run.results.cases[c.id]?.frame));
      if(!unsettled.length)break;
      const trial={...retry,...Object.fromEntries(unsettled.map(c=>[c.id,budget]))};
      const candidate=runCases(input,soft?input.supportedIds:[],trial);
      if(!allSolved(candidate))break;
      retry=trial;
      run=candidate;
    }
  }
  withSpringBaseReactions(run, input);
  if (soft) out.notes.push('The supports alone let the pipe spin about its own axis, so a very soft rotation spring (1 N·m/rad) was added at each support.');
  const flangeMembers = options.flangeIds && flangeMemberGroups(input.setup, options.flangeIds);
  for (const c of input.cases) {
    const frame = run.results.cases[c.id].frame;
    const settled=contactConverged(frame);
    const states=frame.results.contact?.records??Object.values(frame.results.contactResults??{});
    const contact=typeof frame.results.contactConverged==='boolean'?{
      converged:settled,iterations:frame.results.contact?.iterations??frame.results.contactIterations??null,
      ...(frame.results.contact?.coupledFriction?{coupledFriction:frame.results.contact.coupledFriction}:{}),
      iterationBudget:retry[c.id]??80,equilibriumResidualN:residualOf(frame.results),
      states:settled?states.map(s=>({nodeId:s.nodeId,mode:s.mode,normalReaction_N:s.normalReactionN,
        frictionLimit_N:s.frictionLimitN,...(s.bilateral?{bilateral:true,normalMagnitude_N:Math.abs(s.normalReactionN)}:{}),friction_N:s.frictionGlobalN,slip_mm:s.slipGlobalMm})):[],
    }:null;
    if(!settled)out.notes.push(c.id+': contact did not converge; reactions, movements and dependent stresses were withheld.');
    else if(retry[c.id])out.notes.push(c.id+': unchanged contact laws and tolerances converged after extending the iteration budget to '+retry[c.id]+'.');
    const kt=input.baseSettings.tangentialStiffnessNPerMm;
    const stiffness=kt==null?null:{requestedNPerMm:kt,appliedNPerMm:settled&&states.some(s=>s.active&&s.tangentialStiffnessNPerMm===kt&&s.frictionLimitN>0)?kt:null,
      activeContacts:settled?states.filter(s=>s.active&&s.tangentialStiffnessNPerMm===kt&&s.frictionLimitN>0).length:null,model:frame.results.contact?.model??null};
    const sections = settled&&flangeMembers ? { sections: memberSections(frame.results, options.flangeIds, flangeMembers, input.geometry) } : {}; // S8a flange check
    if(input.useMemberProcess){
      (out.memberProcess??={installation_F:options.params.installTemp_F,caseInputs:{}}).caseInputs[c.id]=Object.entries(frame.results.elementResults??{}).map(([memberId,result])=>({
        memberId,operating_F:result.propertyTrace?.operatingF??null,pressure_MPa:result.pressure?.internalMPa??null,
        ...(input.usePtsSourceGradeCurves?{materialSource:result.propertyTrace?.materialSource??null,externalPressure_MPa:result.pressure?.externalMPa??null,pressureAxialBasis:result.pressure?.axialBasis??null}:{}),
        thermalStrain:result.thermalStrain??null,
      }));
    }
    out.cases.push({id:c.id,label:CASE_LABELS[c.id],status:frame.status,
      contactConverged:typeof frame.results.contactConverged==='boolean'?frame.results.contactConverged:null,freeResidual_N:residualOf(frame.results),
      ...(contact?{contact}:{}),
      ...(stiffness?{tangentialStiffness:stiffness}:{}),
      ...(c.friction?{friction:c.friction}:{}),
      ...(frame.results.elasticResidualRefinement?{equilibrium:{...frame.results.elasticResidualRefinement,wrench:frame.results.equilibriumWrench}}:{}),
      rows:settled?caseRows(model,input,frame):[],
      nodeDisplacements:settled?displacements(model,input,frame):{},
      ...(settled&&input.geometry.segments.some(s=>s.meta?.arc)?{reviewArcStations:arcMovementStations(input,frame)}:{}),
      ...(settled&&input.geometry.segments.some(s=>s.type==='RIGID'||s.meta?.rigid===true)?{reviewRigidStations:rigidMovementStations(input,frame)}:{}),...sections,
    });
  }
  // WT-01 SP-06: per spring, installed (cold) load, operating (hot) load and the load variation
  // |hot - cold| / hot; MSS SP-58 practice keeps it at or below 25%.
  const vAxis=(options.verticalAxis||'Z').toUpperCase(),opeRows=out.cases.find(c=>c.id==='OPE')?.rows||[];
  out.springs=(model.supports||[]).filter(s=>lower(s.type)==='spring'&&s.spring_N_per_mm>0).map(s=>{
    const hot=opeRows.find(r=>r.supportId===s.id)?.F_N?.[vAxis],installed=s.spring_preload_N!==undefined?s.spring_preload_N:s.springPreload_N,cold=Number.isFinite(installed)&&installed>=0?installed:null;
    const variation=cold!=null&&Number.isFinite(hot)&&Math.abs(hot)>1e-9?Math.abs(hot-cold)/Math.abs(hot):null;
    if(variation>0.25)out.notes.push('Spring '+s.id+': load variation '+Math.round(variation*100)+'% (installed '+Math.round(cold)+' N, operating '+Math.round(hot)+' N) is above 25%; consider a stiffer or a constant-load hanger.');
    return {supportId:s.id,nodeId:s.nodeId,rate_N_per_mm:s.spring_N_per_mm,installed_N:cold,operating_N:Number.isFinite(hot)?hot:null,variation};
  });
  const cold=run.results.cases.SUS.frame,hot=run.results.cases.OPE.frame;
  const sus=cold.results.nodeResults,ope=hot.results.nodeResults;
  // S5a: hot reactions. The member-process case already solves with each member's own hot E.
  const hotRatio=!input.useMemberProcess&&contactConverged(cold)&&contactConverged(hot)&&options.params?.hotModulusRatio;
  if(hotRatio){
    const coldRows=new Map(out.cases.find(c=>c.id==='SUS').rows.map(r=>[r.supportId,r]));
    const mix=(a,b)=>Object.fromEntries(AXES.map(k=>[k,hotReaction([a[k]],[b[k]],hotRatio)[0]]));
    out.hotReactions={ratio:hotRatio,rows:out.cases.find(c=>c.id==='OPE').rows.filter(r=>coldRows.has(r.supportId)).map(r=>({
      supportId:r.supportId,nodeId:r.nodeId,F_N:mix(coldRows.get(r.supportId).F_N,r.F_N),M_Nm:mix(coldRows.get(r.supportId).M_Nm,r.M_Nm)}))};
  }
  if(contactConverged(hot))for (const s of model.supports || []) {
    if (lower(s.type) !== 'anchor') continue;
    const id=input.find(s.nodeId);
    out.anchors[s.nodeId]={operating:loadOnAnchor(ope[id].reaction),
      ...(contactConverged(cold)?{heat:loadOnAnchor(ope[id].reaction.map((x,i)=>x-sus[id].reaction[i]))}:{}),
      ...(hotRatio?{hot:loadOnAnchor(hotReaction(sus[id].reaction,ope[id].reaction,hotRatio))}:{}),
    };
  }
  if(input.useMemberProcess&&out.memberProcess){
    const actualMassKg=cold.results.totalMassKg;
    out.memberProcess.solverKnownGravityWeight_N=(Number.isFinite(actualMassKg)?actualMassKg:
      [...input.geometry.segments,...input.geometry.nodes].reduce((mass,item)=>mass+(item.meta.massKg??0),0))*G_MM_S2/1000;
    out.memberProcess.elbows=input.geometry.segments.filter(s=>s.meta.elbow?.sourceElbowId)
      .map(s=>({id:s.meta.elbow.sourceElbowId,solverMemberId:s.id,radius_mm:s.meta.elbow.radius_mm,
        angle_deg:s.meta.elbow.angle_deg,tangentNodeIds:[s.startNodeId,s.endNodeId],pressure_MPa:s.meta.pressure.internalMPa,
        operating_F:s.meta.tOperate,arcMass_kg:s.meta.massKg,
        ...(s.meta.sourceElbowMassBasis?{dryMass_kg:s.meta.sourceElbowDryMass_kg,massBasis:s.meta.sourceElbowMassBasis,fluidMass_kg:s.meta.sourceElbowFluidMass_kg,insulationMass_kg:s.meta.sourceElbowInsulationMass_kg}:{}),
        ...(s.meta.elbow.sourceTangentAnchors?{sourceTangentAnchors:s.meta.elbow.sourceTangentAnchors}:{}),
      }));
    if(input.sourceTeeAssemblies?.length)out.memberProcess.sourceTeeAssemblies=input.sourceTeeAssemblies;
    if(input.sourcePtsReducers?.length)out.memberProcess.sourcePtsReducers=input.sourcePtsReducers;
    if(input.sourcePtsRigids?.length)out.memberProcess.sourcePtsRigids=input.sourcePtsRigids;
    if(out.memberProcess.elbows.length)
      out.notes.push('Support-load weight rows show the original route pieces. The PCD frame removes tangent cutbacks and uses each physical source arc; the exported result lists its actual known gravity weight separately.');
  }
  // A physical source fitting case may differ from the drawn route rows.
  // Independently sum its actual compiled mass inputs (not reactions), and
  // compare to the worker's total before using the physical basis in summary.
  if(input.useMemberProcess&&out.memberProcess&&(out.memberProcess.sourceTeeAssemblies?.length||out.memberProcess.sourcePtsReducers?.length||out.memberProcess.sourcePtsRigids?.length||out.memberProcess.elbows.some(e=>e.massBasis==='EXPLICIT_SOURCE_DRY_BODY'))){
    const replaced=new Set([...(out.memberProcess.sourceTeeAssemblies??[]).flatMap(t=>t.arms.map(a=>a.memberId)),...(out.memberProcess.sourcePtsReducers??[]).map(r=>r.memberId),...(out.memberProcess.sourcePtsRigids??[]).map(r=>r.memberId)]);
    if([...input.masses].every(([id,m])=>!m.incomplete||replaced.has(id))&&input.geometry.nodes.every(n=>!(n.meta?.massKg>0))){
      const rows=input.geometry.segments.map(s=>({memberId:s.id,sourceId:s.meta.elbow?.sourceElbowId??s.meta.sourceProcess?.sourceComponentId??s.id,massKg:s.meta.sourcePtsReducerMass?.totalMass_kg??s.meta.massKg}));
      const total=rows.reduce((v,q)=>v+q.massKg,0),actual=cold.results.totalMassKg;
      if(rows.every(q=>Number.isFinite(q.massKg)&&q.massKg>=0)&&Number.isFinite(actual)&&Math.abs(total-actual)<=1e-7*Math.max(1,total)){
        out.memberProcess.physicalGravityLedger={basis:'CHECKED_PHYSICAL_SOURCE_MEMBER_MASSES',rows,totalMass_kg:total,totalWeight_N:total*G_MM_S2/1000,workerMass_kg:actual,drawnRowsDiffer:out.memberProcess.elbows.length>0};
      }
    }
  }
  if(input.sourceMechanicsAudit)out.sourceMechanicsAudit=input.sourceMechanicsAudit;
  if(input.stiffnessInputs)out.sourceStiffness=input.stiffnessInputs;
  out.code = codeResults(run, input.setup);
  if(input.useMemberProcess&&input.setup)out.stationAudit=pcdStationAudit(run,input,options.code?.edition);
  if (out.code?.some(category => category.rows.some(row => (row.warnings || []).some(message => /^Incomplete load basis/u.test(message))))) {
    const membraneOnly = Object.values(run.results.cases).some(item =>
      item.frame?.warnings?.some(message => /pressure membrane stress only/iu.test(message)));
    out.ratioBasis = membraneOnly
      ? 'PCD calculated stress using membrane-only pressure. Pressure extension and pressure-induced moments are omitted, so utilization ratios are unavailable.'
      : 'PCD calculated stress from a partial load basis. Utilization ratios are unavailable.';
  }
  return { ...out, status: out.cases.every((c) => c.status === 'CALCULATED') ? 'CALCULATED' : 'PARTIAL', basis: 'LOAD_CASES_PCD_OPE', E_MPa: input.useMemberProcess?null:input.E_MPa, thermalStrain: input.useMemberProcess?null:input.thermalStrain, softRotationSprings: soft, ...equipmentResults(run, soft) };
}

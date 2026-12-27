import { solveSpatialFrame } from '../../core/solvers/frame/solveSpatialFrame.js';
import { segmentMass, segmentLoadRow, MASS_FORMULAS, GRAVITY_M_S2 } from './segmentMass.js';
import { finishSupportLoads } from './supportLoadResult.js';
import { orientRigidMembers } from '../model/rigidMembers.js';

export const FRAME_METHOD_ID = 'SL-F-SPATIAL-FRAME-WEIGHT';
/**
 * The solver behind the frame method. Simplified's own frame is the default; the PCD frame
 * (pcdFrameSupportLoads.js, step S3) passes its own, so this file never loads the PCD copy.
 * solve(geometry, settings) returns { status, warnings, nodeResults, freeForceResidualN }.
 */
export const SIMPLIFIED_FRAME_ENGINE = Object.freeze({
  methodId: FRAME_METHOD_ID,
  upstreamMethod: 'Simplified SPATIAL_LINEAR_ELASTIC_FRAME',
  solve: (geometry, settings) => solveSpatialFrame(geometry, settings),
});
const AXES = ['x', 'y', 'z'];
const ROT = ['rx', 'ry', 'rz'];
const E_MPA = 203000; // legacy weight-case stiffness basis
const SOFT_ROTATION_NMM_PER_RAD = 1000; // 1 N·m/rad: only when the model would otherwise spin freely
const COINCIDENT_MM = 1e-6;
// An anchor holds all six directions except where an elastic rate replaces a rigid DOF.
// Legacy Sketcher anchor flags leave rx/ry/rz unticked.
const holdsAll = (support) => String(support.type || '').toLowerCase() === 'anchor';

function point(node) { const p = node?.point || {}; return [p.x_mm, p.y_mm, p.z_mm].map(Number); }

/** Merges the two ends of every zero-length segment (a point component) into one frame node. */
function collapseCoincident(model) {
  const parent = new Map(Object.keys(model.nodes || {}).map((id) => [id, id]));
  const find = (id) => { while (parent.get(id) !== id) id = parent.get(id); return id; };
  const pointSegments = [];
  for (const s of model.segments || []) {
    const a = point(model.nodes[s.startNode]), b = point(model.nodes[s.endNode]);
    if (Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) <= COINCIDENT_MM) { parent.set(find(s.endNode), find(s.startNode)); pointSegments.push(s); }
  }
  return { find, pointSegments: new Set(pointSegments.map((s) => s.id)) };
}

function buildGeometry(model, verticalAxis, supportMap, find, pointSegments, masses, exactRigids) {
  const nodeMass = new Map(), restraintOf = new Map();
  for (const s of model.segments || []) if (pointSegments.has(s.id)) nodeMass.set(find(s.startNode), (nodeMass.get(find(s.startNode)) || 0) + masses.get(s.id).knownMass_kg);
  // A spring support (S4a) holds the vertical through its rate instead of rigidly.
  // WT-01 SP-06: a variable spring's installed (cold) load is an upward force at its node in
  // every case with weight; its rate stays a stiffness (load = preload + k x movement).
  const v = verticalAxis.toLowerCase(), springOf = new Map(), preloadOf = new Map(), anchored = new Set();
  const anchorSprings = new Map();
  for (const support of supportMap.values()) {
    const id = find(support.nodeId), held = restraintOf.get(id) || {};
    const anchor = holdsAll(support), rates = anchorSprings.get(id) ?? {};
    for (const axis of [...AXES, ...ROT]) {
      const rate = anchor ? support.anchorSpringRates?.[axis] : null;
      if (rate > 0) rates[axis] = (rates[axis] ?? 0) + rate;
      else if (anchor || support.restraint?.[axis] === true) held[axis] = true;
    }
    if (Object.keys(rates).length) anchorSprings.set(id, rates);
    restraintOf.set(id, held);
    if (anchor) anchored.add(id);
    if (Number.isFinite(support.spring_N_per_mm) && support.spring_N_per_mm > 0) {
      springOf.set(id, (springOf.get(id) || 0) + support.spring_N_per_mm);
      if (Number.isFinite(support.spring_preload_N) && support.spring_preload_N >= 0) preloadOf.set(id, (preloadOf.get(id) ?? 0) + support.spring_preload_N);
    }
  }
  for (const id of springOf.keys()) if (!anchored.has(id)) restraintOf.get(id)[v] = false;
  for (const id of anchored) preloadOf.delete(id);
  for (const [id, rates] of anchorSprings) {
    for (const axis of Object.keys(rates)) if (restraintOf.get(id)[axis]) delete rates[axis];
  }
  const ids = [...new Set(Object.keys(model.nodes || {}).map(find))];
  const meta = (id) => ({ sketcherSupport: { restraint: restraintOf.get(id) || {} },
    ...(springOf.has(id) || anchorSprings.has(id) ? { springs: {
      ...anchorSprings.get(id), ...(springOf.has(id) ? { [v]: (anchorSprings.get(id)?.[v] ?? 0) + springOf.get(id) } : {}),
    } } : {}),
    ...(preloadOf.get(id) > 0 ? { loads: { [v]: preloadOf.get(id) } } : {}), massKg: nodeMass.get(id) || 0 });
  const nodes = ids.map((id) => { const [x, y, z] = point(model.nodes[id]); return { id, x, y, z, meta: meta(id) }; });
  const segments = (model.segments || []).filter((s) => !pointSegments.has(s.id)).map((s) => {
    const { arc, bendFactors, sectionWallFactor, sectionWallBasis } = s.raw || {};
    const wall = s.pipe?.wall_mm;
    const effectiveWall = Number.isFinite(sectionWallFactor) && sectionWallFactor > 0 ? wall * sectionWallFactor : wall;
    const effectiveOD = sectionWallBasis === 'FIXED_BORE' ? s.pipe?.od_mm + 2 * (effectiveWall - wall) : s.pipe?.od_mm;
    const outlet = s.reducerOutlet;
    const rigid = exactRigids && s.rigid === true;
    return { id: s.id, type: rigid ? 'RIGID' : arc ? 'ELBOW' : outlet ? 'REDUCER' : 'PIPE', startNodeId: find(s.startNode), endNodeId: find(s.endNode),
      meta: { pipe: { od_mm: effectiveOD, wall_mm: effectiveWall }, massKg: masses.get(s.id).knownMass_kg,
        fluidDensityKgM3: 0, insulationMm: 0, ...(rigid ? { massCenterFraction: 0.5 } : {}),
        ...(arc ? { arc, bendFactors } : {}),
        ...(outlet ? { outletOdMm: outlet.od_mm, outletWallMm: outlet.wall_mm } : {}),
        ...(s.componentStiffness ? { componentStiffness: s.componentStiffness } : {}),
        ...(s.operating?.temperature_C != null || s.operating?.pressure_barg != null ? { operating: s.operating } : {}) },
    };
  });
  const acceleration = [0, 0, 0]; acceleration[AXES.indexOf(verticalAxis.toLowerCase())] = -GRAVITY_M_S2 * 1000;
  return { geometry: { unit: 'mm', material: 'Carbon Steel', tInstall: 70, tOperate: 70, nodes, segments: orientRigidMembers(segments) }, acceleration,
    supportedIds: [...restraintOf.keys()], anchorSprings, preloadOf };
}

function solve(engine, geometry, acceleration, springsAt) {
  const springs = Object.fromEntries(ROT.map((k) => [k, SOFT_ROTATION_NMM_PER_RAD]));
  const nodeOverrides = Object.fromEntries(geometry.nodes.filter(node => springsAt.includes(node.id))
    .map(node => [node.id, { springs: { ...springs, ...node.meta.springs } }]));
  // Weight case only: E, no thermal strain, no density (each segment carries its own mass).
  return engine.solve(geometry, { accelerationMmS2: acceleration, modulusMPa: E_MPA, thermalStrain: 0, thermalEnabled: false, fluidDensityKgM3: 0, insulationMm: 0, linearSolver: 'auto', nodeOverrides });
}

// Explicit invalid input is never equivalent to an absent legacy preset.
// Null legacy fields are supported for the rigid-weight trial and unloaded
// spring; source-controlled springs are independently gated on complete law.
export function invalidSpringSupports(model = {}) {
  return (model.supports ?? []).filter(s => {
    if (String(s.type ?? '').toLowerCase() !== 'spring') return false;
    const rate = s.spring_N_per_mm;
    const preload = s.spring_preload_N !== undefined ? s.spring_preload_N : s.springPreload_N;
    return (s.invalidSpringInput?.length > 0)
      || (rate != null && (!Number.isFinite(rate) || rate <= 0))
      || (preload != null && (!Number.isFinite(preload) || preload < 0));
  });
}
export function invalidSpringMessage(supports) {
  return 'Invalid spring input at '+supports.map(s=>s.id??s.nodeId).join(', ')+': explicit rate must be finite and positive; installed upward preload must be finite and nonnegative.';
}

/** Frame input shared by every frame case: the weight case here, the heat case in nozzleFrameLoads.js. */
export function frameInput(model = {}, verticalAxis = 'Z', exactRigids = true) {
  const v = verticalAxis.toLowerCase();
  const supportMap = new Map((model.supports || []).map((s) => [s.nodeId, { supportId: s.id, nodeId: s.nodeId, type: s.type, restraint: s.restraint, anchorSpringRates: s.anchorSpringRates, frictionFactor: s.frictionFactor, spring_N_per_mm: s.spring_N_per_mm ?? null, spring_preload_N: s.spring_preload_N !== undefined ? s.spring_preload_N : s.springPreload_N ?? null, knownReaction_N: 0, incomplete: false, released: false, pullsDown: false, notVertical: s.restraint?.[v] === false, assignedSegments: [], routeIds: [] }]));
  const masses = new Map((model.segments || []).map((s) => [s.id, segmentMass(s)]));
  const { find, pointSegments } = collapseCoincident(model);
  const missingSection = (model.segments || []).filter(s =>
    !pointSegments.has(s.id) && !(exactRigids && s.rigid === true) && !(s.pipe?.od_mm > 0 && s.pipe?.wall_mm > 0));
  return { supportMap, masses, find, pointSegments, missingSection, invalidSprings: invalidSpringSupports(model), ...buildGeometry(model, verticalAxis, supportMap, find, pointSegments, masses, exactRigids) };
}

/**
 * Vertical support loads from a linear 3D frame (stiffness) solve of the weight case,
 * using the same segment weights as the other methods. Supports are two-way (a support
 * may pull down; it is flagged, not released) and hold only the directions they declare.
 */
export function solveFrameSupportLoads(model = {}, { verticalAxis = 'Z', engine = SIMPLIFIED_FRAME_ENGINE } = {}) {
  const methodId = engine.methodId;
  const vIndex = AXES.indexOf(verticalAxis.toLowerCase());
  const diagnostics = [];
  const { supportMap, masses, find, missingSection, geometry, acceleration, supportedIds, preloadOf, invalidSprings } = frameInput(model, verticalAxis, engine.exactRigids === true);
  if (!engine.exactRigids && model.segments?.some(segment => segment.rigid)) {
    diagnostics.push({ severity: 'warn', code: 'SUPPORT_LOAD_RIGIDS_AS_PIPE', message: 'This weight method treats rigid members as elastic pipe. Use Beam-element FEA for exact rigid behavior.' });
  }
  const incomplete = [...masses.values()].some((m) => m.incomplete);

  let result = { status: 'UNDEFINED', warnings: [] }, softSprings = false;
  if (invalidSprings.length) {
    for (const support of supportMap.values()) support.knownReaction_N = null;
    diagnostics.push({ severity: 'error', code: 'SUPPORT_LOAD_SPRING_INVALID', message: invalidSpringMessage(invalidSprings), data: { supportIds: invalidSprings.map(s=>s.id) } });
  } else if (missingSection.length) diagnostics.push({ severity: 'warn', code: 'SUPPORT_LOAD_FRAME_SECTION_MISSING', message: `${missingSection.length} segment(s) have no pipe size, so the frame cannot be built. Set OD and wall (or turn on weight defaults).`, data: { segmentIds: missingSection.map((s) => s.id) } });
  else {
    // A free spin shows either as a singular matrix or as a solve that is out of balance.
    const tolN = Math.max(0.01, 1e-6 * [...masses.values()].reduce((sum, m) => sum + m.knownWeight_N, 0));
    const spins = (r) => (r.status === 'UNDEFINED' && /Singular|zero-stiffness/u.test(r.warnings.at(-1) || '')) || (r.status !== 'UNDEFINED' && !(Math.abs(r.freeForceResidualN ?? 0) <= tolN));
    result = solve(engine, geometry, acceleration, []);
    if (spins(result)) { result = solve(engine, geometry, acceleration, supportedIds); softSprings = result.status !== 'UNDEFINED'; }
    if (result.status !== 'UNDEFINED' && !(Math.abs(result.freeForceResidualN ?? 0) <= tolN)) {
      diagnostics.push({ severity: 'warn', code: 'SUPPORT_LOAD_FRAME_NOT_IN_BALANCE', message: `The frame solve is out of balance by ${Math.round(result.freeForceResidualN)} N, so its loads are not shown. Check the supports: the pipe may be free to move.`, data: { freeForceResidualN: result.freeForceResidualN } });
      result = { status: 'UNDEFINED', warnings: [...result.warnings, 'out of balance'] };
    }
    if (result.status === 'UNDEFINED') diagnostics.push({ severity: 'warn', code: 'SUPPORT_LOAD_FRAME_NOT_SOLVED', message: `The frame could not be solved: ${result.warnings.at(-1)}`, data: {} });
  }

  const solved = result.status !== 'UNDEFINED';
  const sharing = new Map();
  for (const support of supportMap.values()) sharing.set(find(support.nodeId), (sharing.get(find(support.nodeId)) || 0) + 1);
  let maxSpringMomentNmm = 0;
  for (const support of supportMap.values()) {
    const id = find(support.nodeId), r = solved ? result.nodeResults[id] : null;
    support.incomplete = incomplete || !solved;
    if (!r) continue;
    const share = sharing.get(id);
    // The spring's own reaction plus its installed load is what the hanger carries.
    const reaction = r.reaction.map((value, i) => value + (i === vIndex ? preloadOf.get(id) || 0 : 0));
    support.knownReaction_N = reaction[vIndex] / share;
    // All six reaction parts at the support, global axes: forces in N, moments in N·m.
    const [fx, fy, fz, mx, my, mz] = reaction.map((value, i) => value / share / (i < 3 ? 1 : 1000));
    support.reactionComponents = { fx_N: fx, fy_N: fy, fz_N: fz, mx_Nm: mx, my_Nm: my, mz_Nm: mz };
    support.pullsDown = support.knownReaction_N < -0.5;
    support.assignedSegments = (model.segments || []).filter((s) => find(s.startNode) === id || find(s.endNode) === id).map((s) => s.id);
    if (softSprings) maxSpringMomentNmm = Math.max(maxSpringMomentNmm, ...r.reaction.slice(3).map(Math.abs));
  }
  for (const support of supportMap.values()) if (support.pullsDown) diagnostics.push({ severity: 'warn', code: 'SUPPORT_LOAD_FRAME_PULLS_DOWN', message: `Support ${support.supportId} pulls the pipe down (${Math.round(-support.knownReaction_N)} N). The frame keeps it two-way; a rest support would lift off (compare three-moment).`, data: { supportId: support.supportId } });
  if (softSprings && maxSpringMomentNmm > 1000) diagnostics.push({ severity: 'warn', code: 'SUPPORT_LOAD_FRAME_MECHANISM', message: `The supports let the pipe rotate freely; the soft rotation springs carry up to ${(maxSpringMomentNmm / 1000).toFixed(1)} N·m, so these loads are not reliable. Add an anchor or a rotation restraint.`, data: { maxSpringMoment_Nmm: maxSpringMomentNmm } });
  for (const w of solved ? result.warnings.slice(1) : []) diagnostics.push({ severity: 'info', code: 'SUPPORT_LOAD_FRAME_NOTE', message: w, data: {} });
  // How each model node moves in the weight case (global axes; mm and rad), for the deflected shape.
  const move = (id) => result.nodeResults?.[find(id)]?.displacement;
  const nodeDisplacements = solved ? Object.fromEntries(Object.keys(model.nodes || {}).filter(move).map((id) => { const d = move(id); return [id, { dx_mm: d[0], dy_mm: d[1], dz_mm: d[2], rx_rad: d[3], ry_rad: d[4], rz_rad: d[5] }]; })) : {};

  const supportNodeIds = solved ? [...supportMap.values()].filter((s) => !s.notVertical).map((s) => s.nodeId) : [];
  const segmentLoads = (model.segments || []).map((s) => ({ ...segmentLoadRow(s, masses.get(s.id)), supportNodeIds, reactionShare_N: null, knownReactionShare_N: null, formulaIds: [...MASS_FORMULAS.map((f) => f.id), methodId] }));
  for (const s of model.segments || []) if (masses.get(s.id).incomplete) diagnostics.push({ severity: 'warn', code: 'SUPPORT_LOAD_MASS_UNRESOLVED', message: `Segment ${s.id} has unresolved mass terms. Review its dimensions, densities and component weight.`, data: { segmentId: s.id, missingMassTerms: masses.get(s.id).missingMassTerms } });

  return {
    ...finishSupportLoads({
      methodId,
      upstreamMethod: engine.upstreamMethod,
      verticalAxis,
      assumptions: [
        'Vertical support load from a linear elastic 3D frame (stiffness) solve of the weight case only: no thermal, pressure, friction, wind or seismic load.',
        'Same segment weights as the other methods, applied as uniform load along each pipe; a zero-length component\'s weight is a point load at its node.',
        `Every pipe has its own OD and wall; E = ${E_MPA} MPa throughout. Explicit component stiffness and spring preload apply when provided.`,
        'An anchor holds all six directions. Other supports are two-way and hold only the directions they declare; a support that pulls down is flagged, not released.',
        softSprings ? 'The supports alone let the pipe spin about its own axis, so a very soft rotation spring (1 N·m/rad) was added at each support; it carries almost nothing.' : 'No artificial springs were needed.',
      ],
      formulas: [...MASS_FORMULAS, { id: methodId, expression: 'K·u = F (12-DOF Euler–Bernoulli frame elements); support reaction = K·u − F at held DOF' }],
      segmentLoads, supportMap, routes: [], diagnostics,
    }),
    frame: { status: result.status, softRotationSprings: softSprings, freeForceResidualN: result.freeForceResidualN ?? null, modulusMPa: E_MPA, nodeDisplacements },
  };
}

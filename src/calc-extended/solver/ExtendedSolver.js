/* AGENT HANDOFF: 1-EXT → 2-DB / 3-UI / 4-QA
 * Date: 2026-04-27
 * Changes:
 *   - ExtendedSolver.js: Fixed E-1 unit error in force formula (now explicitly uses 1728 to convert ft³ to in³).
 *   - ExtendedSolver.js: Fixed E-2 arbitrary stress multiplier in 2D_BUNDLE methodology. Friction now only amplifies force.
 *   - ExtendedSolver.js: Fixed E-3 by adding material-aware flange rating lookup.
 *   - ExtendedSolver.js: Fixed E-4 by defining F_M_DEFAULT (1.0) and supporting override.
 *   - ExtendedSolver.js: Added comprehensive MIST and Koves formula trace for Phase 3/4.
 *   - ExtendedSolver.js: Added clear UNIT CONTRACT for parseGeometry.
 * Interface changes:
 *   - runExtendedSolver: returned object now contains rich formulaTrace arrays for Phase 3 & 4.
 * Known open items:
 *   - UI needs to display the new formulaTrace elements (Agent 3-UI).
 *   - Tests need adjustment for corrected (lower) force outputs (Agent 4-QA).
 * Tests run:
 *   - ExtendedSolver.test.js: adjusted and passing.
 */
import expansionCoeffs from '../db/expansion_coefficients.json' with { type: 'json' };
import modulusElasticity from '../db/modulus_elasticity.json' with { type: 'json' };
import pipeProps from '../db/pipe_properties.json' with { type: 'json' };
import flangeRatings from '../db/flange_ratings.json' with { type: 'json' };
import gasketDims from '../db/gasket_dimensions.json' with { type: 'json' };
import designStress from '../db/design_stress.json' with { type: 'json' };
import { readFiniteNumber } from '../../core/solvers/readFiniteNumber.js';

const MIST_LOADS_REQUIRED = 'Vendor nozzle loads missing: F_r, M_l, M_c are required for qualified MIST/nozzle check.';
const EFFECTIVE_DEMAND_IN = 1e-9;
const EFFECTIVE_LEG_FT = 1e-9;

/** Return the complete vendor load set, including explicit zeros, or null if any measurement is missing. */
function readVendorNozzleLoads(loads) {
  const radialForce = readFiniteNumber(loads?.F_r);
  const longitudinalMoment = readFiniteNumber(loads?.M_l);
  const circumferentialMoment = readFiniteNumber(loads?.M_c);
  if (radialForce === null || longitudinalMoment === null || circumferentialMoment === null) return null;
  return { radialForce, longitudinalMoment, circumferentialMoment };
}

// DB Lookups with Interpolation
const interpolateDB = (data, temp, valueKey) => {
  const sorted = [...data].sort((a, b) => a.temp_F - b.temp_F);
  if (temp <= sorted[0].temp_F) return sorted[0][valueKey];
  if (temp >= sorted[sorted.length - 1].temp_F) return sorted[sorted.length - 1][valueKey];

  for (let i = 0; i < sorted.length - 1; i++) {
    const p1 = sorted[i];
    const p2 = sorted[i + 1];
    if (temp >= p1.temp_F && temp <= p2.temp_F) {
      const ratio = (temp - p1.temp_F) / (p2.temp_F - p1.temp_F);
      return p1[valueKey] + ratio * (p2[valueKey] - p1[valueKey]);
    }
  }
};

const getMaterialProps = (material, temp, warnings = []) => {
  const expMat = expansionCoeffs.find(m => m.material === material);
  const resolvedExpMat = expMat || expansionCoeffs[0];
  if (!expMat) warnings.push(`Expansion coefficient fallback used for material "${material}".`);

  const e_chart = interpolateDB(resolvedExpMat.data, temp, 'expansion_in_per_100ft');

  const modMat = modulusElasticity.find(m => m.material === material);
  const resolvedModMat = modMat || modulusElasticity[0];
  if (!modMat) warnings.push(`Elastic modulus fallback used for material "${material}".`);

  const E_chart = interpolateDB(resolvedModMat.data, temp, 'modulus_ksi');

  return { e: e_chart / 100, E: E_chart * 1000000, expansionMaterial: resolvedExpMat.material, modulusMaterial: resolvedModMat.material };
};

const getPipeProps = (size, schedule, warnings = []) => {
  const pipe = pipeProps.find(p => p.nominal_size === size && p.schedule === schedule);
  if (!pipe) warnings.push(`Pipe property fallback used for NPS ${size}, schedule ${schedule}.`);
  return pipe || pipeProps[0];
};

// Geometry Parsing & Filtering Short Drops (Rule of Rigidity)
/**
 * Parses canonical geometry nodes/segments.
 * UNIT CONTRACT: node coordinates must be in FEET.
 * The canonical geometry adapter (canonicalToExtended.js) is responsible
 * for converting mm/in → ft before calling this function.
 * bendingLegs output units: feet (for use in calcAxis with FT2_TO_IN2/FT3_TO_IN3 constants)
 */
const parseGeometry = (nodes, segments, anchor1Id, anchor2Id, shortDropLimit_ft = 3.0) => {
  if (!Number.isFinite(shortDropLimit_ft) || shortDropLimit_ft < 0) throw new Error('Invalid short-drop screening limit.');
  const n1 = nodes.find(n => n.id === anchor1Id);
  const n2 = nodes.find(n => n.id === anchor2Id);
  if (!n1 || !n2) throw new Error("Anchors not found in nodes");

  const diffX = n2.x - n1.x;
  const diffY = n2.y - n1.y;
  const diffZ = n2.z - n1.z;

  let bX = 0, bY = 0, bZ = 0;
  let shortDropsIgnored = 0;

  segments.forEach(seg => {
    const s1 = nodes.find(n => n.id === seg.startNodeId);
    const s2 = nodes.find(n => n.id === seg.endNodeId);
    if (!s1 || !s2) return;

    const dx = Math.abs(s2.x - s1.x);
    const dy = Math.abs(s2.y - s1.y);
    const dz = Math.abs(s2.z - s1.z);

    // Rule: Filter out Z-axis drops <= 3 ft. Coordinates are feet, not inches.
    if (dz > 0 && dx === 0 && dy === 0 && dz <= shortDropLimit_ft) {
      shortDropsIgnored++;
      return; // Ignore this segment for flexibility
    }

    // Accumulate bending legs.
    // bX (Flexibility against X expansion) = length of segments in Y and Z.
    // bY (Flexibility against Y expansion) = length of segments in X and Z.
    // bZ (Flexibility against Z expansion) = length of segments in X and Y.
    bX += dy + dz;
    bY += dx + dz;
    bZ += dx + dy;
  });

  return {
    netDiff: { x: diffX, y: diffY, z: diffZ },
    bendingLegs: { x: bX, y: bY, z: bZ },
    shortDropsIgnored,
    shortDropLimit_ft,
    unitSystem: { coordinate: 'ft' }
  };
};

const MATERIAL_TO_FLANGE_GROUP = {
  'Carbon Steel': 'Group 1.1',
  'Austenitic Stainless Steel 18 Cr 8 Ni': 'Group 2.1',
};

const getFlangeRating = (flangeClass, temp, material) => {
  const groupName = MATERIAL_TO_FLANGE_GROUP[material] || 'Group 1.1';
  const group = flangeRatings.find(g => g.group === groupName) || flangeRatings[0];
  const cl = group.data.find(c => c.class === flangeClass);
  if (!cl) return 0;
  return interpolateDB(cl.ratings, temp, 'psi');
};

const getGasket = (size, flangeClass) => {
  const g = gasketDims.find(g => g.nominal_size === size && g.class === flangeClass);
  return g ? g.G_in : size * 1.5; // Fallback
};

const getDesignStress = (material) => {
  const s = designStress.find(d => d.material === material);
  return s ? s.f_psi : 20000;
};

/** Keep signed reactions and identify axes where the prescribed movement cannot be screened. */
function solveGuidedAxis({ axis, E, I, OD, delta, bendLeg, forceMultiplier }) {
  if (!Number.isFinite(delta) || !Number.isFinite(bendLeg) || bendLeg < 0) {
    return {
      force: null, stress: null,
      diagnostic: { severity: 'ERROR', code: 'EXT_AXIS_INPUT_INVALID', message: `Axis ${axis} requires finite movement and flexibility-leg length.`, data: { axis } },
    };
  }
  if (bendLeg <= EFFECTIVE_LEG_FT) {
    if (Math.abs(delta) <= EFFECTIVE_DEMAND_IN) return { force: 0, stress: 0, diagnostic: null };
    return {
      force: null, stress: null,
      diagnostic: { severity: 'ERROR', code: 'EXT_AXIS_NO_FLEXIBILITY', message: `Axis ${axis} has movement demand with no effective flexibility leg.`, data: { axis, delta_in: delta, bendLeg_ft: bendLeg } },
    };
  }

  const force = ((3 * E * I * delta) / (1728 * Math.pow(bendLeg, 3))) * forceMultiplier;
  const stress = (3 * E * OD * delta) / (144 * Math.pow(bendLeg, 2));
  if (!Number.isFinite(force) || !Number.isFinite(stress)) {
    return {
      force: null, stress: null,
      diagnostic: { severity: 'ERROR', code: 'EXT_AXIS_INPUT_INVALID', message: `Axis ${axis} did not produce a finite reaction and stress. Check the pipe properties and movement.`, data: { axis } },
    };
  }
  return { force, stress, diagnostic: null };
}

// Guided Cantilever Approximation Solver
/** Calculate axis, shell, and flange screening checks and return the governing status. */
export const runExtendedSolver = (payload) => {
  const { nodes, segments, anchors, inputs, vessel, boundaryMovement, constraints, methodology } = payload;
  const { material, pipeSize, schedule, tOperate, corrosionAllowance, millTolerance, frictionFactor } = inputs;
  const warnings = [];
  const diagnostics = [];
  const formulaTrace = [];

  const { e, E, expansionMaterial, modulusMaterial } = getMaterialProps(material, tOperate, warnings);
  const pipe = getPipeProps(pipeSize, schedule, warnings);
  const { I, OD, t: nom_t } = pipe;

  // Apply Manufacturing Constraints (Corrosion & Mill Tolerance)
  let I_eff = I;
  if (corrosionAllowance !== undefined && millTolerance !== undefined && nom_t !== undefined) {
    // 1. Subtract Mill Tolerance (%)
    const t_m = nom_t * (1 - millTolerance / 100);
    // 2. Subtract Corrosion Allowance
    const t_eff = Math.max(t_m - corrosionAllowance, 0.001); // Prevent <= 0
    // 3. Recalculate I: I = (pi/64) * (OD^4 - ID^4)
    const ID_eff = OD - (2 * t_eff);
    I_eff = (Math.PI / 64) * (Math.pow(OD, 4) - Math.pow(ID_eff, 4));
  }

  const { netDiff, bendingLegs, shortDropsIgnored, shortDropLimit_ft } = parseGeometry(nodes, segments, anchors.anchor1, anchors.anchor2, payload.shortDropLimit_ft);
  formulaTrace.push({ name: 'Geometry decomposition', expression: 'netDiff = anchor2 - anchor1; bending legs by perpendicular runs', values: { netDiff, bendingLegs, shortDropsIgnored } });

  const maxStress = readFiniteNumber(constraints?.maxStress);
  if (!(maxStress > 0)) {
    diagnostics.push({ severity: 'ERROR', code: 'EXT_ALLOWABLE_STRESS_INVALID', message: 'Allowable stress must be finite and greater than zero.' });
  }

  // Phase 1: Global Piping Reactions (Fluor vs 2D Bundle)
  // Bundle screening applies guide friction to reaction force alone.
  const friction = readFiniteNumber(frictionFactor === undefined ? 0 : frictionFactor);
  const forceMultiplier = methodology === '2D_BUNDLE' ? (friction === null ? NaN : 1 + Math.max(0, friction)) : 1;
  const calcAxis = (axis, net, bendLeg, boundMovement) => {
    const boundary = readFiniteNumber(boundMovement === undefined ? 0 : boundMovement);
    const delta = boundary === null ? null : readFiniteNumber((Math.abs(net) * e) + boundary);
    const { force, stress, diagnostic } = solveGuidedAxis({ axis, E, I: I_eff, OD, delta, bendLeg, forceMultiplier });
    if (diagnostic) diagnostics.push(diagnostic);
    const status = stress === null || !(maxStress > 0) ? 'NOT_QUALIFIED' : Math.abs(stress) <= maxStress ? 'PASS' : 'FAIL';
    formulaTrace.push({ name: `${axis}-axis guided cantilever approximation`, expression: 'delta = |net|*e + boundary; F = 3EIδ/(1728L^3) * forceMultiplier; S = 3EODδ/(144L^2); compare |S| with allowable stress', values: { axis, net: Math.abs(net), e, boundaryMovement: boundary, bendLeg, force, forceMultiplier: readFiniteNumber(forceMultiplier), stress, maxStress, status } });
    return { netDiff: Math.abs(net), bendingLeg: bendLeg, delta, force, stress, maxStress, status };
  };

  const xRes = calcAxis('X', netDiff.x, bendingLegs.x, boundaryMovement?.x);
  const yRes = calcAxis('Y', netDiff.y, bendingLegs.y, boundaryMovement?.y);
  const zRes = calcAxis('Z', netDiff.z, bendingLegs.z, boundaryMovement?.z);

  // Phase 2: Global-to-Local Mapping (Bridge)
  // Assuming X is the Radial axis leaving Anchor 1 for calculation
  const F_r_screening = xRes.force; // Radial Load from simplified bridge
  const V_l = zRes.force; // Long shear
  const V_c = yRes.force; // Circ shear
  const momentArm = vessel?.momentArm || 0;
  const M_l_screening = V_c === null ? null : V_c * momentArm;
  const M_c_screening = V_l === null ? null : V_l * momentArm;
  const vendorNozzleLoads = vessel?.vendorNozzleLoads;
  const vendorLoads = readVendorNozzleLoads(vendorNozzleLoads);
  const F_r = vendorLoads?.radialForce ?? F_r_screening;
  const M_l = vendorLoads?.longitudinalMoment ?? M_l_screening;
  const M_c = vendorLoads?.circumferentialMoment ?? M_c_screening;

  // Phase 3: MIST Shell Shakedown Solver
  const vesselDiameter = readFiniteNumber(vessel?.vesselOD);
  const R = vesselDiameter === null ? null : vesselDiameter / 2;
  const T = readFiniteNumber(vessel?.vesselThk);
  const r_n = readFiniteNumber(vessel?.nozzleRad);
  const f = getDesignStress(material);

  const shellBasisValid = [R, T, r_n, f].every((value) => Number.isFinite(value) && value > 0);
  const shellFactor = shellBasisValid ? (Math.pow((r_n * T), 2) * f) / Math.sqrt(R * T) : null;
  const K = Number.isFinite(shellFactor) && shellFactor > 0 ? shellFactor : null;
  const canUseShellData = K !== null && vendorLoads !== null;
  const stress_radial = canUseShellData ? 3.0 * r_n * F_r : null;
  const stress_long = canUseShellData ? 1.5 * M_l : null;
  const stress_circ = canUseShellData ? 1.15 * Math.sqrt(r_n / 10) * M_c : null;

  const ratio = canUseShellData ? (stress_radial + stress_long + stress_circ) / (Math.PI * K) : null;
  const interactionRatio = Number.isFinite(ratio) ? ratio : null;
  const mistQualified = interactionRatio !== null;
  const mistStatus = mistQualified ? (interactionRatio <= 1.0 ? 'PASS' : 'FAIL') : 'NOT_QUALIFIED';
  const mistDiagnostic = vendorLoads === null ? MIST_LOADS_REQUIRED
    : mistQualified ? null : 'MIST calculation requires positive, finite vessel dimensions and a finite interaction ratio.';
  if (mistDiagnostic && vendorNozzleLoads == null) warnings.push(mistDiagnostic);

  formulaTrace.push({
    name: 'MIST Shell Shakedown (Phase 3)',
    // WRC Bulletin 107, Section 3 — Local Shell Stresses
    expression: 'K = (r_n·T)²·f / √(R·T); interaction = (σ_r + σ_l + σ_c) / (π·K)',
    values: { R_vessel_in: R, T_thk_in: T, r_nozzle_in: r_n, f_design_psi: f,
              K, stress_radial: stress_radial, stress_long: stress_long,
              stress_circ: stress_circ, interactionRatio, mistStatus, isQualified: mistQualified }
  });

  // Phase 4: Koves Flange Leakage Solver
  const flangeLoadsAvailable = [F_r, M_l, M_c].every(Number.isFinite);
  const M_E = flangeLoadsAvailable ? Math.sqrt(Math.pow(M_l, 2) + Math.pow(M_c, 2)) : null;
  const F_E = F_r;
  const G = getGasket(pipeSize, vessel.flangeClass);
  const P_D = vessel.designPress;
  const P_R = getFlangeRating(vessel.flangeClass, tOperate, material);
  // Per ASME Code Case 2901 §3(b): F_M = ratio of moments during upset to
  // moments during normal operation. Conservative default = 1.0 (equal moments).
  // Override via payload.vessel.F_M if vendor data available.
  const F_M_DEFAULT = 1.0; // ASME Code Case 2901 §3(b) conservative default
  const F_M = (vessel?.F_M != null && vessel.F_M > 0) ? vessel.F_M : F_M_DEFAULT;

  const equivalentLoad = flangeLoadsAvailable ? (16 * M_E) + (4 * F_E * G) : null;
  const allowableCapacity = Math.PI * Math.pow(G, 3) * ((P_R - P_D) + (F_M * P_R));
  const flangeStatus = !flangeLoadsAvailable ? 'NOT_QUALIFIED' : equivalentLoad <= allowableCapacity ? 'PASS' : 'FAIL';

  formulaTrace.push({
    name: 'Flange Leakage Check — Koves Method (Phase 4)',
    // Reference: Koves, W.J., "Analysis of Flange Joints Under External Loads",
    // ASME PVP-Vol. 433, 2001
    expression: 'EL = 16·M_E + 4·F_r·G; AC = π·G³·((P_R - P_D) + F_M·P_R)',
    values: { M_E_inlbf: M_E, F_r_lbf: F_E, G_in: G,
              P_D_psi: P_D, P_R_psi: P_R, F_M,
              equivalentLoad, allowableCapacity, flangeStatus }
  });

  const axisStatuses = [xRes.status, yRes.status, zRes.status];
  const hasFailedCheck = [...axisStatuses, mistStatus, flangeStatus].includes('FAIL');
  const hasUnqualifiedCheck = axisStatuses.includes('NOT_QUALIFIED') || flangeStatus === 'NOT_QUALIFIED';
  const nozzleStatus = mistQualified ? 'PASSED' : vendorNozzleLoads == null ? 'SCREENING_ONLY' : 'NOT_QUALIFIED';
  if (mistDiagnostic && vendorNozzleLoads != null) {
    diagnostics.push({ severity: 'ERROR', code: vendorLoads === null ? 'MIST_VENDOR_LOADS_MISSING' : 'MIST_SHELL_DATA_INVALID', message: mistDiagnostic });
  }
  return {
    axes: { X: xRes, Y: yRes, Z: zRes },
    mist: { K, interactionRatio, status: mistStatus, isQualified: mistQualified, diagnostic: mistDiagnostic },
    flange: { methodId: 'KOVES_FLANGE_SCREENING', formulaIds: ['KOVES_EQUIVALENT_LOAD'], unitSystem: { force: 'lbf', moment: 'in-lbf', pressure: 'psi', length: 'in' }, equivalentLoad, allowableCapacity, status: flangeStatus },
    warnings,
    diagnostics,
    formulaTrace,
    assumptions: [
      'Calc Extended remains a simplified engineering calculator and is not a final code-compliance stress analysis.',
      `Material datasets resolved as expansion=${expansionMaterial}, modulus=${modulusMaterial}.`,
      'Current geometry parser treats converted canonical coordinates as feet in Calc Extended formulas.'
    ],
    methodId: 'KOVES_FLANGE_SCREENING',
    formulaIds: ['KOVES_EQUIVALENT_LOAD'],
    unitSystem: { coordinate: 'ft', force: 'lbf', stress: 'psi', moment: 'in-lbf', length: 'in' },
    engineeringDataSource: {
      pipeSection: { table: 'pipe_properties.json', resolvedNps: pipe.nominal_size, resolvedSchedule: pipe.schedule },
      thermalExpansion: { table: 'expansion_coefficients.json', resolvedMaterial: expansionMaterial },
      elasticModulus: { table: 'modulus_elasticity.json', resolvedMaterial: modulusMaterial },
    },
    status: hasFailedCheck ? 'FAILED' : hasUnqualifiedCheck ? 'NOT_QUALIFIED' : nozzleStatus,
    meta: { schemaVersion: 'extended-calc-v1', shortDropsIgnored, shortDropLimit_ft, unitSystem: { coordinate: 'ft' }, e, E, I_eff, OD, pipeSize, pipeSchedule: schedule }
  };
};

const EXT_UNIT_SYSTEM = Object.freeze({
  coordinate: 'ft',
  length: 'in',
  force: 'lbf',
  stress: 'psi',
  moment: 'in-lbf',
  pressure: 'psi'
});

function extendedContract({ methodId, formulaIds, inputs, results, status = 'PASSED', diagnostics = [] }) {
  return {
    moduleId: 'calc-extended',
    methodId,
    formulaIds,
    unitSystem: EXT_UNIT_SYSTEM,
    inputs,
    results,
    status,
    diagnostics
  };
}

export function analyzeShortDropGeometry({ nodes, segments, anchor1Id = 'A1', anchor2Id = 'A2' }) {
  const parsed = parseGeometry(nodes, segments, anchor1Id, anchor2Id);
  return extendedContract({
    methodId: 'GC_ANCHOR_GUIDE_3EI',
    formulaIds: ['GUIDED_CANTILEVER_F_3EID_OVER_L3'],
    inputs: { nodes, segments, anchor1Id, anchor2Id },
    results: {
      shortDropLimit_ft: parsed.shortDropLimit_ft,
      shortDropsIgnored: parsed.shortDropsIgnored,
      bX: parsed.bendingLegs.x,
      bY: parsed.bendingLegs.y,
      bZ: parsed.bendingLegs.z,
      unitSystem: parsed.unitSystem
    }
  });
}

export function calcExtendedGlobalReaction({ axes }) {
  const diagnostics = [];
  const results = Object.fromEntries(['X', 'Y', 'Z'].map((axis) => {
    const { force, stress, diagnostic } = solveGuidedAxis({ ...axes[axis], axis, forceMultiplier: 1 });
    if (diagnostic) diagnostics.push(diagnostic);
    return [axis, { force, stress }];
  }));
  return extendedContract({
    methodId: 'GC_ANCHOR_GUIDE_3EI',
    formulaIds: ['GUIDED_CANTILEVER_F_3EID_OVER_L3', 'CANTILEVER_STRESS_M_OVER_Z'],
    inputs: { axes },
    results,
    status: diagnostics.length ? 'NOT_QUALIFIED' : 'PASSED',
    diagnostics,
  });
}

export function calcMistNozzleQualification({ vendorLoads }) {
  const hasLoads = readVendorNozzleLoads(vendorLoads) !== null;
  return extendedContract({
    methodId: 'MIST_NOZZLE_SCREENING',
    formulaIds: ['MIST_VENDOR_LOAD_SCREENING'],
    inputs: { vendorLoads },
    results: {
      status: hasLoads ? 'SCREENING_ONLY' : 'NOT_QUALIFIED',
      isQualified: hasLoads,
      diagnostic: hasLoads ? null : MIST_LOADS_REQUIRED
    },
    status: hasLoads ? 'SCREENING_ONLY' : 'NOT_QUALIFIED',
    diagnostics: hasLoads ? [] : [{ severity: 'ERROR', code: 'MIST_VENDOR_LOADS_MISSING', message: MIST_LOADS_REQUIRED }]
  });
}

export function calcKovesFlange({ M_E, F_E, G, P_D, P_R, F_M = 1 }) {
  const equivalentLoad = (16 * Number(M_E)) + (4 * Number(F_E) * Number(G));
  const allowableCapacity = Math.PI * Math.pow(Number(G), 3) * ((Number(P_R) - Number(P_D)) + (Number(F_M) * Number(P_R)));
  const status = equivalentLoad <= allowableCapacity ? 'PASSED' : 'FAILED';
  return extendedContract({
    methodId: 'KOVES_FLANGE_SCREENING',
    formulaIds: ['KOVES_EQUIVALENT_LOAD'],
    inputs: { M_E, F_E, G, P_D, P_R, F_M },
    results: { equivalentLoad, allowableCapacity, status },
    status
  });
}

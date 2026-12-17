import { runPcdSolver } from '../../core/pcd/pcdApi.js';
import { loadCaseInput } from '../solvers/pcdLoadCases.js';
import { APPENDIX_S_ELBOW, appendixProjectInput, benchmarkFrame, compileAppendixFrame,
  requireBenchmark, sectionAtStation, stressAtStation } from './appendixSFrame.js';
import { buildS302Project, S302_SUSTAINED_ALLOWABLE_MPA } from './s302Project.js';

const supportNodes = ['10', '20', '50', '120', '110'];
const bilateralNodes = ['20', '120'];

// SI reference ordinates from ASME B31.3-2022 Tables S302.5 and S302.6.3.
// Reactions are pipe loads on the anchors/supports, with the symmetric half reflected.
const reactionReferences = [
  ['10', 0, 'Fx', -24.4], ['10', 1, 'Fy', -20.2], ['10', 5, 'Mz', -51.7],
  ['20', 1, 'Fy', -49], ['50', 1, 'Fy', 0],
  ['110', 0, 'Fx', 24.4], ['110', 1, 'Fy', -20.2], ['110', 5, 'Mz', 51.7], ['120', 1, 'Fy', -49],
];
const stressReferences = [
  ['10', '10-15', 0, 77.5], ['20', '15-20', 1, 95.6],
  ['30 near', '30~elbow', 0, 55.9], ['30 mid', '30~elbow', 0.5, 67.1], ['30 far', '30~elbow', 1, 73.2],
  ['40 near', '40~elbow', 0, 124], ['40 mid', '40~elbow', 0.5, 123], ['40 far', '40~elbow', 1, 106],
  ['50', '45-50', 1, 128],
];

export function buildS302BenchmarkInputs() {
  const loaded = buildS302Project();
  const ambient = buildS302Project();
  ambient.loadCases.pressure.value = 0;
  ambient.loadCases.operating = ambient.loadCases.install;
  ambient.params.designTemp_F = ambient.params.installTemp_F;
  ambient.params.deltaT_F = 0;
  for (const segment of ambient.model.segments) segment.contents.fluidDensity_kg_m3 = 0;
  return { loaded: appendixProjectInput(loaded, 'S302'), ambient: appendixProjectInput(ambient, 'S302') };
}

function solveCase(solve, input, id, label) {
  const { solverId, geometry, baseSettings, cases } = input;
  const run = solve(solverId, { geometry, baseSettings, cases: cases.filter((entry) => entry.id === id) });
  const record = run.results?.cases?.[id];
  benchmarkFrame(record, `S302 ${label}`);
  return record;
}

/** Fix the normal DOF of bearing supports and omit the open ones for the sustained solve. */
function carrySupportState(input, frame) {
  const retained = [], released = [], states = {};
  const nodeOverrides = { ...input.baseSettings.nodeOverrides };
  for (const [id, override] of Object.entries(nodeOverrides)) {
    const { contact, ...rest } = override;
    if (!contact) continue;
    const state = frame.results.contactResults?.[id];
    requireBenchmark(typeof state?.active === 'boolean', `S302 contact state is missing at node ${id}.`);
    requireBenchmark(contact.gapMm === 0 && contact.frictionCoefficient === 0,
      `S302 expects a zero-gap, frictionless contact at node ${id}.`);
    states[id] = state.mode;
    if (state.active) {
      retained.push(id);
      nodeOverrides[id] = { ...rest, restraint: { ...rest.restraint, [contact.axis]: true } };
    } else {
      released.push(id);
      nodeOverrides[id] = rest;
    }
  }
  return { input: { ...input, baseSettings: { ...input.baseSettings, nodeOverrides } }, retained, released, states };
}

function recoverSustainedStation(record, memberId, fraction, corrosionMm) {
  const point = sectionAtStation(record.frame.results, memberId, fraction);
  const { elementId, element, sample } = point;
  const code = record.members[elementId]?.codeStress;
  requireBenchmark(code?.sectionBasis === 'NOMINAL_LESS_APPLICABLE_ALLOWANCES', `S302 section unavailable at ${elementId}.`);
  requireBenchmark(['MEMBRANE_ONLY', 'CLOSED_END_EXTENSION'].includes(element.pressure.axialBasis), `S302 pressure basis unavailable at ${elementId}.`);
  const { odMm, nominalWallMm } = element.recoverySection;
  const boreMm = odMm - 2 * (nominalWallMm - corrosionMm);
  const pressureForce = element.pressure.internalMPa * Math.PI * boreMm ** 2 / 4;
  const stressMPa = stressAtStation(point, code.factors, corrosionMm, pressureForce);
  requireBenchmark(Number.isFinite(stressMPa), `S302 stress unavailable at ${elementId}.`);
  if (Math.abs(code.positionMm - sample.positionMm) < 1e-6) {
    requireBenchmark(Math.abs(stressMPa - code.stressMPa) < 1e-6, `S302 stress recovery disagreed at ${elementId}.`);
  }
  return { stressMPa, bending_kNm: sample.bendingResultantNmm / 1e6, structuralAxial_kN: sample.axialN / 1000 };
}

function referenceChecks(values) {
  const checks = [];
  function record(label, units, expected, actual) {
    checks.push({ label, units, expected, actual, difference: actual - expected,
      percentError: expected === 0 ? null : 100 * Math.abs((actual - expected) / expected) });
  }
  for (const [node, axis, label, expected] of reactionReferences) {
    record(`OPE ${node} ${label}`, axis < 3 ? 'kN' : 'kN·m', expected, values.operatingReactions[node][axis]);
  }
  record('SUS 2 at 50, upward reaction magnitude', 'kN', 26.3, values.condition2_at50.reaction_kN);
  record('SUS 2 at 50, stress', 'MPa', 76.3, values.condition2_at50.stressMPa);
  record('SUS 3 at 50, bending moment', 'kN·m', 64.9, values.condition3_at50.bending_kNm);
  for (const [label, , , expected] of stressReferences) record(`SUS 3 at ${label}, stress`, 'MPa', expected, values.sections[label].stressMPa);
  return checks;
}

/** Run the fixed S302 model. The CLI can substitute a different pinned PCD gate. */
export function runS302Benchmark({ inputs = buildS302BenchmarkInputs(), appendixS = true, solve = runPcdSolver } = {}) {
  const compile = (input) => appendixS ? compileAppendixFrame(input, bilateralNodes) : loadCaseInput(input.model, input.options);
  const loaded = compile(inputs.loaded);
  const operating = solveCase(solve, loaded, 'OPE', 'OPE');
  const operatingState = carrySupportState(loaded, operating.frame);
  const condition3 = solveCase(solve, operatingState.input, 'SUS', 'sustained condition 3');
  const condition1 = solveCase(solve, compile(inputs.ambient), 'SUS', 'as installed');
  const ambientState = carrySupportState(loaded, condition1.frame);
  const condition2 = solveCase(solve, ambientState.input, 'SUS', 'sustained condition 2');

  const op = operating.frame.results;
  const elbowFactors = ['30', '40', '130', '140'].map((id) => {
    const factors = op.componentMesh[`${id}~elbow`]?.directionalFactors;
    if (appendixS) requireBenchmark(factors?.method === APPENDIX_S_ELBOW && factors.pressureCorrection === 'YES', `S302 B31J factors unavailable at node ${id}.`);
    return { id, method: factors?.method, flexibility: factors?.flexibilityInPlane, pressureCorrected: factors?.pressureCorrection === 'YES' };
  });
  const corrosionMm = inputs.loaded.options.code.corrosion_mm;
  const sections = Object.fromEntries(stressReferences.map(([label, member, fraction]) =>
    [label, recoverSustainedStation(condition3, member, fraction, corrosionMm)]));
  const values = {
    source: 'ASME B31.3-2022 Appendix S Example 2', allowableMPa: S302_SUSTAINED_ALLOWABLE_MPA,
    contact: { asInstalled: ambientState.states['50'], condition2: ambientState.states['50'], operating: operatingState.states['50'],
      condition3: operatingState.released.includes('50') ? 'REMOVED' : operatingState.states['50'] },
    retainedFromOpe: operatingState.retained, releasedFromOpe: operatingState.released,
    liftOff_mm: op.nodeResults['50'].displacement[1],
    condition2_at50: { ...recoverSustainedStation(condition2, '45-50', 1, corrosionMm), reaction_kN: condition2.frame.results.nodeResults['50'].reaction[1] / 1000 },
    condition3_at50: { ...sections['50'], reaction_kN: condition3.frame.results.nodeResults['50'].reaction[1] / 1000 },
    operatingReactions: Object.fromEntries(supportNodes.map((id) => [id,
      op.nodeResults[id].reaction.map((value, axis) => -value / (axis < 3 ? 1000 : 1e6))])),
    sections, sustainedExceeded: sections['50'].stressMPa > S302_SUSTAINED_ALLOWABLE_MPA, elbowFactors,
    frameStatus: { operating: operating.frame.status, condition3: condition3.frame.status },
    native50CodeStatus: condition3.members['45-50'].codeStress.status,
    native50Ratio: condition3.members['45-50'].codeStress.ratio,
    residual: Math.max(...[operating, condition1, condition2, condition3].map((c) => c.frame.results.freeResidualMax)),
  };
  return { ...values, checks: referenceChecks(values) };
}

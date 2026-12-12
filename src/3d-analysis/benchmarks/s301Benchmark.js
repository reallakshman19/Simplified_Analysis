import { runPcdSolver } from '../../core/pcd/pcdApi.js';
import { APPENDIX_S_ELBOW, appendixProjectInput, benchmarkFrame, compileAppendixFrame,
  requireBenchmark, sectionAtStation, stressAtStation } from './appendixSFrame.js';
import { buildS301Project, S301_RANGE_ALLOWABLE_MPA, S301_SUSTAINED_ALLOWABLE_MPA } from './s301Project.js';

// Reference facts from S301.5.1, S301.6 and S301.7. Null means the table did not list the quantity.
// For each station use [Ux mm, Uy mm, SUS MPa, EXP MPa] on the printed SI basis.
const stations = [
  ['10', '10-15', 0, [0, 0, 59.0, 6.43]],
  ['15', '10-15', 1, [21, -1, null, null]],
  ['20', '15-20', 1, [42, 0, 98.9, 10.7]],
  ['30 near', '30~elbow', 0, [50, -3, 52.7, 137]],
  ['30 mid', '30~elbow', 0.5, [51, -2, 69.1, 147]],
  ['30 far', '30~elbow', 1, [47, 2, 73.3, 128]],
  ['40 near', '40~elbow', 0, [-26, 18, 42.0, 168]],
  ['40 mid', '40~elbow', 0.5, [-30, 21, 42.1, 187]],
  ['40 far', '40~elbow', 1, [-29, 23, 46.0, 177]],
  ['45', '40-45', 1, [-21, 16, null, null]],
  ['50', '45-50', 1, [0, 0, 79.5, 86.4]],
];

// S301.5.2 gives the pipe load on the restraint in global axes.
const loads = [
  ['10', 0, 'Fx', -29.7], ['10', 1, 'Fy', -12.9], ['10', 5, 'Mz', -22.1],
  ['20', 1, 'Fy', -65.3],
  ['50', 0, 'Fx', 29.7], ['50', 1, 'Fy', 5.3], ['50', 5, 'Mz', -59.0],
];

export function buildS301BenchmarkInput() {
  return compileAppendixFrame(appendixProjectInput(buildS301Project(), 'S301'), ['20']);
}

function check(label, units, expected, actual) {
  requireBenchmark(Number.isFinite(actual), `S301 result unavailable for ${label}.`);
  return { label, units, expected, actual, difference: actual - expected,
    percentError: expected === 0 ? null : 100 * Math.abs((actual - expected) / expected) };
}

function sustainedStress(point, factors, allowanceMm) {
  const { odMm, nominalWallMm } = point.element.recoverySection;
  const bore = odMm - 2 * (nominalWallMm - allowanceMm);
  const pressureForce = point.element.pressure.internalMPa * Math.PI * bore ** 2 / 4;
  // Table S301.6 note (2) explicitly sums unsigned structural axial and pressure forces.
  const unsigned = { ...point, sample: { ...point.sample, axialN: Math.abs(point.sample.axialN) } };
  return stressAtStation(unsigned, factors, allowanceMm, pressureForce);
}

function expansionStress(hot, cold, factors) {
  const quantities = ['axialN', 'bendingYNmm', 'bendingZNmm', 'torsionNmm'];
  const sample = Object.fromEntries(quantities.map((quantity) => [quantity, hot.sample[quantity] - cold.sample[quantity]]));
  return stressAtStation({ ...hot, sample }, factors, 0);
}

export function runS301Benchmark({ input = buildS301BenchmarkInput(), solve = runPcdSolver } = {}) {
  const { solverId, geometry, baseSettings, cases, ranges } = input;
  // With the same wet weight, pressure stiffness and bilateral restraint at both endpoints,
  // OPE minus SUS isolates the thermal force range. Membrane pressure never enters this range.
  const run = solve(solverId, { geometry, baseSettings, cases, ranges });
  const operating = benchmarkFrame(run.results?.cases?.OPE, 'S301 OPE');
  const sustained = benchmarkFrame(run.results?.cases?.SUS, 'S301 SUS');
  const exp = run.results?.ranges?.EXP;
  requireBenchmark(exp?.members, 'S301 expansion range unavailable.');
  for (const id of ['30~elbow', '40~elbow']) {
    const factors = operating.componentMesh?.[id]?.directionalFactors;
    requireBenchmark(factors?.method === APPENDIX_S_ELBOW && factors.pressureCorrection === 'YES', `S301 pressure-corrected B31J factors unavailable at ${id}.`);
  }

  const movement = [], susChecks = [], expChecks = [];
  for (const [label, member, fraction, [x, y, susMPa, expMPa]] of stations) {
    const hot = sectionAtStation(operating, member, fraction);
    const cold = sectionAtStation(sustained, member, fraction);
    const [dx, dy] = operating.nodeResults[hot.nodeId].displacement;
    movement.push(check(`OPE ${label} Ux`, 'mm', x, dx), check(`OPE ${label} Uy`, 'mm', y, dy));
    if (susMPa !== null) {
      const code = run.results.cases.SUS.members[cold.elementId]?.codeStress;
      requireBenchmark(code?.sectionBasis === 'NOMINAL_LESS_APPLICABLE_ALLOWANCES', `S301 sustained section unavailable at ${label}.`);
      const allowance = geometry.segments.find(({ id }) => id === member).meta.codeProperties.internalAllowanceMm;
      susChecks.push(check(`SUS ${label}`, 'MPa', susMPa, sustainedStress(cold, code.factors, allowance)));
    }
    if (expMPa !== null) {
      const code = exp.members[hot.elementId]?.codeStress;
      requireBenchmark(code?.sectionBasis === 'NOMINAL', `S301 expansion section unavailable at ${label}.`);
      expChecks.push(check(`EXP ${label}`, 'MPa', expMPa, expansionStress(hot, cold, code.factors)));
    }
  }
  const reactions = loads.map(([node, axis, component, expected]) => check(`OPE ${node} ${component}`,
    axis < 3 ? 'kN' : 'kN·m', expected, -operating.nodeResults[node].reaction[axis] / (axis < 3 ? 1e3 : 1e6)));
  const maximum = (rows, allowableMPa) => ({ ...rows.reduce((a, b) => b.actual > a.actual ? b : a), allowableMPa });
  return {
    sustained: maximum(susChecks, S301_SUSTAINED_ALLOWABLE_MPA), expansion: maximum(expChecks, S301_RANGE_ALLOWABLE_MPA),
    checks: [...reactions, ...movement, ...susChecks, ...expChecks],
    frameResidualMax: Math.max(operating.freeResidualMax, sustained.freeResidualMax),
    nativeStatus: { sustained: run.results.cases.SUS.status, expansion: exp.status },
  };
}

import { runPcdSolver } from '../../core/pcd/pcdApi.js';
import { loadCaseInput } from '../solvers/pcdLoadCases.js';
import { caseRows } from '../solvers/pcdLoadCaseRows.js';
import { appendixProjectInput, benchmarkFrame, requireBenchmark, sectionAtStation } from './appendixSFrame.js';
import { buildCaepipeProblem2Project } from './caepipeProblem2Project.js';
import { flanges, hangers, movements, operatingEnds, reactions } from './caepipeProblem2Reference.js';

const RAD_TO_DEG = 180 / Math.PI;
const wrench = ['FX', 'FY', 'FZ', 'MX', 'MY', 'MZ'];
const motion = ['DX', 'DY', 'DZ', 'RX', 'RY', 'RZ'];
const wrenchUnits = ['N', 'N', 'N', 'N·m', 'N·m', 'N·m'];
const motionUnits = ['mm', 'mm', 'mm', 'deg', 'deg', 'deg'];

function comparison(group, label, units, expected, actual) {
  requireBenchmark(Number.isFinite(actual), `${label} is unavailable in the CAEPIPE comparison.`);
  return { group, label, units, expected, actual, difference: actual - expected };
}

function vectorChecks(group, label, names, units, expected, actual) {
  return names.map((name, i) => comparison(group, `${label} ${name}`, units[i], expected[i], actual[i]));
}

function localEnd(frame, segment, end) {
  const { element } = sectionAtStation(frame, segment, end);
  return { axes: element.localAxes, values: element.localEndForces.slice(6 * end, 6 * end + 6) };
}

function globalEnd({ axes, values }) {
  return values.map((_, i) => {
    const offset = i < 3 ? 0 : 3;
    const value = axes.reduce((sum, axis, j) => sum + axis[i % 3] * values[offset + j], 0);
    return i < 3 ? value : value / 1000;
  });
}

export function runCaepipeProblem2Benchmark() {
  const project = buildCaepipeProblem2Project();
  const { model, options } = appendixProjectInput(project, 'CAEPIPE Problem 2');
  // Same load-case compiler as the canvas, without B31.3 stress-only station subdivisions.
  const input = loadCaseInput(model, { ...options, code: null });
  const run = runPcdSolver(input.solverId, { geometry: input.geometry, cases: input.cases, baseSettings: input.baseSettings });
  const frames = Object.fromEntries(input.cases.map(({ id }) => [id, benchmarkFrame(run.results?.cases?.[id], `CAEPIPE Problem 2 ${id}`)]));
  requireBenchmark(frames.OPE.thermalLoadBasis === 'THERMAL_INCLUDED', 'CAEPIPE Problem 2 OPE thermal loads are unavailable.');
  const checks = [];
  for (const [id, frame] of Object.entries(frames)) {
    for (const [node, expected] of Object.entries(movements[id])) {
      const solved = frame.nodeResults[input.find(node)]?.displacement ?? [];
      checks.push(...vectorChecks('Movements', `${id} ${node}`, motion, motionUnits, expected,
        solved.map((value, axis) => axis < 3 ? value : value * RAD_TO_DEG)));
    }
    for (const [node, expected] of Object.entries(reactions[id])) {
      const solved = frame.nodeResults[input.find(node)]?.reaction ?? [];
      const group = node === '50' ? 'Pump suction' : 'Other restraints';
      checks.push(...vectorChecks(group, `${id} ${node}`, wrench, wrenchUnits, expected, solved.map((value, axis) => -value / (axis < 3 ? 1 : 1000))));
    }
    for (const row of caseRows(model, input, { results: frame })) {
      const reference = hangers[row.nodeId];
      if (!reference) continue;
      checks.push(comparison('Hangers', `${id} ${row.nodeId} upward load`, 'N', reference[id], row.F_N.Y));
      if (id === 'OPE') checks.push(comparison('Hangers', `OPE ${row.nodeId} travel from zero`, 'mm', reference.travel, row.move_mm.Y));
    }
  }
  for (const [id, ends] of Object.entries(operatingEnds)) {
    ends.forEach((expected, i) => {
      const node = id.split('-')[i];
      checks.push(...vectorChecks('Member end loads', `OPE ${id} · ${node}`, wrench, wrenchUnits,
        expected, globalEnd(localEnd(frames.OPE, id, i))));
    });
  }
  for (const [node, id, end, expected] of flanges) {
    const { values } = localEnd(frames.OPE, id, end);
    checks.push(comparison('Flange bending', `OPE flange ${node}`, 'N·m', expected, Math.hypot(values[4], values[5]) / 1000));
  }
  return {
    checks, residualMax: Math.max(frames.SUS.freeResidualMax, frames.OPE.freeResidualMax),
    massKg: frames.OPE.totalMassKg,
  };
}

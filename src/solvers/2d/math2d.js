/**
 * Core mathematical functions for 2D screening calculations.
 * Deterministic, stateless, unit-declared, and benchmarkable.
 */

import { readFiniteNumber } from '../../core/solvers/readFiniteNumber.js';

export const UNIT_SYSTEM_2D = Object.freeze({
  length: 'in',
  force: 'lbf',
  stress: 'psi',
  moment: 'in-lbf'
});

const positive = (value) => Number.isFinite(value) && value > 0;

function normalizeArgs(args, keys) {
  if (args.length === 1 && args[0] && typeof args[0] === 'object' && !Array.isArray(args[0])) {
    return args[0];
  }
  return keys.reduce((acc, key, idx) => {
    acc[key] = args[idx];
    return acc;
  }, {});
}

function invalidResult({ methodId, formulaIds, inputs, code, message }) {
  return {
    moduleId: '2d-math',
    methodId,
    formulaIds,
    unitSystem: UNIT_SYSTEM_2D,
    inputs,
    outputs: {},
    status: 'FAILED',
    diagnostics: [{ severity: 'ERROR', code, message }],
    error: message
  };
}

function withContract({ methodId, formulaIds, inputs, outputs, type }) {
  if (Object.values(outputs).some((value) => !Number.isFinite(value))) {
    return invalidResult({ methodId, formulaIds, inputs, code: '2D_NONFINITE_RESULT', message: 'The calculation exceeded the supported numeric range.' });
  }
  return {
    moduleId: '2d-math',
    type,
    status: 'PASSED',
    methodId,
    formulaIds,
    unitSystem: UNIT_SYSTEM_2D,
    inputs,
    outputs,
    diagnostics: [],
    ...outputs
  };
}

/** Cantilever with end load: M = P L, S = M / Z, d = P L^3 / 3EI. */
export function calcCantileverEndLoad(...args) {
  const input = normalizeArgs(args, ['P', 'L', 'E', 'I', 'Z']);
  const P = readFiniteNumber(input.P);
  const L = readFiniteNumber(input.L);
  const E = readFiniteNumber(input.E);
  const I = readFiniteNumber(input.I);
  const Z = readFiniteNumber(input.Z);
  const formulaIds = ['CANTILEVER_M_PL', 'CANTILEVER_STRESS_M_OVER_Z', 'CANTILEVER_DELTA_PL3_3EI'];
  if (P === null || ![L, E, I, Z].every(positive)) {
    return invalidResult({ methodId: 'CANTILEVER_END_LOAD', formulaIds, inputs: input, code: '2D_INVALID_INPUT', message: 'Cantilever requires a finite end load P and positive L, E, I and Z.' });
  }
  const moment = P * L;
  const stress = moment / Z;
  const delta = (P * Math.pow(L, 3)) / (3 * E * I);
  return withContract({
    methodId: 'CANTILEVER_END_LOAD',
    formulaIds,
    inputs: { P, L, E, I, Z },
    outputs: { moment, stress, delta },
    type: 'CANTILEVER_END_LOAD'
  });
}

/** Simply supported span with uniformly distributed load. */
export function calcSimpleSpanDistributedLoad(...args) {
  const input = normalizeArgs(args, ['w', 'L', 'E', 'I', 'Z']);
  const w = readFiniteNumber(input.w);
  const L = readFiniteNumber(input.L);
  const E = readFiniteNumber(input.E);
  const I = readFiniteNumber(input.I);
  const Z = readFiniteNumber(input.Z);
  const formulaIds = ['SIMPLE_SPAN_UDL_M_WL2_8', 'CANTILEVER_STRESS_M_OVER_Z', 'SIMPLE_SPAN_UDL_DELTA_5WL4_384EI'];
  if (w === null || ![L, E, I, Z].every(positive)) {
    return invalidResult({ methodId: 'SIMPLE_SPAN_DISTRIBUTED', formulaIds, inputs: input, code: '2D_INVALID_INPUT', message: 'Simple span requires a finite distributed load w and positive L, E, I and Z.' });
  }
  const moment = (w * Math.pow(L, 2)) / 8;
  const stress = moment / Z;
  const delta = (5 * w * Math.pow(L, 4)) / (384 * E * I);
  return withContract({
    methodId: 'SIMPLE_SPAN_DISTRIBUTED',
    formulaIds,
    inputs: { w, L, E, I, Z },
    outputs: { moment, stress, delta },
    type: 'SIMPLE_SPAN_DISTRIBUTED'
  });
}

/** Guided cantilever thermal displacement, 12EIδ/L³ form. */
export function calcGuidedCantileverThermal(...args) {
  const input = normalizeArgs(args, ['deltaX', 'L', 'E', 'I', 'OD', 'Z']);
  const deltaX = readFiniteNumber(input.deltaX);
  const L = readFiniteNumber(input.L);
  const E = readFiniteNumber(input.E);
  const I = readFiniteNumber(input.I);
  const OD = readFiniteNumber(input.OD);
  const Z = input.Z === undefined && positive(I) && positive(OD) ? (2 * I) / OD : readFiniteNumber(input.Z);
  const formulaIds = ['GUIDED_CANTILEVER_F_12EID_OVER_L3', 'GUIDED_CANTILEVER_M_FL_OVER_2', 'CANTILEVER_STRESS_M_OVER_Z'];
  if (deltaX === null || ![L, E, I, OD, Z].every(positive)) {
    return invalidResult({ methodId: 'GC_BASIC_12EI', formulaIds, inputs: input, code: '2D_INVALID_INPUT', message: 'Guided cantilever requires a finite displacement deltaX and positive L, E, I, OD and section modulus.' });
  }
  const force = (12 * E * I * deltaX) / Math.pow(L, 3);
  const moment = (force * L) / 2;
  const stress = moment / Z;
  return withContract({
    methodId: 'GC_BASIC_12EI',
    formulaIds,
    inputs: { deltaX, L, E, I, OD, Z },
    outputs: { force, moment, stress },
    type: 'GUIDED_CANTILEVER_THERMAL'
  });
}

/** Concentrated load bending check on a simple span. */
export function calcSimpleSpanPointLoad(...args) {
  const input = normalizeArgs(args, ['P', 'L', 'a', 'E', 'I', 'Z']);
  const P = readFiniteNumber(input.P);
  const L = readFiniteNumber(input.L);
  const a = readFiniteNumber(input.a);
  const E = readFiniteNumber(input.E);
  const I = readFiniteNumber(input.I);
  const Z = readFiniteNumber(input.Z);
  const formulaIds = ['SIMPLE_SPAN_POINT_M_PAB_OVER_L', 'CANTILEVER_STRESS_M_OVER_Z'];
  if (P === null || a === null || ![L, E, I, Z].every(positive) || a < 0 || a > L) {
    return invalidResult({ methodId: 'SIMPLE_SPAN_CONCENTRATED', formulaIds, inputs: input, code: '2D_INVALID_INPUT', message: 'Concentrated load requires finite P, a position a from 0 through L and positive L, E, I and Z.' });
  }
  const b = L - a;
  const moment = (P * a * b) / L;
  const stress = moment / Z;
  const delta = (P * Math.pow(a, 2) * Math.pow(b, 2)) / (3 * E * I * L);
  return withContract({
    methodId: 'SIMPLE_SPAN_CONCENTRATED',
    formulaIds,
    inputs: { P, L, a, E, I, Z },
    outputs: { moment, stress, delta },
    type: 'SIMPLE_SPAN_CONCENTRATED'
  });
}

export const calcSimpleSpanConcentratedLoad = calcSimpleSpanPointLoad;

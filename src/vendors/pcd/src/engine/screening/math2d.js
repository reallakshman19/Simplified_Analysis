import { UNIT_CONTRACTS } from '../units.js';
import { readFinite } from '../../validation/preSolveChecks.js';

const pos = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0;

function fail2d(methodId, formulaIds, inputs, message) {
  return {
    methodId,
    engineeringLevel: 'SCREENING',
    unitSystem: UNIT_CONTRACTS.US_SCREENING,
    status: 'FAILED',
    diagnostics: [{ code: '2D_INVALID_INPUT', severity: 'ERROR', message }],
    results: { inputs, outputs: {} },
    formulaIds,
  };
}

export function calcCantileverEndLoad({ P, L, E, I, Z } = {}) {
  const vals = [readFinite(P), readFinite(L), readFinite(E), readFinite(I), readFinite(Z)];
  const [pV, lV, eV, iV, zV] = vals;
  const formulaIds = ['CANTILEVER_M_PL', 'CANTILEVER_STRESS_M_OVER_Z', 'CANTILEVER_DELTA_PL3_3EI'];
  if (pV === null || ![lV, eV, iV, zV].every(pos)) {
    return fail2d('CANTILEVER_END_LOAD', formulaIds, { P, L, E, I, Z }, 'Cantilever requires finite P and positive L, E, I, Z.');
  }
  const moment = pV * lV;
  const stress = moment / zV;
  const delta = (pV * (lV ** 3)) / (3 * eV * iV);
  return {
    methodId: 'CANTILEVER_END_LOAD',
    engineeringLevel: 'SCREENING',
    unitSystem: UNIT_CONTRACTS.US_SCREENING,
    status: 'PASSED',
    formulaIds,
    formulaTrace: [{ name: 'Cantilever End Load', expression: 'M=P*L; S=M/Z; d=P*L^3/(3EI)', values: { moment, stress, delta } }],
    results: { inputs: { P: pV, L: lV, E: eV, I: iV, Z: zV }, outputs: { moment, stress, delta } },
  };
}

export function calcSimpleSpanDistributedLoad({ w, L, E, I, Z } = {}) {
  const [wV, lV, eV, iV, zV] = [readFinite(w), readFinite(L), readFinite(E), readFinite(I), readFinite(Z)];
  const formulaIds = ['SIMPLE_SPAN_UDL_M_WL2_8', 'CANTILEVER_STRESS_M_OVER_Z', 'SIMPLE_SPAN_UDL_DELTA_5WL4_384EI'];
  if (wV === null || ![lV, eV, iV, zV].every(pos)) {
    return fail2d('SIMPLE_SPAN_DISTRIBUTED', formulaIds, { w, L, E, I, Z }, 'Simple span requires finite w and positive L, E, I, Z.');
  }
  const moment = (wV * (lV ** 2)) / 8;
  const stress = moment / zV;
  const delta = (5 * wV * (lV ** 4)) / (384 * eV * iV);
  return {
    methodId: 'SIMPLE_SPAN_DISTRIBUTED',
    engineeringLevel: 'SCREENING',
    unitSystem: UNIT_CONTRACTS.US_SCREENING,
    status: 'PASSED',
    formulaIds,
    formulaTrace: [{ name: 'Simple Span UDL', expression: 'M=wL^2/8; d=5wL^4/(384EI)', values: { moment, stress, delta } }],
    results: { inputs: { w: wV, L: lV, E: eV, I: iV, Z: zV }, outputs: { moment, stress, delta } },
  };
}

export function calcSimpleSpanPointLoad({ P, L, a, E, I, Z } = {}) {
  const [pV, lV, aV, eV, iV, zV] = [readFinite(P), readFinite(L), readFinite(a), readFinite(E), readFinite(I), readFinite(Z)];
  const formulaIds = ['SIMPLE_SPAN_POINT_M_PAB_OVER_L', 'CANTILEVER_STRESS_M_OVER_Z'];
  if (pV === null || aV === null || aV < 0 || aV > lV || ![lV, eV, iV, zV].every(pos)) {
    return fail2d('SIMPLE_SPAN_CONCENTRATED', formulaIds, { P, L, a, E, I, Z }, 'Point load requires finite P, 0 <= a <= L, positive L, E, I, Z.');
  }
  const bV = lV - aV;
  const moment = (pV * aV * bV) / lV;
  const stress = moment / zV;
  const delta = (pV * (aV ** 2) * (bV ** 2)) / (3 * eV * iV * lV);
  return {
    methodId: 'SIMPLE_SPAN_CONCENTRATED',
    engineeringLevel: 'SCREENING',
    unitSystem: UNIT_CONTRACTS.US_SCREENING,
    status: 'PASSED',
    formulaIds,
    formulaTrace: [{ name: 'Simple Span Point Load', expression: 'M=Pab/L; d=Pa^2b^2/(3EIL)', values: { moment, stress, delta } }],
    results: { inputs: { P: pV, L: lV, a: aV, E: eV, I: iV, Z: zV }, outputs: { moment, stress, delta } },
  };
}

export function calcGuidedCantileverThermal({ deltaX, L, E, I, OD, Z } = {}) {
  const [dV, lV, eV, iV, odV] = [readFinite(deltaX), readFinite(L), readFinite(E), readFinite(I), readFinite(OD)];
  const zV = Z === undefined && pos(iV) && pos(odV) ? (2 * iV) / odV : readFinite(Z);
  const formulaIds = ['GUIDED_CANTILEVER_F_12EID_OVER_L3', 'GUIDED_CANTILEVER_M_FL_OVER_2', 'CANTILEVER_STRESS_M_OVER_Z'];
  if (dV === null || ![lV, eV, iV, odV, zV].every(pos)) {
    return fail2d('GC_BASIC_12EI', formulaIds, { deltaX, L, E, I, OD, Z }, 'Guided cantilever requires finite deltaX and positive L, E, I, OD, Z.');
  }
  const force = (12 * eV * iV * dV) / (lV ** 3);
  const moment = (force * lV) / 2;
  const stress = moment / zV;
  return {
    methodId: 'GC_BASIC_12EI',
    engineeringLevel: 'SCREENING',
    unitSystem: UNIT_CONTRACTS.US_SCREENING,
    status: 'PASSED',
    formulaIds,
    formulaTrace: [{ name: 'Guided Cantilever', expression: 'F=12EI*d/L^3; M=FL/2; S=M/Z', values: { force, moment, stress } }],
    results: { inputs: { deltaX: dV, L: lV, E: eV, I: iV, OD: odV, Z: zV }, outputs: { force, moment, stress } },
  };
}

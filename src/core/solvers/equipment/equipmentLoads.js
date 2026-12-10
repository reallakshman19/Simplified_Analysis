/**
 * Nozzle and flange loads for Pipe Solver, the rack and 3D Calc (plan step S8 shim).
 *
 * The formulas come from PipeComponentData (wrench3d and nozzleEval) through the one gate,
 * src/core/pcd/pcdApi.js, so there is one copy of them. This file keeps only what PCD does not
 * carry: the unit constants, radialMomentInteraction, Simplified's input guards, and the result
 * fields its callers read (MIST coefficients, flange factors, the vendor-limit note).
 *
 * Canonical wrench: force N, moment N-mm, point mm, global Cartesian axes.
 */
import {
  nozzleAxes, translateWrench, toNozzleLoads,
  fromFrameReaction as pcdFromFrameReaction, combineWrenches as pcdCombineWrenches,
  vendorInteraction as pcdVendorInteraction, mistShell as pcdMistShell, flangeScreen as pcdFlangeScreen,
} from '../../pcd/pcdApi.js';

export { nozzleAxes, translateWrench, toNozzleLoads };

export const N_PER_LBF = 4.4482216152605;
export const NMM_PER_INLBF = N_PER_LBF * 25.4;
export const PSI_TO_MPA = 0.006894757293168;

const finite = (x) => typeof x === 'number' && Number.isFinite(x);
const vector = (v, n) => Array.isArray(v) && v.length === n && v.every(finite);

/** Pipe-on-equipment wrench at a node. Simplified asks for a CALCULATED frame and a fixed or sprung node. */
export function fromFrameReaction(frame, geometry, nodeId) {
  const n = geometry?.nodes?.find((node) => node.id === nodeId);
  const r = frame?.nodeResults?.[nodeId];
  if (frame?.status !== 'CALCULATED' || !n || !vector(r?.reaction, 6)) throw Error(`Spatial reaction unavailable at ${nodeId}`);
  if (!r.fixed?.length && !r.springs?.some((x) => x > 0)) throw Error(`Node ${nodeId} is not a restrained equipment connection`);
  return pcdFromFrameReaction(frame, geometry, nodeId);
}

/** Signed sum of wrenches at one point. Simplified asks for an explicit factor on every term. */
export function combineWrenches(terms, point) {
  if (!Array.isArray(terms) || !terms.length) throw Error('Load combination is empty');
  if (!terms.every(({ factor }) => finite(factor))) throw Error('Invalid load factor');
  return pcdCombineWrenches(terms, point);
}

export function vendorInteraction(values, allowables, method = 'max') {
  return { ...pcdVendorInteraction(values, allowables, method), note: 'Only explicitly supplied limits are compared; no vendor acceptance is implied.' };
}

// Existing repository shell-shakedown screening equation; imperial inputs.
export function mistShell(input) {
  const { radial = 3, longitudinal = 1.5, circumferential = 1.15, referenceRadiusIn = 10 } = input?.coefficients ?? {};
  return { ...pcdMistShell(input), coefficients: { radial, longitudinal, circumferential, referenceRadiusIn } };
}

// Preserve the legacy Koves-style capacity equation without claiming code applicability.
export function flangeScreen(input) {
  const { F_M = 1, axialCoefficient = 4, momentCoefficient = 16 } = input ?? {};
  return { ...pcdFlangeScreen(input), F_M, axialCoefficient, momentCoefficient };
}

export function radialMomentInteraction({ radial, moment, radialAllowable, momentAllowable }) {
  if (![radial, moment, radialAllowable, momentAllowable].every(finite) || radialAllowable <= 0 || momentAllowable <= 0) return null;
  return Math.abs(radial) / radialAllowable + Math.abs(moment) / momentAllowable;
}

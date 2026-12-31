import { solveGc3dKernel } from './gc3d.js';
import { UNIT_CONTRACTS } from '../units.js';
import { classifyGeometryApplicability } from '../../validation/qualificationRouter.js';
import { readFinite } from '../../validation/preSolveChecks.js';
import { resolveMaterialProperties } from '../props/materialProps.js';

const feetPerUnit = { mm: 1 / 304.8, in: 1 / 12, ft: 1 };
const directionDot = (a, b) => a.reduce((sum, value, i) => sum + value * b[i], 0);

function routeShape(segments, app) {
  if (app.componentCount !== 1 || app.hasBranches || app.cycleCount || app.arcCount || app.invalidEdges) return 'LOOP_OR_MULTI_LEG';
  if (segments.some(({ lenFt }) => !(lenFt > 0))) return 'MULTI_LEG';
  const links = new Map();
  for (const segment of segments) {
    for (const id of [segment.start, segment.end]) {
      if (!links.has(id)) links.set(id, []);
      links.get(id).push(segment);
    }
  }
  let node = [...links].find(([, neighbors]) => neighbors.length === 1)?.[0];
  let previous;
  const directions = [];
  for (let n = 0; n < segments.length; n++) {
    const segment = links.get(node)?.find((s) => s !== previous);
    if (!segment) return 'LOOP_OR_MULTI_LEG';
    const forward = node === segment.start;
    const direction = segment.vector.map((v) => (forward ? v : -v) / segment.lenFt);
    if (!directions.length || directionDot(directions.at(-1), direction) < 1 - 1e-8) directions.push(direction);
    node = forward ? segment.end : segment.start;
    previous = segment;
  }
  if (directions.length === 1) return 'STRAIGHT_RUN';
  if (directions.length === 2) return directionDot(...directions) > -1 + 1e-8 ? 'L_SHAPE' : 'MULTI_LEG';
  if (directions.length === 3 && directionDot(directions[0], directions[2]) > 1 - 1e-8) return 'Z_SHAPE';
  return 'LOOP_OR_MULTI_LEG';
}

export function solveSimplified2DKernel(input = {}, params = {}) {
  const unit = input.unit ?? 'mm';
  if (!Object.hasOwn(feetPerUnit, unit)) return {
    methodId: 'SIMPLIFIED_2D', unitSystem: UNIT_CONTRACTS.US_SCREENING, status: 'NOT_QUALIFIED',
    diagnostics: [{ code: '2D_UNSUPPORTED_LENGTH_UNIT', severity: 'ERROR', message: '2D geometry length unit must be mm, in, or ft.' }],
  };
  const app = classifyGeometryApplicability({ ...input, unit });
  if (app.topologyClass === 'EMPTY') {
    return {
      methodId: 'SIMPLIFIED_2D_EMPTY', unitSystem: UNIT_CONTRACTS.US_SCREENING, status: 'NOT_QUALIFIED',
      diagnostics: app.diagnostics, results: { geometryType: 'EMPTY', stats: { Lreq: 0, Scalc: 0, ratio: null } },
    };
  }
  if (!app.isPlanar) {
    return {
      methodId: 'SIMPLIFIED_2D_NON_PLANAR', unitSystem: UNIT_CONTRACTS.US_SCREENING, status: 'NOT_QUALIFIED',
      diagnostics: [{ code: '2D_NON_PLANAR_REJECTED', severity: 'ERROR', message: 'Route spans all 3 axes; 2D planar screening disqualified.' }],
      results: { geometryType: 'NON_PLANAR_3D', stats: { Lreq: 0, Scalc: 0, ratio: null } },
    };
  }

  const nodes = Array.isArray(input.nodes)
    ? Object.fromEntries(input.nodes.map((n) => [n.id, n]))
    : (input.nodes || {});
  const toFt = feetPerUnit[unit];
  const segs = (input.segments || []).map((s) => {
    const start = s.startNodeId ?? s.startNode, end = s.endNodeId ?? s.endNode;
    const a = nodes[start] || {}, b = nodes[end] || {};
    const vector = ['x', 'y', 'z'].map((axis, i) => ((b.pos?.[i] ?? b[axis] ?? 0) - (a.pos?.[i] ?? a[axis] ?? 0)) * toFt);
    const [dx, dy, dz] = vector.map(Math.abs);
    const lenFt = Math.hypot(dx, dy, dz);
    const axis = dx >= dy && dx >= dz ? 'X' : dy >= dz ? 'Y' : 'Z';
    return { start, end, vector, lenFt, axis };
  });

  const plane = app.activeAxes.length === 2 ? app.activeAxes.join('') : `${app.activeAxes[0] || 'X'}Y`;
  const ax1 = app.activeAxes[0] || 'X';
  const ax2 = app.activeAxes[1] || (ax1 === 'X' ? 'Y' : 'X');
  const len1 = segs.filter((s) => s.axis === ax1).reduce((sum, s) => sum + s.lenFt, 0);
  const len2 = segs.filter((s) => s.axis === ax2).reduce((sum, s) => sum + s.lenFt, 0);

  const geometryType = routeShape(segs, app);

  const tOp = readFinite(params.tOperate ?? params.tempF) ?? 300;
  const tInst = readFinite(params.tInstall ?? 70) ?? 70;
  const mat = resolveMaterialProperties(params.material || 'Carbon Steel', tOp, tInst, {
    rangePolicy: params.materialRangePolicy,allowFamilyScreening:params.allowFamilyScreening, materialCurves: params.materialCurves,
    modulusPsi: params.E_psi, expansionInPer100ft: params.expansionInPer100ft,
  });

  const E_psi = readFinite(params.E_psi) ?? mat.E_psi;
  const odIn = readFinite(params.od_in ?? (params.od_mm == null ? null : params.od_mm / 25.4));
  const allowable = readFinite(Object.hasOwn(params, 'Sa_psi') ? params.Sa_psi : params.allowableStressPsi);
  const saPsi = allowable > 0 ? allowable : null;
  const expRate = readFinite(params.expansionInPer100ft) ?? mat.expansionInPer100ft;

  const genLeg = Math.max(len1, len2);
  const absLeg = Math.min(len1, len2);
  const deltaIn = Number.isFinite(expRate)?(genLeg / 100) * expRate:null;
  const lReqFt = [E_psi,odIn,deltaIn,saPsi].every(Number.isFinite)&&E_psi>0&&odIn>0&&saPsi>0?Math.sqrt(3*E_psi*odIn*Math.abs(deltaIn)/(144*saPsi)):null;
  const effAbs = geometryType === 'LOOP_OR_MULTI_LEG' ? absLeg + Math.min(len1, len2) : absLeg;
  const physical = solveGc3dKernel({ ...input, unit, params: { ...params, od_in: odIn, Sa_psi: saPsi } });
  const stresses=(physical.results?.legResults??[]).map(l=>l.SE_psi).filter(Number.isFinite);
  const sCalc=stresses.length?Math.max(...stresses):null;
  const ratio=physical.results?.maxRatio??null;
  const status=physical.status;


  return {
    methodId: `SIMPLIFIED_2D_${geometryType}`,
    engineeringLevel: 'SCREENING',
    unitSystem: UNIT_CONTRACTS.US_SCREENING,
    meta: { valueUnits: { Lreq: 'ft', Scalc: 'psi', Sa: 'psi', genLeg: 'ft', absLeg: 'ft', dx: 'in' } },
    status,
    diagnostics: physical.diagnostics ?? [],
    warnings:[...mat.warnings,...(physical.warnings||[])],
    formulaIds: ['B31_3_THERMAL_EXPANSION', 'GUIDED_CANTILEVER_LREQ', physical.results?.frame?.methodId==='PHYSICAL_FORCE_FLEXIBILITY_3D'?'PHYSICAL_FORCE_FLEXIBILITY_3D':'EULER_BERNOULLI_3D_12X12'],
    formulaTrace: [
      { name: 'Thermal Growth', expression: 'delta_in = (L_gen / 100) * e', values: { genLeg, expRate, deltaIn } },
      { name: 'Guided Cantilever Length', expression: 'L_req = sqrt(3*E*D*delta / (144*Sa))', values: { E_psi, odIn, saPsi, lReqFt } },
      { name: 'Frame stress screen', expression: 'max(available member stress screen)', values: { effAbs, sCalc, ratio } },
    ],
    results: {
      geometryType, plane,
      stats: { Lreq: lReqFt, Scalc: sCalc, Sa: saPsi, ratio, genLeg, absLeg: effAbs, dx: deltaIn },
      segmentCount: segs.length,physical:physical.results,
    },
  };
}

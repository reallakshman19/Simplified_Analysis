import { solveGc3dKernel } from './gc3d.js';
import { UNIT_CONTRACTS } from '../units.js';
import { classifyGeometryApplicability } from '../../validation/qualificationRouter.js';
import { readFinite } from '../../validation/preSolveChecks.js';
import { resolveMaterialProperties } from '../props/materialProps.js';

export function solveSimplified2DKernel(input = {}, params = {}) {
  const app = classifyGeometryApplicability(input);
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
  const unit = input.unit || 'mm';
  const toFt = unit === 'ft' ? 1 : unit === 'in' ? 1 / 12 : 1 / 304.8;
  const segs = (input.segments || []).map((s) => {
    const a = nodes[s.startNodeId ?? s.startNode] || {};
    const b = nodes[s.endNodeId ?? s.endNode] || {};
    const dx = Math.abs(Number(b.pos?.[0] ?? b.x ?? 0) - Number(a.pos?.[0] ?? a.x ?? 0)) * toFt;
    const dy = Math.abs(Number(b.pos?.[1] ?? b.y ?? 0) - Number(a.pos?.[1] ?? a.y ?? 0)) * toFt;
    const dz = Math.abs(Number(b.pos?.[2] ?? b.z ?? 0) - Number(a.pos?.[2] ?? a.z ?? 0)) * toFt;
    const lenFt = Math.hypot(dx, dy, dz);
    const axis = dx >= dy && dx >= dz ? 'X' : dy >= dz ? 'Y' : 'Z';
    return { id: s.id, lenFt, axis, dx, dy, dz };
  });

  const plane = app.activeAxes.length === 2 ? app.activeAxes.join('') : `${app.activeAxes[0] || 'X'}Y`;
  const ax1 = app.activeAxes[0] || 'X';
  const ax2 = app.activeAxes[1] || (ax1 === 'X' ? 'Y' : 'X');
  const len1 = segs.filter((s) => s.axis === ax1).reduce((sum, s) => sum + s.lenFt, 0);
  const len2 = segs.filter((s) => s.axis === ax2).reduce((sum, s) => sum + s.lenFt, 0);

  const count = segs.length;
  const geometryType = count === 1 ? 'STRAIGHT_RUN'
    : count === 2 ? 'L_SHAPE'
      : count === 3 && Math.min(len1, len2) > 0 ? 'Z_SHAPE'
        : count >= 4 ? 'LOOP_OR_MULTI_LEG' : 'MULTI_LEG';

  const tOp = readFinite(params.tOperate ?? params.tempF) ?? 300;
  const tInst = readFinite(params.tInstall ?? 70) ?? 70;
  const mat = resolveMaterialProperties(params.material || 'Carbon Steel', tOp, tInst, {
    rangePolicy: params.materialRangePolicy,allowFamilyScreening:params.allowFamilyScreening, materialCurves: params.materialCurves,
    modulusPsi: params.E_psi, expansionInPer100ft: params.expansionInPer100ft,
  });

  const E_psi = readFinite(params.E_psi) ?? mat.E_psi;
  const odIn = readFinite(params.od_in ?? (params.od_mm ? params.od_mm / 25.4 : 8.625));
  const saPsi = readFinite(params.Sa_psi ?? params.allowableStressPsi) ?? 20000;
  const expRate = readFinite(params.expansionInPer100ft) ?? mat.expansionInPer100ft;

  const genLeg = Math.max(len1, len2);
  const absLeg = Math.max(1e-6, len1 + len2 - genLeg);
  const deltaIn = Number.isFinite(expRate)?(genLeg / 100) * expRate:null;
  const lReqFt = [E_psi,odIn,deltaIn,saPsi].every(Number.isFinite)&&E_psi>0&&odIn>0&&saPsi>0?Math.sqrt(3*E_psi*odIn*Math.abs(deltaIn)/(144*saPsi)):null;
  const effAbs = geometryType === 'LOOP_OR_MULTI_LEG' ? absLeg + Math.min(len1, len2) : absLeg;
  const physical = solveGc3dKernel({...input,params:{...params,Sa_psi:saPsi}});
  const stresses=(physical.results?.legResults??[]).map(l=>l.SE_psi).filter(Number.isFinite);
  const sCalc=stresses.length?Math.max(...stresses):null;
  const ratio=physical.results?.maxRatio??null;
  const status=physical.status;


  return {
    methodId: `SIMPLIFIED_2D_${geometryType}`,
    engineeringLevel: 'SCREENING',
    unitSystem: UNIT_CONTRACTS.US_SCREENING,
    status,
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

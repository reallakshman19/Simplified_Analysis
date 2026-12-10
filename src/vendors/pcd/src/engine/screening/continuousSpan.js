import {solveBeamContact} from './beamContact.js';
import { solvePhysicalBeam } from './physicalBeam.js';
import { solveTridiagonal, spanEndSlopeTerms } from './beamStatics.js';

export const CONTINUOUS_SPAN_METHODS = Object.freeze({
  CLAPEYRON_LIFTOFF: 'CLAPEYRON_LIFTOFF_V1',
  LEVER_OVERHANG: 'LEVER_OVERHANG_MOMENT_V1',
});

function normalizeStations(supports = [], tolMm = 1) {
  const sorted = [...supports].sort((a, b) => a.chainageMm - b.chainageMm);
  const groups = [];
  for (const sup of sorted) {
    const prev = groups.at(-1);
    if (prev && Math.abs(sup.chainageMm - prev.chainageMm) <= tolMm) {
      prev.siteIds.push(sup.siteId);
      prev.twoWay = prev.twoWay || Boolean(sup.twoWay);
    } else {
      groups.push({ siteId: sup.siteId, siteIds: [sup.siteId], chainageMm: sup.chainageMm, twoWay: Boolean(sup.twoWay) });
    }
  }
  return groups;
}

function overhangMoments(loads, xFirst, xLast) {
  let m0 = 0;
  let rLeft = 0;
  let mEnd = 0;
  let rRight = 0;
  for (const ld of loads) {
    const c = ld.chainageMm !== undefined ? ld.chainageMm : (ld.startMm + ld.endMm) / 2;
    if (c < xFirst && ld.chainageMm !== undefined) { rLeft += ld.forceN; m0 -= ld.forceN * (xFirst - c); }
    else if (ld.startMm !== undefined && ld.startMm < xFirst) {
      const e = Math.min(xFirst, ld.endMm);
      const f = ld.forceN * ((e - ld.startMm) / Math.max(1e-9, ld.endMm - ld.startMm));
      rLeft += f;
      m0 -= f * (xFirst - (ld.startMm + e) / 2);
    }
    if (c >= xLast && ld.chainageMm !== undefined) { rRight += ld.forceN; mEnd -= ld.forceN * (c - xLast); }
    else if (ld.endMm !== undefined && ld.endMm > xLast) {
      const s = Math.max(xLast, ld.startMm);
      const f = ld.forceN * ((ld.endMm - s) / Math.max(1e-9, ld.endMm - ld.startMm));
      rRight += f;
      mEnd -= f * ((s + ld.endMm) / 2 - xLast);
    }
  }
  return { m0, rLeft, mEnd, rRight };
}

function solveActiveBeam(stations, loads) {
  const m = stations.length;
  const totalForceN = loads.reduce((s, l) => s + l.forceN, 0);
  if (m === 1) {
    const x0 = stations[0].chainageMm;
    const mom = loads.reduce((s, l) => s + l.forceN * ((l.chainageMm ?? (l.startMm + l.endMm) / 2) - x0), 0);
    return { reactions: [totalForceN], moments: [mom], singleOverturn: mom };
  }

  const ov = overhangMoments(loads, stations[0].chainageMm, stations[m - 1].chainageMm);
  const spans = Array.from({ length: m - 1 }, (_, k) => spanEndSlopeTerms(loads, stations[k].chainageMm, stations[k + 1].chainageMm));
  const moments = Array(m).fill(0);
  moments[0] = ov.m0;
  moments[m - 1] = ov.mEnd;

  const interior = m - 2;
  if (interior > 0) {
    const a = Array(interior).fill(0);
    const b = Array(interior).fill(0);
    const c = Array(interior).fill(0);
    const rhs = Array(interior).fill(0);
    for (let k = 0; k < interior; k += 1) {
      a[k] = spans[k].L;
      b[k] = 2 * (spans[k].L + spans[k + 1].L);
      c[k] = spans[k + 1].L;
      rhs[k] = -(spans[k].sixAaL + spans[k + 1].sixAbL);
      if (k === 0) rhs[k] -= spans[k].L * ov.m0;
      if (k === interior - 1) rhs[k] -= spans[k + 1].L * ov.mEnd;
    }
    solveTridiagonal(interior, a, b, c, rhs).forEach((val, idx) => { moments[idx + 1] = val; });
  }

  const reactions = Array(m).fill(0);
  reactions[0] += ov.rLeft;
  reactions[m - 1] += ov.rRight;
  spans.forEach((sp, k) => {
    const rRight = (sp.momentRight + moments[k] - moments[k + 1]) / sp.L;
    reactions[k] += sp.totalF - rRight;
    reactions[k + 1] += rRight;
  });
  return { reactions, moments, singleOverturn: 0 };
}

export function solveContinuousSpanKernel(input={}){
 // Main's physical solver owns EI_Nmm2 and settlement/spring inputs. The
 // earlier shared contact contract uses EINmm2, including per-section values.
 const sections=input.sections??[];
 if(input.EI_Nmm2!=null||sections.some(s=>s.EI_Nmm2!=null))return solvePhysicalBeam(input);
 if(input.method==='CLAPEYRON_LIFTOFF_V1')return solveLegacyContinuousSpanKernel(input);
 return solveBeamContact(input);
}
export function solveLegacyContinuousSpanKernel(input = {}) {
  const stations = normalizeStations(input.supports || [], input.coincidentToleranceMm ?? 1);
  const loads = (input.loads || []).filter((l) => Number.isFinite(Number(l.forceN)));
  const totalForceN = loads.reduce((s, l) => s + l.forceN, 0);
  const tolN = Math.max(1e-9, Math.abs(totalForceN) * 1e-9);
  if (!stations.length) {
    return { status: 'NO_SUPPORT', reactionsBySiteId: {}, releasedSiteIds: [], twoWaySiteIds: [], iterations: 0, totalForceN };
  }

  const liftOff = input.liftOff !== false;
  let active = stations.map(() => true);
  let iterations = 0;
  let converged = !liftOff;
  let solved = solveActiveBeam(stations, loads);

  while (liftOff && iterations < 4 * stations.length + 4) {
    iterations += 1;
    const idxMap = stations.map((_, i) => i).filter((i) => active[i]);
    const activeStations = idxMap.map((i) => stations[i]);
    solved = solveActiveBeam(activeStations, loads);
    let worst = -1;
    solved.reactions.forEach((r, k) => {
      if (!activeStations[k].twoWay && r < -tolN && (worst < 0 || r < solved.reactions[worst])) worst = k;
    });
    if (worst >= 0 && idxMap.length > 1) { active[idxMap[worst]] = false; continue; }
    let recontact = null;
    for (let i = 0; i < stations.length; i += 1) {
      if (active[i]) continue;
      const trialMap = stations.map((_, k) => k).filter((k) => active[k] || k === i);
      const rVal = solveActiveBeam(trialMap.map((k) => stations[k]), loads).reactions[trialMap.indexOf(i)];
      if (rVal > tolN && (!recontact || rVal > recontact.rVal)) recontact = { i, rVal };
    }
    if (recontact) { active[recontact.i] = true; continue; }
    converged = true;
    break;
  }

  if (!converged) solved = solveActiveBeam(stations.filter((_, i) => active[i]), loads);
  const activeIds = stations.map((_, i) => i).filter((i) => active[i]);
  const reactionsBySiteId = {};
  const releasedSiteIds = [];
  const twoWaySiteIds = stations.filter((s) => s.twoWay).flatMap((s) => s.siteIds);
  stations.forEach((st, idx) => {
    const pos = activeIds.indexOf(idx);
    const val = pos >= 0 ? solved.reactions[pos] : 0;
    if (pos < 0) releasedSiteIds.push(...st.siteIds);
    st.siteIds.forEach((id) => { reactionsBySiteId[id] = val / st.siteIds.length; });
  });

  const status = activeIds.length === 1 && Math.abs(solved.singleOverturn) > tolN
    ? 'SINGLE_SUPPORT_MOMENT_UNRESOLVED' : !converged ? 'LIFTOFF_NOT_CONVERGED' : 'CALCULATED';
  return { status, reactionsBySiteId, releasedSiteIds, twoWaySiteIds, iterations, totalForceN, unresolvedMomentNmm: solved.singleOverturn };
}

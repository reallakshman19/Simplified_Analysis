import { readFinite } from '../../validation/preSolveChecks.js';
import { resolveCatalogFlange } from '../props/catalogBridge.js';
import { solveRackLoopOrderKernel } from './loopOrder.js';
import { calculateRackPipeSpacing, solveEnvelopeLayout } from './spacing.js';

const num = (v, fb = 0) => (Number.isFinite(Number(v)) ? Number(v) : fb);
const createFutureSlot = (tier, gapWidthMm) => ({ id: `FUTURE_${tier}`, isFutureSlot: true, gapWidth_mm: Math.round(gapWidthMm / 50) * 50, tier: Number(tier) });
const getSmartTier = (line, numTiers) => {
  const svc = String(line.service || '');
  const tier = svc.includes('Flare') ? 3 : /Utilit|Gas/i.test(svc) ? 2 : 1;
  return Math.max(1, Math.min(numTiers, Number(line.tier ?? tier) || tier));
};

export function solveRackLayoutKernel(lines = [], globalSettings = {}, structSettings = {}, assets = {}) {
  const runLengthFt = num(globalSettings.anchorDistanceFt, 200);
  const numTiers = Math.max(1, Math.min(8, parseInt(structSettings.numTiers || 3, 10)));
  const futureSpacePct = Math.max(0, num(structSettings.futureSpacePct, 20));
  const clearanceMm = readFinite(structSettings.rackSpacingMargin === undefined ? 75 : structSettings.rackSpacingMargin);
  if (clearanceMm === null || clearanceMm < 0) {
    throw new RangeError('Rack spacing margin must be a finite, non-negative distance in millimeters.');
  }
  const bowingMultiplier = num(structSettings.bowingMultiplier, 0.15);
  const tierDiff = num(structSettings.tierDiff_mm, 3000);
  const diagnostics = [];
  const warnings = [];
  const logs = ['[SOLVER] Initializing pipe rack layout solver.'];
  const spacingBreakdowns = [];

  const processed = (Array.isArray(lines) ? lines : []).map((line, inputIndex) => {
    const lineResult = solveRackLoopOrderKernel([line], { ...globalSettings, anchorDistanceFt: runLengthFt }, globalSettings.methodology ?? 'GUIDED_CANTILEVER', {}, assets);
    diagnostics.push(...(lineResult.diagnostics || []).filter(d => d.severity === 'WARNING'));
    warnings.push(...(lineResult.warnings || []));
    const resolved = lineResult.lines[0];
    const flange = resolveCatalogFlange({ ...line, allowFlangeRatioEstimate: Boolean(globalSettings.allowFlangeRatioEstimate) }, assets);
    const pipeMissing = !resolved || !(resolved.props?.OD > 0&&resolved.props?.wallIn>0&&2*resolved.props.wallIn<resolved.props.OD);
    if (pipeMissing) {
      diagnostics.push({ severity: 'ERROR', code: 'RACK_PIPE_MISSING', lineId: line.id, message: `Line ${line.id}: NPS ${line.sizeNps}" Sch ${line.schedule || '40'} missing in PIPE DB.` });
      return null;
    }
    if(!Number.isFinite(resolved.deltaIn)){const msg=`Line ${line.id}: thermal expansion unavailable; spacing is a static geometric estimate without bowing allowance.`;warnings.push({lineId:line.id,severity:'warn',code:'RACK_THERMAL_SPACING_UNAVAILABLE',message:msg});diagnostics.push({severity:'WARNING',lineId:line.id,code:'RACK_THERMAL_SPACING_UNAVAILABLE',message:msg});}
    if (flange.missing) {
      const msg = `Line ${line.id}: Flange ${line.sizeNps}" ${line.flange} missing in FLANGE DB.`;
      warnings.push({ lineId: line.id, severity: 'error', code: 'RACK_FLANGE_MISSING', message: msg });
      diagnostics.push({ severity: 'ERROR', code: 'RACK_FLANGE_MISSING', lineId: line.id, message: msg });
    } else if (flange.dataSource === 'ESTIMATE_B16_5_RATIO') {
      warnings.push({ lineId: line.id, severity: 'warn', code: 'RACK_FLANGE_ESTIMATE', message: `Line ${line.id}: Flange OD estimated (${Math.round(flange.flangeOdMm)}mm).` });
    }
    return {
      ...line, inputIndex, delta_in: resolved.deltaIn, I: resolved.props.I??null,
      loopOrder: line.loop_order != null ? num(line.loop_order) : (resolved.loopOrder ?? 0),
      tier: getSmartTier(line, numTiers), OD_in: resolved.props.OD,
      odMm: resolved.props.odMm ?? resolved.props.OD * 25.4,
      wallMm: resolved.props.wallMm ?? resolved.props.wallIn * 25.4,
      flgRad_in: flange.flgRadIn ?? 0, flangeOdMmResolved: flange.flangeOdMm,
      flangeMissing: flange.missing, flangeDataSource: flange.dataSource, pipeDataSource: resolved.props.pipeDataSource,
    };
  }).filter(Boolean);

  if (structSettings.spacingMethod === 'envelope') {
    return solveEnvelopeLayout(processed, { numTiers, futureSpacePct, clearanceMm, bowingMultiplier, structSettings, tierDiff, warnings, diagnostics, logs });
  }

  const tiers = Object.fromEntries(Array.from({ length: numTiers }, (_, i) => [i + 1, []]));
  processed.forEach((l) => tiers[l.tier].push(l));

  Object.keys(tiers).forEach((t) => {
    const tl = tiers[t];
    const userSorted = tl.filter((l) => l.userOrderIndex != null).sort((a, b) => a.userOrderIndex - b.userOrderIndex);
    const autoSorted = tl.filter((l) => l.userOrderIndex == null).sort((a, b) => b.loopOrder - a.loopOrder || a.inputIndex - b.inputIndex);
    const left = [];
    const right = [];
    autoSorted.forEach((l, idx) => (idx % 2 === 0 ? left.push(l) : right.unshift(l)));
    const combined = [...left, ...userSorted, ...right];
    combined.forEach((l, idx) => { l.userOrderIndex = idx; });
    if (combined.length > 0 && futureSpacePct > 0) {
      const occupied = num(structSettings.beamWidth_mm, 300) + num(structSettings.gussetGap_mm, 100) * 2
        + combined.reduce((s, l) => s + num(l.OD_in) * 25.4 + num(l.insulationThk) * 2 + num(l.flgRad_in) * 50.8 + clearanceMm, 0);
      combined.splice(Math.floor(combined.length / 2), 0, createFutureSlot(t, occupied * (futureSpacePct / 100)));
    }
    tiers[t] = combined;
  });

  const layout = [];
  Object.keys(tiers).forEach((tier) => {
    let currentX = 0;
    let lastPipe = null;
    let lastPipeX = 0;
    tiers[tier].forEach((line, idx) => {
      const y_mm = Number(structSettings.tierElevations_mm?.[tier]) || (4600 + (Number(tier) - 1) * tierDiff);
      if (line.isFutureSlot) {
        const gapW = num(line.gapWidth_mm);
        const prevEnv = lastPipe ? num(lastPipe.OD_in) * 12.7 + num(lastPipe.insulationThk) + clearanceMm * 0.5 : 0;
        const slotStart = currentX + prevEnv;
        currentX = slotStart + gapW;
        layout.push({ ...line, x_mm: slotStart + gapW / 2, y_mm });
        return;
      }
      if (line.spacing_override != null) {
        const x_mm = readFinite(line.spacing_override);
        if (x_mm === null) {
          diagnostics.push({ severity: 'ERROR', code: 'RACK_FIXED_POSITION_INVALID', message: `Tier ${tier} line ${line.id} requires finite fixed position.` });
          return;
        }
        layout.push({ ...line, x_mm, y_mm, manualPosition: true });
        return;
      }
      const insMm = num(line.insulationThk);
      const curEnv = num(line.OD_in) * 12.7 + insMm;
      if (idx === 0 || !lastPipe) currentX += insMm + num(line.flgRad_in) * 25.4;
      else {
        const bd = calculateRackPipeSpacing(lastPipe, line, clearanceMm, bowingMultiplier);
        currentX = tiers[tier][idx - 1].isFutureSlot
          ? Math.max(lastPipeX + bd.spacing, currentX + curEnv + clearanceMm * 0.5)
          : lastPipeX + bd.spacing;
        spacingBreakdowns.push({ tier: Number(tier), leftId: lastPipe.id, rightId: line.id, ...bd });
      }
      lastPipe = line;
      lastPipeX = currentX;
      layout.push({ ...line, x_mm: currentX, y_mm });
    });
  });

  Object.keys(tiers).forEach((t) => {
    const tl = layout.filter((item) => item.tier === Number(t) && !item.manualPosition);
    if (!tl.length) return;
    const xs = tl.map((i) => num(i.x_mm));
    const mid = (Math.min(...xs) + Math.max(...xs)) / 2;
    tl.forEach((i) => { i.x_mm -= mid; });
  });

  Object.keys(tiers).forEach((t) => {
    const pipes = layout.filter((l) => l.tier === Number(t) && !l.isFutureSlot);
    for (let i = 0; i < pipes.length - 1; i += 1) {
      for (let j = i + 1; j < pipes.length; j += 1) {
        if (!pipes[i].manualPosition && !pipes[j].manualPosition) continue;
        const actual = Math.abs(pipes[j].x_mm - pipes[i].x_mm);
        const req = calculateRackPipeSpacing(pipes[i], pipes[j], clearanceMm, bowingMultiplier).spacing;
        if (actual + 1e-9 < req) {
          diagnostics.push({ severity: 'ERROR', code: 'RACK_FIXED_SPACING_CONFLICT', message: `Tier ${t} ${pipes[i].id}/${pipes[j].id} ${actual.toFixed(1)}mm < ${req.toFixed(1)}mm.` });
        }
      }
    }
  });

  let maxOcc = 1000;
  Object.keys(tiers).forEach((t) => {
    const tl = layout.filter((i) => i.tier === Number(t));
    if (!tl.length) return;
    const minX = Math.min(...tl.map((i) => (i.isFutureSlot ? i.x_mm - i.gapWidth_mm / 2 : i.x_mm - num(i.OD_in) * 12.7 - num(i.insulationThk))));
    const maxX = Math.max(...tl.map((i) => (i.isFutureSlot ? i.x_mm + i.gapWidth_mm / 2 : i.x_mm + num(i.OD_in) * 12.7 + num(i.insulationThk))));
    maxOcc = Math.max(maxOcc, maxX - minX);
  });

  const width_mm = maxOcc + num(structSettings.gussetGap_mm, 100) * 2;
  let cantilever_mm = width_mm;
  layout.forEach((it) => {
    if (it.manualPosition) cantilever_mm = Math.max(cantilever_mm, (Math.abs(num(it.x_mm)) + num(it.OD_in) * 12.7 + num(it.insulationThk) + num(structSettings.gussetGap_mm, 100)) * 2);
  });
  const realCount = layout.filter((i) => !i.isFutureSlot).length;
  logs.push(`[MATH] Rack width ${width_mm.toFixed(0)}mm across ${numTiers} tier(s), ${realCount} line(s).`);
  const hasErr = diagnostics.some((d) => d.severity === 'ERROR');
  return {
    schemaVersion: 'piperack-layout-v1',
    status: hasErr ? 'NOT_QUALIFIED' : 'SCREENING_ONLY',
    layout, width_mm, cantilever_mm, clearanceMm, bowingMultiplier, tiers, spacingBreakdowns, warnings, diagnostics, logs,
    summary: { lineCount: realCount, tierCount: numTiers, futureSlotCount: layout.filter((i) => i.isFutureSlot).length, warningCount: warnings.length },
  };
}

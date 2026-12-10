const num = (v, fb = 0) => (Number.isFinite(Number(v)) ? Number(v) : fb);

export function calculateRackPipeSpacing(previous = {}, current = {}, clearanceMm = 75, bowingMultiplier = 0.15) {
  const physicalGap = ((num(previous.OD_in) + num(current.OD_in)) * 25.4) / 2
    + num(previous.insulationThk) + num(current.insulationThk);
  const prevFlg = num(previous.flgRad_in) * 25.4;
  const curFlg = num(current.flgRad_in) * 25.4;
  const flangeAllowance = previous.stagger && current.stagger ? Math.max(prevFlg, curFlg) : prevFlg + curFlg;
  const bowing = Math.max(Math.abs(num(previous.delta_in)), Math.abs(num(current.delta_in))) * 25.4 * bowingMultiplier;
  const guideWidth = (num(previous.guide_mm, 50) + num(current.guide_mm, 50)) / 2;
  const bracketAllowanceMm = 25;
  const standardGap = Math.max(clearanceMm, guideWidth) + bracketAllowanceMm;
  return {
    physicalGap, flangeAllowance, bowing, standardGap, guideWidth, bracketAllowanceMm,
    spacing: physicalGap + flangeAllowance + bowing + standardGap,
  };
}

export function applySmartTierFixToLines(lines = [], structuralSettings = {}) {
  let maxTierNeeded = 1;
  for (const line of lines) {
    const svc = String(line.service || '');
    if (svc.includes('Flare')) maxTierNeeded = Math.max(maxTierNeeded, 3);
    else if (/Gas|Utilit/i.test(svc)) maxTierNeeded = Math.max(maxTierNeeded, 2);
  }
  const currentTiers = Math.max(1, parseInt(structuralSettings.numTiers || 3, 10));
  const nextNumTiers = Math.max(currentTiers, maxTierNeeded);
  const tierDiff = num(structuralSettings.tierDiff_mm, 3000);
  const nextElevations = { ...(structuralSettings.tierElevations_mm || {}) };
  for (let t = 1; t <= nextNumTiers; t += 1) {
    if (!Number.isFinite(Number(nextElevations[t]))) {
      const prev = Number(nextElevations[t - 1]);
      nextElevations[t] = Number.isFinite(prev) ? prev + tierDiff : 4600 + (t - 1) * tierDiff;
    }
  }
  const logs = [];
  const updatedLines = lines.map((line) => {
    const svc = String(line.service || '');
    const smartTier = svc.includes('Flare') ? 3 : /Gas|Utilit/i.test(svc) ? 2 : 1;
    const tempC = (num(line.tOperate, 70) - 32) * (5 / 9);
    const ws = num(line.sizeNps) / 10;
    const wt = Math.max(0, tempC / 240);
    const wTotal = ws * wt;
    const tier = Math.min(smartTier, nextNumTiers);
    logs.push(`[SMART_TIER] ${line.id} (${svc}) -> Tier ${tier} | W_s(${ws.toFixed(2)}) * W_t(${wt.toFixed(2)}) = ${wTotal.toFixed(2)}`);
    return { ...line, tier, loop_order: wTotal, spacing_override: null, userOrderIndex: null };
  });
  return { lines: updatedLines, numTiers: nextNumTiers, tierElevations_mm: nextElevations, logs };
}

export function solveEnvelopeLayout(processed, ctx) {
  const { numTiers, futureSpacePct, clearanceMm, bowingMultiplier, structSettings, tierDiff, warnings, diagnostics, logs } = ctx;
  const groups = Array.from({ length: numTiers }, (_, i) => ({ tier: i + 1, lines: [] }));
  const out = [];
  const pairs = [];
  const reserve = futureSpacePct / 100;
  const rad = (l) => Math.max(l.OD_in * 12.7 + num(l.insulationThk), l.flgRad_in * 25.4);
  const req = (a, b) => rad(a) + rad(b) + Math.max(clearanceMm, (num(a.guide_mm, 50) + num(b.guide_mm, 50)) / 2) + Math.max(Math.abs(a.delta_in), Math.abs(b.delta_in)) * 25.4 * bowingMultiplier;
  let width = 1000;
  for (const l of processed) groups[l.tier - 1].lines.push(l);
  for (const group of groups) {
    const ls = group.lines.sort((a, b) => (a.userOrderIndex ?? Infinity) - (b.userOrderIndex ?? Infinity) || b.loopOrder - a.loopOrder || a.inputIndex - b.inputIndex);
    if (!ls.length) continue;
    let pos = [rad(ls[0])];
    for (let i = 1; i < ls.length; i += 1) pos.push(pos[i - 1] + req(ls[i - 1], ls[i]));
    const span = pos[pos.length - 1] + rad(ls[ls.length - 1]);
    const future = span * reserve;
    pos = pos.map((v, i) => v + (i >= Math.ceil(ls.length / 2) ? future : 0) - (span + (ls.length > 1 ? future : 0)) / 2);
    const y_mm = Number(structSettings.tierElevations_mm?.[group.tier]) || (4600 + (group.tier - 1) * tierDiff);
    const row = ls.map((l, i) => ({ ...l, x_mm: l.spacing_override == null ? pos[i] : Number(l.spacing_override), y_mm, envelopeRadiusMm: rad(l), manualPosition: l.spacing_override != null }));
    out.push(...row);
    for (let i = 0; i < row.length; i += 1) {
      for (let j = i + 1; j < row.length; j += 1) {
        const distance = Math.abs(row[j].x_mm - row[i].x_mm);
        const need = req(row[i], row[j]);
        pairs.push({ tier: group.tier, leftId: row[i].id, rightId: row[j].id, distanceMm: distance, spacing: need, physicalGap: rad(row[i]) + rad(row[j]), flangeAllowance: 0, bowing: 0, standardGap: need - rad(row[i]) - rad(row[j]) });
        if (distance + 1e-8 < need) diagnostics.push({ severity: 'ERROR', code: 'RACK_ENVELOPE_CONFLICT', message: `${row[i].id} / ${row[j].id} spacing ${distance.toFixed(0)}mm below envelope ${need.toFixed(0)}mm.` });
      }
    }
    width = Math.max(width, 2 * Math.max(...row.map((l) => Math.abs(l.x_mm) + rad(l))) + 2 * num(structSettings.gussetGap_mm, 100));
  }
  logs.push(`[MATH] Physical envelope mode laid out ${out.length} line(s), width ${width.toFixed(0)}mm.`);
  diagnostics.forEach(({ message }) => logs.push(`[FAIL] ${message}`));
  return {
    schemaVersion: 'piperack-envelope-v1',
    status: diagnostics.some((d) => d.severity === 'ERROR') ? 'NOT_QUALIFIED' : 'CALCULATED',
    layout: out,
    tiers: Object.fromEntries(groups.map((g) => [g.tier, out.filter((l) => l.tier === g.tier)])),
    width_mm: width, cantilever_mm: width, clearanceMm, bowingMultiplier, spacingBreakdowns: pairs, warnings, diagnostics, logs,
    summary: { lineCount: out.length, tierCount: numTiers, futureSlotCount: 0, warningCount: warnings.length },
  };
}

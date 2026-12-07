import { solveRackLoopOrder } from './solveRackLoopOrder.js';
import { estimateFlangeRadiusIn, getRackMaterialProps, getRackPipeProps, numeric } from './dbUtils.js';
import { DEFAULT_ENGINEERING_SETTINGS } from '../../../data/engineeringDefaults/defaults.js';
import { readFiniteNumber } from '../readFiniteNumber.js';

const createFutureSlot = (tier, gapWidthMm) => ({
  id: `FUTURE_${tier}`,
  isFutureSlot: true,
  gapWidth_mm: Math.round(gapWidthMm / 50) * 50,
  tier: Number(tier),
});

const getSmartTier = (line, numTiers) => {
  const service = String(line.service || '');
  let tier = 1;
  if (service.includes('Flare')) tier = 3;
  else if (service.includes('Utility') || service.includes('Gas')) tier = 2;
  return Math.max(1, Math.min(numTiers, Number(line.tier ?? tier) || tier));
};

/** Compute centerline spacing in millimeters for two processed rack lines. */
export function calculateRackPipeSpacing(previous, current, clearanceMm, bowingMultiplier) {
  const physicalGap = (numeric(previous.OD_in, 0) + numeric(current.OD_in, 0)) * 25.4 / 2 +
    numeric(previous.insulationThk, 0) + numeric(current.insulationThk, 0);
  const previousFlange = numeric(previous.flgRad_in, 0) * 25.4;
  const currentFlange = numeric(current.flgRad_in, 0) * 25.4;
  const flangeAllowance = previous.stagger && current.stagger
    ? Math.max(previousFlange, currentFlange) : previousFlange + currentFlange;
  const bowing = Math.max(Math.abs(numeric(previous.delta_in, 0)), Math.abs(numeric(current.delta_in, 0))) * 25.4 * bowingMultiplier;
  const guideWidth = (numeric(previous.guide_mm, 50) + numeric(current.guide_mm, 50)) / 2;
  const bracketAllowanceMm = 25;
  const standardGap = Math.max(clearanceMm, guideWidth) + bracketAllowanceMm;
  return { physicalGap, flangeAllowance, bowing, standardGap, spacing: physicalGap + flangeAllowance + bowing + standardGap };
}

/** Lay out rack lines using structural settings and the project clearance in millimeters. */
export function solveRackLayout(lines = [], globalSettings = {}, structSettings = {}) {
  const runLengthFt = numeric(globalSettings.anchorDistanceFt, 200);
  const numTiers = Math.max(1, Math.min(8, parseInt(structSettings.numTiers || 3, 10)));
  const futureSpacePct = Math.max(0, numeric(structSettings.futureSpacePct, 20));
  const clearanceMm = readFiniteNumber(structSettings.rackSpacingMargin === undefined
    ? DEFAULT_ENGINEERING_SETTINGS.rackSpacingMargin : structSettings.rackSpacingMargin);
  if (clearanceMm == null || clearanceMm < 0) throw new RangeError('Rack spacing margin must be a finite, non-negative distance in millimeters.');
  const bowingMultiplier = numeric(structSettings.bowingMultiplier, 0.15);
  const warnings = [];
  const diagnostics = [];
  const logs = ['[SOLVER] Initializing canonical pipe rack layout solver.'];

  const processed = (Array.isArray(lines) ? lines : []).map((line, inputIndex) => {
    const resolved=solveRackLoopOrder([line],{...globalSettings,anchorDistanceFt:runLengthFt,strictData:globalSettings.strictData??false},'GUIDED_CANTILEVER').lines[0];
    const material = getRackMaterialProps(line.material, line.tOperate);
    const pipe = getRackPipeProps(line.sizeNps, line.schedule);
    const deltaIn = line.rackDesignDeltaIn ?? resolved?.deltaIn ?? 0;
    const loopOrder = line.loop_order !== undefined && line.loop_order !== null ? numeric(line.loop_order, 0) : (resolved?.loopOrder??0);

    material.warnings.forEach((message) => warnings.push({ lineId: line.id, severity: 'warn', code: 'RACK_MATERIAL_FALLBACK', message }));
    pipe.warnings.forEach((message) => warnings.push({ lineId: line.id, severity: 'warn', code: 'RACK_PIPE_FALLBACK', message }));

    return {
      ...line,
      inputIndex,
      delta_in: deltaIn,
      I: numeric(pipe.I, 1),
      loopOrder,
      tier: getSmartTier(line, numTiers),
      OD_in: resolved?.props.OD??numeric(pipe.OD, numeric(line.sizeNps, 1)),
      flgRad_in: line.hasFlange !== false ? (line.flangeOdMm!=null?line.flangeOdMm/50.8:estimateFlangeRadiusIn(line.sizeNps, line.flange)) : 0,
      pipeFallback: Boolean(pipe.fallback),
    };
  });

  // Physical envelope method: no double counting of the pipe radius and flange radius.
  // Keep the legacy spacing method available for old projects.
  if(structSettings.spacingMethod==='envelope'){
    const groups=Array.from({length:numTiers},(_,i)=>({tier:i+1,lines:[]}));
    const out=[],pairs=[],reserve=Math.max(0,numeric(structSettings.futureSpacePct,0))/100;
    const rad=l=>l.rackDesignEnvelopeRadiusMm??Math.max(l.OD_in*12.7+numeric(l.insulationThk,0),l.flgRad_in*25.4);
    const required=(a,b)=>rad(a)+rad(b)+Math.max(clearanceMm,(numeric(a.guide_mm,50)+numeric(b.guide_mm,50))/2)+numeric(structSettings.bracketAllowanceMm,0)+Math.max(Math.abs(a.delta_in),Math.abs(b.delta_in))*25.4*bowingMultiplier;
    let width=0;
    for(const l of processed)groups[l.tier-1].lines.push(l);
    for(const group of groups){
      const ls=group.lines.sort((a,b)=>(a.userOrderIndex??Infinity)-(b.userOrderIndex??Infinity)||b.loopOrder-a.loopOrder||a.inputIndex-b.inputIndex);
      if(!ls.length)continue;
      let positions=[rad(ls[0])];
      for(let i=1;i<ls.length;i++)positions.push(positions[i-1]+required(ls[i-1],ls[i]));
      const span=positions.at(-1)+rad(ls.at(-1));
      const future=span*reserve;
      positions=positions.map((v,i)=>v+(i>=Math.ceil(ls.length/2)?future:0)-(span+(ls.length>1?future:0))/2);
      const row=ls.map((l,i)=>({...l,x_mm:l.spacing_override==null?positions[i]:Number(l.spacing_override),y_mm:structSettings.tierElevations_mm?.[group.tier]??4600+(group.tier-1)*3000,envelopeRadiusMm:rad(l)}));
      out.push(...row);
      for(let i=0;i<row.length;i++)for(let j=i+1;j<row.length;j++){
        const a=row[i],b=row[j],distance=Math.abs(b.x_mm-a.x_mm),need=required(a,b);
        const pair={tier:group.tier,a:a.id,b:b.id,distanceMm:distance,requiredMm:need,clearanceMm:distance-rad(a)-rad(b)};pairs.push(pair);
        if(distance+1e-8<need)diagnostics.push({severity:'WARNING',code:'RACK_ENVELOPE_CONFLICT',message:a.id+' / '+b.id+' spacing below requested envelope',data:pair});
      }
      if(row.length)width=Math.max(width,2*Math.max(...row.map(l=>Math.abs(l.x_mm)+rad(l)))+2*numeric(structSettings.gussetGap_mm,100));
    }
    return {schemaVersion:'piperack-envelope-v1',status:'CALCULATED',layout:out,tiers:Object.fromEntries(groups.map(g=>[g.tier,out.filter(l=>l.tier===g.tier)])),width_mm:width,cantilever_mm:width,clearanceMm,bowingMultiplier,pairs,warnings,diagnostics,logs,summary:{lineCount:out.length,tierCount:numTiers,futureSlotCount:0}};
  }

  const tiers = {};
  for (let t = 1; t <= numTiers; t += 1) tiers[t] = [];
  processed.forEach((line) => tiers[line.tier].push(line));

  Object.keys(tiers).forEach((tier) => {
    const tierLines = tiers[tier];
    const userSorted = tierLines.filter((line) => line.userOrderIndex !== null && line.userOrderIndex !== undefined).sort((a, b) => a.userOrderIndex - b.userOrderIndex);
    const autoSorted = tierLines.filter((line) => line.userOrderIndex === null || line.userOrderIndex === undefined).sort((a, b) => b.loopOrder - a.loopOrder || a.inputIndex - b.inputIndex);
    const left = [];
    const right = [];
    autoSorted.forEach((line, idx) => (idx % 2 === 0 ? left.push(line) : right.unshift(line)));
    const combined = [...left, ...userSorted, ...right];
    combined.forEach((line, idx) => { line.userOrderIndex = idx; });

    if (combined.length > 0 && futureSpacePct > 0) {
      let occupied = numeric(structSettings.beamWidth_mm, 300) + numeric(structSettings.gussetGap_mm, 100) * 2;
      combined.forEach((line) => {
        occupied += (numeric(line.OD_in, 0) * 25.4) + numeric(line.insulationThk, 0) * 2 + numeric(line.flgRad_in, 0) * 25.4 * 2 + clearanceMm;
      });
      combined.splice(Math.floor(combined.length / 2), 0, createFutureSlot(tier, occupied * (futureSpacePct / 100)));
    }
    tiers[tier] = combined;
  });

  const layout = [];
  Object.keys(tiers).forEach((tier) => {
    const tierGroup = tiers[tier];
    let currentX = 0;
    tierGroup.forEach((line, idx) => {
      const y_mm = (structSettings.tierElevations_mm && structSettings.tierElevations_mm[tier]) || (4600 + (Number(tier) - 1) * 3000);
      if (line.isFutureSlot) {
        currentX += numeric(line.gapWidth_mm, 0);
        layout.push({ ...line, x_mm: currentX - numeric(line.gapWidth_mm, 0) / 2, y_mm });
        return;
      }

      if (line.spacing_override !== null && line.spacing_override !== undefined) {
        const x_mm = readFiniteNumber(line.spacing_override);
        if (x_mm === null) {
          diagnostics.push({ severity: 'ERROR', code: 'RACK_FIXED_POSITION_INVALID', message: `Tier ${tier} line ${line.id} requires a finite fixed position in millimeters.`, data: { lineId: line.id, tier: Number(tier) } });
          return;
        }
        layout.push({ ...line, x_mm, y_mm, manualPosition: true });
        return;
      }

      const insMm = numeric(line.insulationThk, 0);
      const flgRadMm = numeric(line.flgRad_in, 0) * 25.4;
      if (idx === 0) {
        currentX += insMm + flgRadMm;
        line.spacing_log = 'Edge start.';
      } else {
        let prevIdx = idx - 1;
        while (prevIdx >= 0 && tierGroup[prevIdx].isFutureSlot) prevIdx -= 1;
        const prev = prevIdx >= 0 ? tierGroup[prevIdx] : null;
        if (prev) {
          const { physicalGap, flangeAllowance, bowing, standardGap, spacing } = calculateRackPipeSpacing(prev, line, clearanceMm, bowingMultiplier);
          currentX += tierGroup[idx - 1].isFutureSlot ? spacing / 2 : spacing;
          line.spacing_log = `S_pipe = PhysGap(${physicalGap.toFixed(0)}) + FlgAllow(${flangeAllowance.toFixed(0)}) + Bowing(${bowing.toFixed(0)}) + StdGap(${standardGap.toFixed(0)}) = ${spacing.toFixed(0)}mm`;
        } else {
          currentX += insMm + flgRadMm;
          line.spacing_log = 'Edge restart after future slot.';
        }
      }
      layout.push({ ...line, x_mm: currentX, y_mm });
    });
  });

  Object.keys(tiers).forEach((tier) => {
    const tierLayout = layout.filter((item) => item.tier === Number(tier) && !item.manualPosition);
    if (!tierLayout.length) return;
    const xs = tierLayout.map((item) => numeric(item.x_mm, 0));
    const center = (Math.min(...xs) + Math.max(...xs)) / 2;
    tierLayout.forEach((item) => { item.x_mm -= center; });
  });

  // Fixed overrides are absolute coordinates. Check the final positions after auto centering.
  Object.keys(tiers).forEach((tier) => {
    const pipes = layout.filter((line) => line.tier === Number(tier) && !line.isFutureSlot);
    if (!pipes.some(({ manualPosition }) => manualPosition)) return;
    for (let i = 0; i < pipes.length - 1; i += 1) {
      const left = pipes[i];
      for (let j = i + 1; j < pipes.length; j += 1) {
        const right = pipes[j];
        if (!left.manualPosition && !right.manualPosition) continue;
        const actualSpacingMm = Math.abs(right.x_mm - left.x_mm);
        const { spacing: requiredSpacingMm } = calculateRackPipeSpacing(left, right, clearanceMm, bowingMultiplier);
        if (actualSpacingMm + 1e-9 < requiredSpacingMm) {
          diagnostics.push({ severity: 'ERROR', code: 'RACK_FIXED_SPACING_CONFLICT',
            message: `Tier ${tier} lines ${left.id} and ${right.id} are ${actualSpacingMm.toFixed(1)} mm apart. Required spacing is ${requiredSpacingMm.toFixed(1)} mm.`,
            data: { tier: Number(tier), firstLineId: left.id, secondLineId: right.id, actualSpacingMm, requiredSpacingMm } });
        }
      }
    }
  });

  let maxOccupiedWidth = 1000;
  Object.keys(tiers).forEach((tier) => {
    const tierLayout = layout.filter((item) => item.tier === Number(tier));
    if (!tierLayout.length) return;
    const minX = Math.min(...tierLayout.map((item) => item.isFutureSlot ? item.x_mm - item.gapWidth_mm / 2 : item.x_mm - (numeric(item.OD_in, 0) * 25.4 / 2) - numeric(item.insulationThk, 0)));
    const maxX = Math.max(...tierLayout.map((item) => item.isFutureSlot ? item.x_mm + item.gapWidth_mm / 2 : item.x_mm + (numeric(item.OD_in, 0) * 25.4 / 2) + numeric(item.insulationThk, 0)));
    if (Number.isFinite(maxX - minX)) maxOccupiedWidth = Math.max(maxOccupiedWidth, maxX - minX);
  });

  const width_mm = maxOccupiedWidth + numeric(structSettings.gussetGap_mm, 100) * 2;
  let cantilever_mm = width_mm;
  layout.forEach((item) => {
    if (item.manualPosition) {
      const requiredHalf = Math.abs(numeric(item.x_mm, 0)) + numeric(item.OD_in, 0) * 25.4 / 2 + numeric(item.insulationThk, 0) + numeric(structSettings.gussetGap_mm, 100);
      cantilever_mm = Math.max(cantilever_mm, requiredHalf * 2);
    }
  });

  const realLineCount = layout.filter((item) => !item.isFutureSlot).length;
  logs.push(`[MATH] Rack width calculation completed. Berthed ${realLineCount} lines over ${numTiers} tier(s).`);
  layout.forEach((item) => {
    if (item.isFutureSlot) logs.push(`[SPACE] Future slot ${item.id}: ${item.gapWidth_mm}mm reserved on tier ${item.tier}.`);
    else {
      logs.push(`[SYS] ${item.id} Thermal Expansion: ΔL=${numeric(item.delta_in, 0).toFixed(2)} in; loopOrder=${numeric(item.loopOrder, 0).toFixed(2)}.`);
      if (item.spacing_log) logs.push(`[MATH] ${item.id} Spacing Check: ${item.spacing_log}`);
    }
  });
  diagnostics.forEach(({ message }) => logs.push(`[FAIL] ${message}`));

  return {
    schemaVersion: 'piperack-layout-v1',
    status: diagnostics.length ? 'NOT_QUALIFIED' : 'SCREENING_ONLY',
    layout,
    width_mm,
    cantilever_mm,
    clearanceMm,
    bowingMultiplier,
    tiers,
    warnings,
    diagnostics,
    logs,
    summary: {
      lineCount: realLineCount,
      tierCount: numTiers,
      futureSlotCount: layout.filter((item) => item.isFutureSlot).length,
      warningCount: warnings.length,
    },
  };
}

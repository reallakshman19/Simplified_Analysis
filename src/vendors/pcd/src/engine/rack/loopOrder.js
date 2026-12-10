import { sizeLoopGeometry } from './loopGeometry.js';
import { worstStatus } from '../../validation/qualificationRouter.js';
import { readFinite } from '../../validation/preSolveChecks.js';
import { resolveRackLineSection } from '../props/catalogBridge.js';
import { resolveMaterialProperties } from '../props/materialProps.js';
import { circularSection } from '../props/sectionProps.js';

const num = (v, fb = 0) => (Number.isFinite(Number(v)) ? Number(v) : fb);

export function evaluateMistBasic(line = {}) {
  if (!line.hasVessel && !line.requiresMistCheck) return null;
  const loads = line.vendorLoads || line.nozzleLoads;
  const allow = line.nozzleAllowables || line.vendorAllowables;
  const rad = readFinite(loads?.radialForceN);
  const mom = readFinite(loads?.momentNmm);
  const radAllow = readFinite(allow?.radialForceN);
  const momAllow = readFinite(allow?.momentNmm);
  if (rad === null || mom === null || !(radAllow > 0) || !(momAllow > 0)) {
    return {
      methodId: 'MIST_NOZZLE_SCREENING', status: 'NOT_QUALIFIED', isQualified: false,
      diagnostics: [{ severity: 'ERROR', code: 'MIST_VENDOR_LOADS_MISSING', message: `Line ${line.id} requires radial/moment loads & allowables.` }],
    };
  }
  const interactionRatio = Math.hypot(rad / radAllow, mom / momAllow);
  return { methodId: 'MIST_NOZZLE_SCREENING', status: interactionRatio <= 1 ? 'PASSED' : 'FAILED', isQualified: interactionRatio <= 1, interactionRatio, diagnostics: [] };
}

export function solveRackLoopOrderKernel(lines = [], globalSettings = {}, methodology = 'GUIDED_CANTILEVER', globalInputs = {}, assets = {}) {
  const anchorDistanceFt = readFinite(globalSettings.anchorDistanceFt ?? 200);
  const factor = readFinite(globalSettings.expansionLengthFactor ?? 0.5);
  const expLenFt = readFinite(globalSettings.expansionLengthFt ?? (anchorDistanceFt && factor ? anchorDistanceFt * factor : null));
  const allowablePsi = readFinite(globalSettings.allowableStressPsi ?? 20000);
  const friction = readFinite(globalInputs.frictionFactor ?? globalSettings.frictionFactor ?? 0.3);
  const mult = methodology === '2D_BUNDLE' && friction > 0 ? 1 + friction : 1;
  const diagnostics = [];

  if (!(anchorDistanceFt > 0)) diagnostics.push({ severity: 'ERROR', code: 'RACK_ANCHOR_DISTANCE_INVALID', message: 'Anchor distance must be > 0.' });
  if (factor === null || factor <= 0 || factor > 1) diagnostics.push({ severity: 'ERROR', code: 'RACK_EXPANSION_LENGTH_FACTOR_INVALID', message: 'Factor must be in (0, 1].' });
  if (!(expLenFt > 0)) diagnostics.push({ severity: 'ERROR', code: 'RACK_EXPANSION_LENGTH_INVALID', message: 'Expansion length must be > 0.' });
  if (!(allowablePsi > 0)) diagnostics.push({ severity: 'ERROR', code: 'RACK_ALLOWABLE_STRESS_INVALID', message: 'Allowable stress must be > 0.' });
  if (friction === null || friction < 0) diagnostics.push({ severity: 'ERROR', code: 'RACK_FRICTION_FACTOR_INVALID', message: 'Friction must be >= 0.' });
  if (!Array.isArray(lines) || !lines.length) diagnostics.push({ severity: 'ERROR', code: 'NO_RACK_LINES', message: 'No pipe rack lines supplied.' });

  if (diagnostics.length) {
    return { methodId: 'PIPERACK_LOOP_ORDER', status: diagnostics.some((d) => d.code === 'NO_RACK_LINES') ? 'MISSING_DATA' : 'NOT_QUALIFIED', isQualified: false, sortedLineIds: [], lineResults: [], lines: [], warnings: [], diagnostics, summary: {} };
  }

  const lineStatuses = [];
  const processed = lines.map((raw, inputIndex) => {
    const line = {
      ...raw,
      material: raw.material ?? globalSettings.material ?? 'Carbon Steel',
      tInstall: raw.tInstall ?? globalSettings.tInstall ?? 70,
      tOperate: raw.tOperate ?? globalSettings.tOperate,
      corrosionMm: raw.corrosionMm ?? globalSettings.corrosionMm ?? 0,
      millTolerance: raw.millTolerance ?? globalSettings.millTolerance ?? 0,
    };
    const mat = resolveMaterialProperties(line.material, line.tOperate, line.tInstall, {
      allowFamilyScreening:line.allowFamilyScreening??globalSettings.allowFamilyScreening,
      rangePolicy: line.materialRangePolicy ?? globalSettings.materialRangePolicy,
      materialCurves: line.materialCurves ?? globalSettings.materialCurves?.[line.material],
      modulusPsi: line.modulusPsi ?? line.materialProps?.modulusPsi,
      expansionInPer100ft: line.expansionInPer100ft ?? line.materialProps?.expansionInPer100ft,
    });
    for (const message of mat?.warnings ?? []) diagnostics.push({ severity: 'WARNING', code: 'MATERIAL_PROPERTY_BASIS', lineId: line.id, message });
    const dbPipe=resolveRackLineSection(line,assets);
    const odIn=dbPipe.OD,tIn=dbPipe.wallIn;
    const sec = odIn > 0 && tIn > 0 ? circularSection({ od: odIn, wall: tIn, corrosion: num(line.corrosionMm) / 25.4, millTolerance: num(line.millTolerance) }) : null;
    const I = readFinite(line.I ?? line.pipeProps?.I) ?? sec?.inertia;
    const lenFt = readFinite(line.expansionLengthFt ?? (line.expansionLengthFactor == null ? expLenFt : anchorDistanceFt * line.expansionLengthFactor));
    const allow = readFinite(line.allowableStressPsi ?? allowablePsi);

    const valid = Boolean(mat.E_MPa>0&&Number.isFinite(mat.expansionInPer100ft)&&sec&&odIn>0&&I>0&&lenFt>0&&allow>0);
    const status = valid ? 'PASSED' : sec?'PARTIAL':'MISSING_DATA';
    if (!valid) diagnostics.push({ lineId: line.id, severity: 'ERROR', code: 'RACK_PIPE_MISSING', message: `Line ${line.id} missing DB/material/section sizing properties.` });
    lineStatuses.push(status);

    const eFt = Number.isFinite(mat.expansionInPer100ft)?mat.expansionInPer100ft/100:null;
    const deltaIn = eFt!==null&&lenFt>0?lenFt*eFt:null;
    const loopOrder = I>0&&deltaIn!==null?I*Math.abs(deltaIn):null;
    const L_req_ft = valid ? Math.sqrt(Math.max((3 * mat.E_psi * odIn * Math.abs(deltaIn)) / (144 * allow), 0)) * mult : null;

    return {
      ...line, inputIndex, status, isQualified: valid,
      props: {
        e: eFt, expansionInPer100ft: mat?.expansionInPer100ft ?? null, E: mat?.E_psi ?? null,
        OD: odIn ?? 0, I: I ?? 0, wallIn: tIn, effectiveWallIn: sec?.effectiveWall ?? null,
        odMm: odIn ? odIn * 25.4 : null, wallMm: tIn ? tIn * 25.4 : null,
        material: line.material, materialBasis: mat?.basis ?? null, referenceE: mat?.referenceE_psi ?? null, pipeSourceId: dbPipe.sourceId ?? null, pipeDataSource: dbPipe.missing?'missing':dbPipe.sectionBasis==='CATALOG_SECTION'?'pipedata-db':'explicit',
      },
      delta: deltaIn, deltaIn, loopOrder, L_req_ft,
      lineResult: { lineId: line.id, NPS: line.sizeNps, schedule: line.schedule || '40', material: mat?.materialKey, delta: deltaIn, loopOrder, L_req_ft, status },
    };
  });

  const mode = globalSettings.orderBy ?? 'flexuralDemand';
  const score = (i) => (mode === 'requiredLength' ? i.L_req_ft : mode === 'diameter' ? i.props.OD : mode === 'temperature' ? i.tOperate : mode === 'manual' ? (i.userOrderIndex ?? i.inputIndex) : i.loopOrder);
  processed.sort((a, b) => (mode === 'manual' ? 1 : -1) * ((score(a) ?? -Infinity) - (score(b) ?? -Infinity)) || a.inputIndex - b.inputIndex);

  const status = worstStatus(lineStatuses);
  return {
    methodId: 'PIPERACK_LOOP_ORDER', status, isQualified: status === 'PASSED',
    sortedLineIds: processed.map((l) => l.id), lineResults: processed.map((l) => l.lineResult),
    lines: processed, warnings: diagnostics.filter(d => d.severity === 'WARNING'), diagnostics,
    summary: { lineCount: processed.length, anchorDistanceFt, expansionLengthFt: expLenFt, expansionLengthFactor: factor, allowableStressPsi: allowablePsi, methodology, loopLengthMultiplier: mult, maxL_req_ft: Math.max(0, ...processed.map((i) => num(i.L_req_ft))) },
  };
}

export function solvePipeRackKernel(lines = [], globalSettings = {}, methodology = 'GUIDED_CANTILEVER', globalInputs = {}, assets = {}) {
  const defaultSpacingFt = readFinite(globalSettings.defaultSpacingFt ?? 2.5);
  const anchorDistanceFt = readFinite(globalSettings.anchorDistanceFt ?? 200);
  const diagnostics = [];
  if (!(defaultSpacingFt > 0)) diagnostics.push({ severity: 'ERROR', code: 'RACK_SPACING_INVALID', message: 'Spacing step must be > 0.' });
  if (!(anchorDistanceFt > 0)) diagnostics.push({ severity: 'ERROR', code: 'RACK_ANCHOR_DISTANCE_INVALID', message: 'Anchor distance must be > 0.' });
  if (!diagnostics.length && Array.isArray(lines) && lines.length > 0 && defaultSpacingFt * (2 * lines.length - 1) >= anchorDistanceFt) {
    diagnostics.push({ severity: 'ERROR', code: 'RACK_LOOP_TOO_WIDE', message: 'Outermost loop wider than anchor distance.' });
  }
  const blocked = diagnostics.length > 0;
  const orderRes = blocked ? { status: 'NOT_QUALIFIED', lines: [], sortedLineIds: [], diagnostics: [], summary: {} }
    : solveRackLoopOrderKernel(lines, globalSettings, methodology, globalInputs, assets);
  diagnostics.push(...(orderRes.diagnostics || []));

  const rackResults = orderRes.lines.map((line, index) => {
    const defaultW = defaultSpacingFt + 2 * (orderRes.lines.length - 1 - index) * defaultSpacingFt;
    const L_req_ft = line.L_req_ft;
    const defaultH = Number.isFinite(L_req_ft)?Math.max((L_req_ft-defaultW)/2,0):null;
    const ov = line.loopOverrides || {};
    const hasW = ov.W_ft !== undefined && ov.W_ft !== null;
    const hasH = ov.H_ft !== undefined && ov.H_ft !== null;
    const rawW = hasW ? Number(ov.W_ft) : defaultW;
    const rawH = hasH ? Number(ov.H_ft) : (hasW&&Number.isFinite(L_req_ft)?Math.max((L_req_ft-rawW)/2,0):defaultH);
    const invalidOv = (hasW && (!Number.isFinite(rawW) || rawW <= 0)) || (hasH && (!Number.isFinite(rawH) || rawH < 0));
    let W_ft = invalidOv ? defaultW : rawW;
    let H_ft = invalidOv ? defaultH : rawH;
    const useFrame = methodology === 'FRAME_GEOMETRY';
    const physical = useFrame && line.status === 'PASSED' ? sizeLoopGeometry({anchorFt:anchorDistanceFt,widthFt:W_ft,odIn:line.props.OD,wallIn:line.props.wallIn,modulusPsi:line.props.E,expansionInPer100ft:line.props.expansionInPer100ft,allowablePsi:readFinite(line.allowableStressPsi??globalSettings.allowableStressPsi??20000),corrosionIn:num(line.corrosionMm)/25.4,millTolerance:num(line.millTolerance)},{heightFt:hasH&&!invalidOv?rawH:undefined,maxHeightFt:globalSettings.maxLoopHeightFt??anchorDistanceFt}) : null;
    if(physical?.heightFt!=null)H_ft=physical.heightFt;
    if(physical)diagnostics.push({severity:'WARNING',code:'RACK_FRAME_SCREENING',lineId:line.id,message:`Line ${line.id}: nominal frame stress ${physical.stressPsi==null?'unavailable':physical.stressPsi.toFixed(1)+' psi'}, ${physical.sizingMode??physical.status}; elbow/contact details not modeled.`});
    if(!useFrame&&H_ft===0&&Math.abs(line.deltaIn??0)>0)diagnostics.push({severity:'WARNING',code:'RACK_ZERO_DEPTH_SCREENING',lineId:line.id,message:`Line ${line.id}: zero-depth straight run is not a flexible U-loop; check Frame Geometry method.`});
    const effectiveLengthFt = H_ft===null?null:2*H_ft+W_ft;
    const isUnderRequired = !invalidOv && (useFrame ? physical?.ratio>1 : Number.isFinite(effectiveLengthFt)&&Number.isFinite(L_req_ft)&&effectiveLengthFt+1e-4<L_req_ft);
    if (invalidOv) diagnostics.push({ severity: 'ERROR', code: 'RACK_LOOP_OVERRIDE_INVALID', lineId: line.id, message: `Line ${line.id}: loop width must be positive and height nonnegative, both finite.` });
    else if (isUnderRequired && !useFrame) diagnostics.push({ severity: 'WARNING', code: 'RACK_LOOP_UNDER_REQUIRED', lineId: line.id, message: `Line ${line.id}: 2*H+W (${effectiveLengthFt.toFixed(2)} ft) < L_req (${L_req_ft.toFixed(2)} ft).` });

    const nps = num(line.sizeNps);
    const mistResult = evaluateMistBasic(line);
    if (mistResult?.diagnostics?.length) diagnostics.push(...mistResult.diagnostics);
    const status = worstStatus([line.status, mistResult?.status, physical?.status, (invalidOv || (!useFrame&&isUnderRequired)) ? 'NOT_QUALIFIED' : null]);
    return {
      ...line, lineId: line.id, NPS: line.sizeNps, nestingPosition: index + 1,
      dimensions: { W_ft, L_req_ft, H_ft, G1_ft: (nps * 4) / 12, G2_ft: (nps * 14) / 12, defaultW_ft: defaultW, defaultH_ft: defaultH, effectiveLengthFt, isOverridden: Boolean(!invalidOv && (hasW || hasH)), isUnderRequired },
      mistResult, physical, status, isQualified: status === 'PASSED',
    };
  });

  const overall = worstStatus([orderRes.status, ...rackResults.map((l) => l.status), blocked ? 'NOT_QUALIFIED' : null]);
  return {
    schemaVersion: 'piperack-result-v2', moduleId: 'piperack-expansion-loop', status: overall, isQualified: overall === 'PASSED',
    sortedLineIds: orderRes.sortedLineIds, lines: rackResults, warnings: orderRes.warnings || [], diagnostics,
    methodologyUsed: methodology === 'FRAME_GEOMETRY' ? 'Fixed-anchor geometry frame screening' : methodology === '2D_BUNDLE' ? 'Simp. 2D Bundle (+Friction)' : 'Guided Cantilever Pipe Rack Screening',
    meta: { ...orderRes.summary, methodology, defaultSpacingFt },
  };
}

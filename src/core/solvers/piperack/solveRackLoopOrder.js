import { getRackMaterialProps, getRackPipeProps, numeric } from './dbUtils.js';
import { circularSection } from '../../engineering-data/screeningProperties.js';
import { readFiniteNumber } from '../readFiniteNumber.js';

const METHOD_ID = 'PIPERACK_LOOP_ORDER';
const FORMULA_ID = 'PIPERACK_LOOP_REQUIRED_LEG';
const RESULT_STATUSES = {
  PASSED: 'PASSED',
  SCREENING_ONLY: 'SCREENING_ONLY',
  NOT_QUALIFIED: 'NOT_QUALIFIED',
  MISSING_DATA: 'MISSING_DATA'
};

const worstStatus = (statuses = []) => {
  const order = [RESULT_STATUSES.PASSED, RESULT_STATUSES.SCREENING_ONLY, RESULT_STATUSES.NOT_QUALIFIED, RESULT_STATUSES.MISSING_DATA];
  return statuses.reduce((worst, item) => (order.indexOf(item) > order.indexOf(worst) ? item : worst), RESULT_STATUSES.PASSED);
};

const getConstantsSource = (globalSettings = {}, globalInputs = {}) => (
  globalInputs.constantsSource || globalSettings.constantsSource || globalSettings.rackConstantsSource || 'hardcoded-default'
);

function resolveMaterial(line, strictData) {
  const operating = getRackMaterialProps(line.material, line.tOperate, {
    allowFallback: !strictData,
    explicit: {
      expansionInPer100ft: line.expansionInPer100ft ?? line.materialProps?.expansionInPer100ft,
      modulusPsi: line.modulusPsi ?? line.materialProps?.modulusPsi,
      material: line.material
    }
  });
  // Explicit legacy expansion overrides are differential inputs, not absolute table values.
  if (operating.dataSource === 'explicit' || operating.missing) return operating;
  const installed = getRackMaterialProps(line.material, line.tInstall ?? 70, { allowFallback: !strictData });
  const differential = operating.expansionInPer100ft - installed.expansionInPer100ft;
  return { ...operating, expansionInPer100ft: differential, expansionInPerFt: differential / 100, warnings: [...operating.warnings, ...installed.warnings], missing: operating.missing || installed.missing };
}

function resolvePipe(line, strictData) {
  return getRackPipeProps(line.sizeNps, line.schedule, {
    allowFallback: !strictData,
    explicit: {
      OD: line.OD ?? line.pipeProps?.OD,
      I: line.I ?? line.pipeProps?.I,
      t: line.t ?? line.pipeProps?.t,
      Am: line.Am ?? line.pipeProps?.Am,
      schedule: line.schedule,
      nominal_size: line.sizeNps
    }
  });
}

/** Size loops only with finite input settings. Defaults apply to omitted values. */
export function solveRackLoopOrder(lines = [], globalSettings = {}, methodology = 'GUIDED_CANTILEVER', globalInputs = {}) {
  const { anchorDistanceFt: span = 200, expansionLengthFt: expansionLength, allowableStressPsi: stressLimit = 20000, frictionFactor: defaultFriction = 0.3 } = globalSettings;
  const { frictionFactor: friction = defaultFriction } = globalInputs;
  const anchorDistanceFt = readFiniteNumber(span);
  const expansionLengthFactor = readFiniteNumber(globalSettings?.expansionLengthFactor === undefined ? 0.5 : globalSettings.expansionLengthFactor);
const expansionLengthFt = readFiniteNumber(expansionLength === undefined && anchorDistanceFt !== null && expansionLengthFactor !== null ? anchorDistanceFt * expansionLengthFactor : expansionLength);
  const allowableStressPsi = readFiniteNumber(stressLimit);
  const frictionFactor = readFiniteNumber(friction);
  const loopLengthMultiplier = methodology === '2D_BUNDLE' && frictionFactor > 0 ? 1 + frictionFactor : 1;
  const constantsSource = getConstantsSource(globalSettings, globalInputs);
  const strictData = globalSettings.strictData !== false;
  const diagnostics = [];
  const warnings = [];
  const lineStatuses = [];

  if (!(anchorDistanceFt > 0)) diagnostics.push({ severity: 'ERROR', code: 'RACK_ANCHOR_DISTANCE_INVALID', message: 'Anchor distance must be finite and greater than zero.' });
  if (expansionLengthFactor === null || expansionLengthFactor <= 0 || expansionLengthFactor > 1) {
    diagnostics.push({ severity: 'ERROR', code: 'RACK_EXPANSION_LENGTH_FACTOR_INVALID', message: 'Expansion length factor must be finite and in (0, 1].' });
  }
  if (!(expansionLengthFt > 0)) diagnostics.push({ severity: 'ERROR', code: 'RACK_EXPANSION_LENGTH_INVALID', message: 'Expansion length must be finite and greater than zero.' });
  if (!(allowableStressPsi > 0)) diagnostics.push({ severity: 'ERROR', code: 'RACK_ALLOWABLE_STRESS_INVALID', message: 'Allowable stress must be finite and greater than zero.' });
  if (frictionFactor === null || frictionFactor < 0) diagnostics.push({ severity: 'ERROR', code: 'RACK_FRICTION_FACTOR_INVALID', message: 'Friction factor must be finite and non-negative.' });
  const invalidSettings = diagnostics.length > 0;
  const noLines = !Array.isArray(lines) || lines.length === 0;
  if (noLines) {
    diagnostics.push({ severity: 'ERROR', code: 'NO_RACK_LINES', message: 'No pipe rack lines supplied.' });
  }
  if (invalidSettings || noLines) {
    return {
      methodId: METHOD_ID,
      formulaIds: [FORMULA_ID],
      status: invalidSettings ? RESULT_STATUSES.NOT_QUALIFIED : RESULT_STATUSES.MISSING_DATA,
      isQualified: false,
      sortedLineIds: [],
      lineResults: [],
      lines: [],
      warnings,
      diagnostics,
      summary: { lineCount: 0, anchorDistanceFt, expansionLengthFt, allowableStressPsi, methodology, fallbackCount: 0 }
    };
  }

  if (constantsSource === 'hardcoded-default') {
    diagnostics.push({ severity: 'WARNING', code: 'RACK_CONSTANTS_HARDCODED', message: 'Rack constants used default values; supply settings/defaults or fixture constantsSource for qualified benchmark status.' });
    lineStatuses.push(RESULT_STATUSES.SCREENING_ONLY);
  }

  const processedLines = lines.map((rawLine, inputIndex) => {
    const line={...rawLine,material:rawLine.material??globalSettings.material,tInstall:rawLine.tInstall??globalSettings.tInstall??70,tOperate:rawLine.tOperate??globalSettings.tOperate,corrosionMm:rawLine.corrosionMm??globalSettings.corrosionMm??globalSettings.frameSettings?.corrosionMm??0,millTolerance:rawLine.millTolerance??globalSettings.millTolerance??globalSettings.frameSettings?.millTolerance??0,insulationThk:rawLine.insulationThk??globalSettings.insulationThk??0};
    const material = resolveMaterial(line, strictData);
    const pipe = resolvePipe(line, strictData);
    const section=circularSection({od:Number(pipe.OD),wall:Number(pipe.t),corrosion:line.corrosionMm/25.4,millTolerance:line.millTolerance});
    const sizingI=section&&(line.corrosionMm!==0||line.millTolerance!==0)?section.inertia:pipe.I;
    material.warnings.forEach((message) => diagnostics.push({ lineId: line.id, severity: material.missing ? 'ERROR' : 'WARNING', code: material.missing ? 'RACK_MATERIAL_MISSING' : 'RACK_MATERIAL_WARNING', message }));
    pipe.warnings.forEach((message) => diagnostics.push({ lineId: line.id, severity: pipe.missing ? 'ERROR' : 'WARNING', code: pipe.missing ? 'RACK_PIPE_MISSING' : 'RACK_PIPE_WARNING', message }));

    let status = (material.missing || pipe.missing) ? RESULT_STATUSES.MISSING_DATA : (constantsSource === 'hardcoded-default' ? RESULT_STATUSES.SCREENING_ONLY : RESULT_STATUSES.PASSED);


    const lineLength = readFiniteNumber(line.expansionLengthFt ?? (line.expansionLengthFactor == null ? expansionLengthFt : anchorDistanceFt * line.expansionLengthFactor));
    const lineAllowable = readFiniteNumber(line.allowableStressPsi ?? allowableStressPsi);
    const validLine = !material.missing && !pipe.missing && lineLength > 0 && lineAllowable > 0 && Number.isFinite(material.expansionInPerFt) && material.modulusPsi>0 && pipe.OD>0 && sizingI>0 && Boolean(section);
    const deltaIn = validLine ? lineLength * numeric(material.expansionInPerFt, 0) : null;
    const loopOrder = validLine ? numeric(sizingI, 0) * Math.abs(deltaIn) : null;
    const L_req_base_ft = validLine ? Math.sqrt(Math.max((3 * numeric(material.modulusPsi, 0) * numeric(pipe.OD, 0) * Math.abs(deltaIn)) / (144 * lineAllowable), 0)) : null;
    const L_req_ft = validLine ? L_req_base_ft * loopLengthMultiplier : null;
    if (!validLine) status = RESULT_STATUSES.MISSING_DATA;
    lineStatuses.push(status);
    if (!validLine) diagnostics.push({lineId:line.id,severity:'WARNING',code:'RACK_LINE_UNDEFINED',message:'Line sizing input missing or nonpositive; no numerical size available.'});

    return {
      ...line,
      inputIndex,
      methodId: METHOD_ID,
      formulaId: FORMULA_ID,
      formulaIds: [FORMULA_ID],
      unitSystem: 'imperial',
      status,
      isQualified: status === RESULT_STATUSES.PASSED,
      props: {
        e: material.expansionInPerFt,
        expansionInPer100ft: material.expansionInPer100ft,
        E: material.modulusPsi,
        OD: numeric(pipe.OD, 0),
        I: numeric(sizingI, 0),
        nominalTableIIn4:pipe.I,mechanicalSectionIn:section,
        wallIn: pipe.t,effectiveWallIn:section?.effectiveWall??null,corrosionMm:line.corrosionMm,millTolerance:line.millTolerance,
        expansionLengthFt: lineLength,
        allowableStressPsi: lineAllowable,
        material: material.material,
        materialDataSource: material.dataSource,
        pipeDataSource: pipe.dataSource,
        pipeFallback: Boolean(pipe.fallback)
      },
      delta: deltaIn,
      deltaIn,
      loopOrder,
      L_req_ft,
      lineResult: {
        lineId: line.id,
        NPS: line.sizeNps,
        schedule: line.schedule || '40',
        material: material.material,
        delta: deltaIn,
        loopOrder,
        L_req_ft,
        methodId: METHOD_ID,
        formulaId: FORMULA_ID,
        formulaIds: [FORMULA_ID],
        unitSystem: 'imperial',
        status
      }
    };
  });
  const mode=globalSettings.orderBy??'flexuralDemand';
  const score=line=>mode==='requiredLength'?line.L_req_ft:mode==='diameter'?line.props.OD:mode==='temperature'?line.tOperate:mode==='manual'?(line.userOrderIndex??line.inputIndex):line.loopOrder;
  processedLines.sort((a,b)=>(mode==='manual'?1:-1)*((score(a)??-Infinity)-(score(b)??-Infinity))||a.inputIndex-b.inputIndex);

  const status = worstStatus(lineStatuses);
  const sortedLineIds = processedLines.map((line) => line.id);
  return {
    methodId: METHOD_ID,
    formulaIds: [FORMULA_ID],
    status,
    isQualified: status === RESULT_STATUSES.PASSED,
    sortedLineIds,
    lineResults: processedLines.map((line) => line.lineResult),
    lines: processedLines,
    warnings,
    diagnostics,
    summary: {
      lineCount: processedLines.length,
      anchorDistanceFt,
      expansionLengthFt,
      expansionLengthFactor: expansionLengthFactor ?? 0.5,
      allowableStressPsi,
      methodology,
      loopLengthMultiplier,
      constantsSource,
      fallbackCount: diagnostics.filter((d) => String(d.code || '').includes('FALLBACK')).length,
      maxL_req_ft: Math.max(...processedLines.map((line) => numeric(line.L_req_ft, 0)))
    }
  };
}

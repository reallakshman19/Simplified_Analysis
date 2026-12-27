export const REPORT_3D_SIMPLIFIED_SCHEMA_VERSION = '3d-simplified-report-v1';

import { pictureMarkdown } from '../professional/reportPicture.js';

import { coverageMessage } from '../advanced/windCoverage.js';
import { equipmentMarkdownLines, equipmentTableOf } from './equipmentReport.js';
function text(value, fallback = '') {
  const normalized = String(value ?? '').trim();
  return normalized || fallback;
}

function round(value, digits = 3) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return null;
  const factor = 10 ** digits;
  return Math.round((parsed + Number.EPSILON) * factor) / factor;
}

function unique(values) {
  return [...new Set(values.filter((value) => value !== '' && value != null))];
}

function collectMasterDbProvenance(model = {}) {
  const rows = [];

  for (const segment of model.segments || []) {
    const provenance = segment.provenance || {};
    const master = provenance.masterDbProvenance || null;

    if (!provenance.masterDbRowId && !master?.rowId) continue;

    rows.push({
      segmentId: segment.id,
      rowId: text(provenance.masterDbRowId || master?.rowId),
      dbVersion: text(provenance.masterDbVersion),
      displayName: text(master?.displayName),
      source: text(master?.source || provenance.propertySource),
      sourceRevision: text(master?.sourceRevision),
      verified: Boolean(master?.verified),
      componentWeight_kg: round(segment.component?.componentWeight_kg, 6),
      componentLength_mm: round(segment.component?.componentLength_mm, 3),
    });
  }

  return rows;
}

function collectFormulaIds(supportLoads = {}) {
  const ids = [];

  for (const formula of supportLoads.formulas || []) {
    ids.push(formula.id);
  }

  for (const segmentLoad of supportLoads.segmentLoads || []) {
    for (const id of segmentLoad.formulaIds || []) {
      ids.push(id);
    }
  }

  return unique(ids);
}

function collectInputSummary(model = {}, propertySummary = {}, supportLoads = {}) {
  const segments = model.segments || [];
  const supports = model.supports || [];

  return {
    units: model.units || {},
    nodeCount: Object.keys(model.nodes || {}).length,
    segmentCount: segments.length,
    supportCount: supports.length,
    pipeSegments: propertySummary.pipeSegments ?? 0,
    componentSegments: propertySummary.componentSegments ?? 0,
    materials: propertySummary.materials || [],
    schedules: propertySummary.schedules || [],
    ratings: propertySummary.ratings || [],
    totalWeight_N: supportLoads.summary?.totalSegmentWeight_N ?? null,
    totalReaction_N: supportLoads.summary?.totalReaction_N ?? null,
    imbalance_N: supportLoads.summary?.imbalance_N ?? null,
  };
}

function collectComponentPlacementTable(model = {}) {
  return (model.segments || [])
    .filter((segment) => segment.provenance?.masterDbRowId)
    .map((segment) => ({
      segmentId: segment.id,
      type: segment.type,
      startNode: segment.startNode,
      endNode: segment.endNode,
      masterDbRowId: segment.provenance?.masterDbRowId || '',
      propertySource: segment.provenance?.propertySource || '',
      componentLength_mm: round(segment.component?.componentLength_mm, 3),
      componentWeight_kg: round(segment.component?.componentWeight_kg, 6),
      placementRatio: round(segment.placement?.placementRatio, 6),
      requestedPlacementRatio: round(segment.placement?.requestedPlacementRatio, 6),
      actualPlacementRatio: round(segment.placement?.actualPlacementRatio, 6),
      placementWasClamped: segment.placement?.placementWasClamped ?? false,
      minimumPipeStub_mm: round(segment.placement?.minimumPipeStub_mm, 3),
      componentStartDistance_mm: round(segment.placement?.componentStartDistance_mm, 3),
      componentEndDistance_mm: round(segment.placement?.componentEndDistance_mm, 3),
      splitParentSegmentId: segment.placement?.splitParentSegmentId || '',
      splitRole: segment.placement?.splitRole || '',
    }));
}

function collectComponentPlacementDiagnostics(componentPlacementTable = []) {
  return componentPlacementTable
    .filter((row) => row.placementWasClamped === true)
    .map((row) => ({
      severity: 'warning',
      code: 'COMPONENT_PLACEMENT_CLAMPED',
      message:
        `Component ${row.segmentId} placement was clamped from requested ratio ` +
        `${row.requestedPlacementRatio} to actual ratio ${row.actualPlacementRatio} ` +
        `to maintain minimum pipe stub ${row.minimumPipeStub_mm} mm.`,
      data: {
        segmentId: row.segmentId,
        type: row.type,
        masterDbRowId: row.masterDbRowId,
        requestedPlacementRatio: row.requestedPlacementRatio,
        actualPlacementRatio: row.actualPlacementRatio,
        minimumPipeStub_mm: row.minimumPipeStub_mm,
        componentStartDistance_mm: row.componentStartDistance_mm,
        componentEndDistance_mm: row.componentEndDistance_mm,
      },
    }));
}

/** Build the support-load report with model validation and the GC3D screening outcome. */
export function create3DSimplifiedReport({
  model,
  validation,
  summary,
  propertySummary,
  supportLoads,
  gc3dStatus,
  gc3dDiagnostics,
  inputReceipt = null,
  calcMethod = null,
  nozzleChecks = [],
  equipmentLoads = null,
  modes = null,
  codeStress = null,
  picture = null,
  source = '3d-simplified-panel',
} = {}) {
  const masterDbProvenance = collectMasterDbProvenance(model);
  const formulaIds = collectFormulaIds(supportLoads);
  const componentPlacementTable = collectComponentPlacementTable(model);
  const placementDiagnostics = collectComponentPlacementDiagnostics(componentPlacementTable);
  const equipmentTable = equipmentTableOf(equipmentLoads);

  const diagnostics = [
    ...(gc3dDiagnostics || []),
    ...(validation?.diagnostics || []),
    ...(supportLoads?.diagnostics || []),
    ...placementDiagnostics,
  ];

  return {
    schemaVersion: REPORT_3D_SIMPLIFIED_SCHEMA_VERSION,
    ...(picture ? { pictures: [picture] } : {}),
    reportId: '3DSC-SLICE-G-REPORT',
    title: '3D Simplified Calculation Report',
    source,
    status: validation?.status || 'UNKNOWN',
    gc3dStatus: gc3dStatus ?? 'NOT_RUN',
    ...(inputReceipt?{inputReceipt}:{}),
    ...(calcMethod ? { calcMethod } : {}),
    ...(nozzleChecks?.length ? {
      nozzleTable: nozzleChecks.map((c) => ({
        nodeId: c.nodeId, status: c.status, basis: c.loads.basis, local: c.local,
        vesselOD_in: c.nozzle.vesselOD_in, vesselThk_in: c.nozzle.vesselThk_in, nozzleOD_in: c.nozzle.nozzleOD_in,
        radialAxis: c.nozzle.radialAxis, vesselAxis: c.nozzle.vesselAxis, allowStress_psi: c.nozzle.allowStress_psi,
        mistRatio: c.mist.interactionRatio, mistStatus: c.mist.status, vendorRatio: c.vendor.ratio, vendorStatus: c.vendor.status, vendorCompared: c.vendor.compared,
      })),
    } : {}),
    ...(equipmentTable ? { equipmentTable } : {}),

    // S10: Modes (PCD), only when run for this model (Advanced; added field).
    ...(modes?.modes?.length ? {
      modesTable: {
        methodId: modes.methodId, status: modes.status, totalMassKg: modes.totalMassKg, lowFrequencyHz: modes.lowFrequencyHz, lowModes: modes.lowModes,
        rows: modes.modes.map((m) => ({ mode: m.mode, frequencyHz: m.frequencyHz, periodSec: m.periodSec, effectiveMassPct: m.effectiveMassPct, cumulativePct: m.cumulativePct, low: m.low })),
      },
    } : {}),

    // Stress method "B31.3 code stress (Load cases, PCD)" (owner 2026-12-11): the worst row per category.
    ...(codeStress?.windCoverage ? { windCoverage: codeStress.windCoverage } : {}),
    ...(supportLoads?.loadCases?.windCoverage ? {
      supportWindCoverage: supportLoads.loadCases.windCoverage,
      windSupportCases: (supportLoads.loadCases.cases ?? []).map(c=>({id:c.id,label:c.label,status:c.status,rows:c.rows})),
    } : {}),
    ...(codeStress?.code?.length ? {
      codeStressTable: codeStress.code.map((c) => ({
        id: c.id, label: c.label, codeEdition:c.codeEdition??null,maxRatio: c.maxRatio,
        ...(c.excludedComponents?.length?{excludedComponents:c.excludedComponents,coverage:c.coverage??'PARTIAL_COMPONENT_EXCLUSIONS',assessedMaxRatio:c.assessedMaxRatio??null}:{}),
        rows: c.rows.map((r) => ({ segmentId: r.segmentId, zone: r.zone, stress_MPa: r.stress_MPa, allowable_MPa: r.allowable_MPa, ratio: r.ratio, sif: r.sif, position_mm:r.position_mm??null,
          meshMemberId:r.meshMemberId??null,sectionBasis:r.sectionBasis??null,...(r.directionalFactors?{directionalFactors:r.directionalFactors}:{})})),
      })),
    } : {}),

    ...(supportLoads?.loadCases?.memberProcess?.sourcePtsRigids?.length||supportLoads?.loadCases?.memberProcess?.sourcePtsReducers?.length||supportLoads?.loadCases?.memberProcess?.sourceTeeAssemblies?.length||supportLoads?.loadCases?.memberProcess?.elbows?.some(e=>e.massBasis==='EXPLICIT_SOURCE_DRY_BODY')?{sourceComponentMassReceipts:{knownGravityWeight_N:supportLoads.loadCases.memberProcess.solverKnownGravityWeight_N,elbows:supportLoads.loadCases.memberProcess.elbows??[],tees:supportLoads.loadCases.memberProcess.sourceTeeAssemblies??[],reducers:supportLoads.loadCases.memberProcess.sourcePtsReducers??[],rigids:supportLoads.loadCases.memberProcess.sourcePtsRigids??[],physicalGravityLedger:supportLoads.loadCases.memberProcess.physicalGravityLedger??null}}:{}),
    methodIds: unique([
      supportLoads?.methodId,
      modes?.modes?.length ? modes.methodId : null,
    ]),

    formulaIds,

    inputSummary: collectInputSummary(model, propertySummary, supportLoads),

    supportLoadSummary: supportLoads?.summary || {},

    supportLoadTable: (supportLoads?.supportReactions || []).map((support) => ({
      supportId: support.supportId,
      nodeId: support.nodeId,
      type: support.type,
      restraint: support.restraint || {},
      frictionFactor: support.frictionFactor ?? null,
      reaction_N: support.reaction_N,
      reaction_kgf: support.reaction_kgf,
      knownReaction_N: support.knownReaction_N,
      knownReaction_kgf: support.knownReaction_kgf,
      assignedSegments: support.assignedSegments || [],
    })),

    segmentLoadTable: (supportLoads?.segmentLoads || []).map((segment) => ({
      segmentId: segment.segmentId,
      type: segment.type,
      length_mm: segment.length_mm,
      metalMass_kg: segment.metalMass_kg,
      fluidMass_kg: segment.fluidMass_kg,
      insulationMass_kg: segment.insulationMass_kg,
      componentMass_kg: segment.componentMass_kg,
      totalMass_kg: segment.totalMass_kg,
      totalWeight_N: segment.totalWeight_N,
      knownWeight_N: segment.knownWeight_N,
      missingMassTerms: segment.missingMassTerms,
      supportNodeIds: segment.supportNodeIds || [],
      formulaIds: segment.formulaIds || [],
    })),

    ...((model?.segments??[]).some(s=>s.sourceStiffness)?{
      importedMemberStiffness:model.segments.filter(s=>s.sourceStiffness).map(s=>({memberId:s.id,...s.sourceStiffness})),
    }:{}),
    ...(supportLoads?.loadCases?.sourceMechanicsAudit?{sourceMechanics:supportLoads.loadCases.sourceMechanicsAudit}:{}),
    ...(supportLoads?.loadCases?.sourceStiffness?{appliedMemberStiffness:supportLoads.loadCases.sourceStiffness}:{}),
    ...((model?.segments??[]).some(s=>s.sourceProcess)?{
      importedMemberProcess:(model.segments??[]).filter(s=>s.sourceProcess).map(s=>({memberId:s.id,...s.sourceProcess})),
    }:{}),
    ...(supportLoads?.loadCases?.cases?.some(c=>c.tangentialStiffness)?{
      appliedTangentialFrictionStiffness:supportLoads.loadCases.cases.filter(c=>c.tangentialStiffness).map(c=>({id:c.id,status:c.status,...c.tangentialStiffness})),
    }:{}),
    ...(supportLoads?.loadCases?.cases?.some(c=>c.friction)?{
      appliedCaseFriction:supportLoads.loadCases.cases.filter(c=>c.friction).map(c=>({id:c.id,status:c.status,...c.friction})),
    }:{}),
    ...(supportLoads?.loadCases?.stationAudit?{stressStationAudit:supportLoads.loadCases.stationAudit}:{}),
    ...(supportLoads?.loadCases?.memberProcess?{appliedMemberProcess:supportLoads.loadCases.memberProcess,
      memberProcessCases:supportLoads.loadCases.cases.map(({id,status,rows,nodeDisplacements,contact})=>({id,status,rows,nodeDisplacements,contact})),
    }:{}),
    assumptions: supportLoads?.assumptions || [],

    formulas: supportLoads?.formulas || [],

    diagnostics,

    masterDbProvenance,

    componentPlacementTable,
  };
}

export function create3DSimplifiedReportMarkdown(report = {}) {
  const lines = [];

  lines.push(`# ${report.title || '3D Simplified Calculation Report'}`);
  lines.push('');
  lines.push(`Report ID: ${report.reportId || 'UNSPECIFIED'}`);
  if(report.inputReceipt){
    const r=report.inputReceipt;
    lines.push(`Analysis inputs: ${r.fingerprint} · ${r.scope} · ${r.verticalAxis} up · ${r.reviewedSupports} reviewed support stations`);
  }
  lines.push(`Schema: ${report.schemaVersion || 'UNSPECIFIED'}`);
  lines.push(`Model validation status: ${report.status || 'UNKNOWN'}`);
  lines.push(`${report.calcMethod?.short ?? 'GC3D'} screening status: ${report.gc3dStatus ?? 'NOT_RUN'}`);
  if (report.calcMethod) lines.push(`Calculation method: ${report.calcMethod.label} (force ${report.calcMethod.forceConvention})`);
  lines.push(`Method IDs: ${(report.methodIds || []).join(', ') || 'UNSPECIFIED'}`);
  lines.push('');


  if (report.appliedTangentialFrictionStiffness?.length) {
    lines.push('## Effective tangential friction stiffness');
    for(const row of report.appliedTangentialFrictionStiffness)lines.push(row.id+': configured '+row.requestedNPerMm+' N/mm; '+(row.appliedNPerMm==null?'not applied or not converged':row.appliedNPerMm+' N/mm at '+row.activeContacts+' contact(s)'));
    lines.push('');
  }
  if (report.appliedCaseFriction?.length) {
    lines.push('## Applied friction by load case');
    lines.push('');
    for (const f of report.appliedCaseFriction) lines.push(f.id + ': ×' + f.applied + ' · ' + f.contacts + ' modeled contacts · ' + f.status);
    lines.push('');
  }

  if (report.nozzleTable?.length) {
    const f0 = (v) => (Number.isFinite(v) ? v.toFixed(0) : '-');
    const f2 = (v) => (Number.isFinite(v) ? v.toFixed(2) : '-');
    lines.push('## Vessel Nozzles (MIST screen, vendor allowables)');
    lines.push('');
    lines.push('| Node | Status | F_r lbf | V_L lbf | V_C lbf | M_L in-lbf | M_C in-lbf | M_T in-lbf | MIST ratio | Vendor ratio |');
    lines.push('| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |');
    for (const n of report.nozzleTable) {
      lines.push(`| ${n.nodeId} | ${n.status} | ${f0(n.local.F_r)} | ${f0(n.local.V_L)} | ${f0(n.local.V_C)} | ${f0(n.local.M_L)} | ${f0(n.local.M_C)} | ${f0(n.local.M_T)} | ${f2(n.mistRatio)} | ${n.vendorStatus === 'NOT_GIVEN' ? 'not given' : f2(n.vendorRatio)} |`);
    }
    lines.push('');
  }

  lines.push(...equipmentMarkdownLines(report.equipmentTable));

  if (report.windCoverage) { lines.push('## Code-stress wind coverage', '', coverageMessage(report.windCoverage) || 'Wind coverage: complete.', ''); }
  if (report.supportWindCoverage) {
    lines.push('## Support-load wind coverage', '', coverageMessage(report.supportWindCoverage) || 'Wind coverage: complete.', '');
    for(const c of report.windSupportCases ?? []){
      lines.push(`### ${c.id}: ${c.label ?? c.id} (${c.status})`, '', '| Support | Fx N | Fy N | Fz N | Mx N·m | My N·m | Mz N·m | State |', '| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |');
      const field=v=>Number.isFinite(v)?String(v):'—';
      for(const r of c.rows ?? [])lines.push(`| ${String(r.supportId??r.nodeId??'').replace(/\|/g,'\\|')} | ${['X','Y','Z'].map(a=>field(r.F_N?.[a])).join(' | ')} | ${['X','Y','Z'].map(a=>field(r.M_Nm?.[a])).join(' | ')} | ${r.state??'—'} |`);
      lines.push('');
    }
  }
  if (report.codeStressTable) {
    const f = (v, d) => (Number.isFinite(v) ? v.toFixed(d) : '-');
    lines.push('## B31.3 code stress (Load cases, PCD)');
    lines.push('');
    lines.push('Ratios show only when the allowables card names a source.');
    lines.push('');
    for (const c of report.codeStressTable) {
      lines.push(`### ${c.label} (max ratio ${f(c.maxRatio, 2)})`);
      lines.push('');
      if(c.excludedComponents?.length){lines.push('PARTIAL — overall ratio withheld; local component code stress is not assessed for '+c.excludedComponents.join(', ')+'. Assessed-only maximum '+f(c.assessedMaxRatio,2)+'.');lines.push('');}
      lines.push('| Segment | Zone | Stress MPa | Allowable MPa | Ratio | i |');
      lines.push('| --- | --- | --- | --- | --- | --- |');
      for (const r of c.rows) lines.push(`| ${r.segmentId} | ${r.zone ?? '-'} | ${f(r.stress_MPa, 2)} | ${f(r.allowable_MPa, 2)} | ${f(r.ratio, 3)} | ${f(r.sif, 3)} |`);
      lines.push('');
    }
  }

  if(report.sourceComponentMassReceipts){
    const r=report.sourceComponentMassReceipts;
    lines.push('## Original source component mass receipts','', 'Known gravity weight N: '+r.knownGravityWeight_N,'');
    for(const t of r.tees){lines.push(t.ownerId+' — '+t.totalDryMass_kg+' kg dry once; '+t.mechanicsBasis,'','| Source port | Dry kg | Fluid kg | Insulation kg | Total kg |','| --- | --- | --- | --- | --- |');for(const a of t.arms)lines.push('| '+[a.sourcePortId,a.dryMass_kg,a.fluidMass_kg,a.insulationMass_kg,a.totalMass_kg].join(' | ')+' |');lines.push('');}
    for(const q of r.reducers??[])lines.push(q.sourceId+' — PARTIAL gravity mechanics; tapered '+q.inletOdMm+' × '+q.inletWallMm+' to '+q.outletOdMm+' × '+q.outletWallMm+' mm; dry '+q.dryMass_kg+' kg; fluid '+q.fluidMass_kg+' kg; total '+q.totalMass_kg+' kg. Taper pressure/local code withheld.','');
    for(const q of r.rigids??[])lines.push(q.sourceId+' — exact rigid link, dry '+q.dryMass_kg+' kg, assumed centreline midpoint ['+q.assumedCenterMm.join(', ')+'] mm; actual COG, inertia and local code withheld.','');
    for(const e of r.elbows.filter(x=>x.massBasis==='EXPLICIT_SOURCE_DRY_BODY'))lines.push(e.id+' — dry '+e.dryMass_kg+' kg; fluid '+e.fluidMass_kg+' kg; insulation '+e.insulationMass_kg+' kg; total '+e.arcMass_kg+' kg. Source anchors '+(e.sourceTangentAnchors??[]).join(' / ')+'.','');
  }

  if (report.modesTable) {
    const m = report.modesTable, f = (v, d) => (Number.isFinite(v) ? v.toFixed(d) : '-');
    lines.push('## Modes (PCD, Advanced)');
    lines.push('');
    lines.push(`Status: ${m.status}. Total mass ${f(m.totalMassKg, 1)} kg. Modes below ${m.lowFrequencyHz} Hz: ${m.lowModes.length ? m.lowModes.join(', ') : 'none'}.`);
    lines.push('');
    lines.push('| Mode | f Hz | T s | X % | Y % | Z % | ΣX % | ΣY % | ΣZ % |');
    lines.push('| --- | --- | --- | --- | --- | --- | --- | --- | --- |');
    for (const r of m.rows) {
      lines.push(`| ${r.mode}${r.low ? ' (low)' : ''} | ${f(r.frequencyHz, 3)} | ${f(r.periodSec, 4)} | ${['X', 'Y', 'Z'].map((a) => f(r.effectiveMassPct[a], 1)).join(' | ')} | ${['X', 'Y', 'Z'].map((a) => f(r.cumulativePct[a], 1)).join(' | ')} |`);
    }
    lines.push('');
  }

  lines.push('## Input Summary');
  lines.push('');
  lines.push(`Nodes: ${report.inputSummary?.nodeCount ?? 0}`);
  lines.push(`Segments: ${report.inputSummary?.segmentCount ?? 0}`);
  lines.push(`Supports: ${report.inputSummary?.supportCount ?? 0}`);
  lines.push(`Materials: ${(report.inputSummary?.materials || []).join(', ') || 'UNSPECIFIED'}`);
  lines.push(`Schedules: ${(report.inputSummary?.schedules || []).join(', ') || 'UNSPECIFIED'}`);
  lines.push(`Ratings: ${(report.inputSummary?.ratings || []).join(', ') || 'UNSPECIFIED'}`);
  lines.push('');

  lines.push('## Support Load Summary');
  lines.push('');
  const loadSummary = report.supportLoadSummary || {};
  lines.push(`Total Weight N: ${loadSummary.totalSegmentWeight_N ?? 'Unresolved'}`);
  lines.push(`Total Reaction N: ${loadSummary.totalReaction_N ?? 'Unresolved'}`);
  lines.push(`Imbalance N: ${loadSummary.imbalance_N ?? 'Unresolved'}`);
  if (loadSummary.unresolvedSegmentCount > 0) {
    lines.push(`Known weight ${loadSummary.knownSegmentWeight_N} N, known reaction ${loadSummary.knownReaction_N} N.`);
  }
  if (loadSummary.unallocatedSegmentCount > 0) {
    lines.push(`Unallocated known weight ${loadSummary.unallocatedKnownWeight_N} N across ${loadSummary.unallocatedSegmentCount} segments.`);
  }
  lines.push('');

  lines.push('## Support Load Table');
  lines.push('');
  lines.push('| Support | Node | Type | Friction | Restraint | Reaction N | Reaction kgf | Assigned Segments |');
  lines.push('|---|---|---|---:|---|---:|---:|---|');
  for (const support of report.supportLoadTable || []) {
    const restraint = support.restraint || {};
    const restraintText = ['x', 'y', 'z', 'rx', 'ry', 'rz']
      .filter((key) => Boolean(restraint[key]))
      .join(' ') || 'none';

    lines.push(
      `| ${support.supportId} | ${support.nodeId} | ${support.type} | ${support.frictionFactor ?? ''} | ${restraintText} | ${support.reaction_N ?? 'Unresolved'} | ${support.reaction_kgf ?? 'Unresolved'} | ${(support.assignedSegments || []).join(', ')} |`
    );
  }
  lines.push('');

  lines.push('## Component Placement Table');
  lines.push('');

  if ((report.componentPlacementTable || []).length === 0) {
    lines.push('No placed components.');
  } else {
    lines.push('| Segment | Type | Start Node | End Node | Row ID | Source | Requested Ratio | Actual Ratio | Clamped | Minimum Stub mm | Start mm | End mm | Length mm | Weight kg |');
    lines.push('|---|---|---|---|---|---|---:|---:|---|---:|---:|---:|---:|---:|');

    for (const row of report.componentPlacementTable || []) {
      lines.push(
        `| ${row.segmentId} | ${row.type} | ${row.startNode} | ${row.endNode} | ${row.masterDbRowId} | ${row.propertySource} | ${row.requestedPlacementRatio ?? row.placementRatio} | ${row.actualPlacementRatio ?? row.placementRatio} | ${row.placementWasClamped} | ${row.minimumPipeStub_mm ?? ''} | ${row.componentStartDistance_mm} | ${row.componentEndDistance_mm} | ${row.componentLength_mm} | ${row.componentWeight_kg} |`
      );
    }
  }
  lines.push('');



  lines.push('## Segment Load Table');
  lines.push('');
  lines.push('| Segment | Type | Metal kg | Fluid kg | Insulation kg | Component kg | Weight N |');
  lines.push('|---|---|---:|---:|---:|---:|---:|');
  for (const segment of report.segmentLoadTable || []) {
    lines.push(
      `| ${segment.segmentId} | ${segment.type} | ${segment.metalMass_kg ?? 'Unresolved'} | ${segment.fluidMass_kg ?? 'Unresolved'} | ${segment.insulationMass_kg ?? 'Unresolved'} | ${segment.componentMass_kg ?? 'Unresolved'} | ${segment.totalWeight_N ?? 'Unresolved'} |`
    );
  }
  lines.push('');

  lines.push('## Formula IDs');
  lines.push('');
  for (const id of report.formulaIds || []) {
    lines.push(`- ${id}`);
  }
  lines.push('');

  lines.push('## Formula Expressions');
  lines.push('');
  for (const formula of report.formulas || []) {
    lines.push(`- ${formula.id}: ${formula.expression}`);
  }
  lines.push('');

  lines.push('## Assumptions');
  lines.push('');
  for (const assumption of report.assumptions || []) {
    lines.push(`- ${assumption}`);
  }
  lines.push('');

  lines.push('## Master DB Provenance');
  lines.push('');
  if ((report.masterDbProvenance || []).length === 0) {
    lines.push('No Master DB rows used.');
  } else {
    lines.push('| Segment | Row ID | Source | Revision | Verified | Length mm | Weight kg |');
    lines.push('|---|---|---|---|---:|---:|---:|');
    for (const row of report.masterDbProvenance || []) {
      lines.push(
        `| ${row.segmentId} | ${row.rowId} | ${row.source} | ${row.sourceRevision} | ${row.verified} | ${row.componentLength_mm} | ${row.componentWeight_kg} |`
      );
    }
  }
  lines.push('');

  lines.push('## Diagnostics');
  lines.push('');
  if ((report.diagnostics || []).length === 0) {
    lines.push('No diagnostics.');
  } else {
    for (const item of report.diagnostics || []) {
      lines.push(`- ${item.severity || 'info'} / ${item.code || 'NO_CODE'}: ${item.message || ''}`);
    }
  }

  return lines.join('\n') + (report.pictures ?? []).map(pictureMarkdown).join('');
}

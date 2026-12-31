/** Isolated multi-solver runner for 3D Iso Draw (zero link to main workspace solvers). */

import { createIso3dEngine } from './solvers/isoSolverRegistry.js';
import { compileIsoToGeometry, evaluateIsoReadiness } from './isoSolverReadiness.js';
import { runIsoCaseSuite } from './isoCaseSolver.js';
import { runIsoContactHistory } from './isoContactCases.js';
import { checkIsoWallCoverage } from './isoPressureCoverage.js';
import { isoContactBasis } from './isoContactControls.js';
import { summarizeIsoContactRun } from './isoContactReceipt.js';
import { describeContactFailure } from './solvers/engine/frame/contactFailure.js';
import { frozenSupportSettings } from './solvers/engine/frame/frameCaseInputs.js';

export { compileIsoToGeometry, evaluateIsoReadiness };

function pickSegMeta(segments, key) {
  for (const s of segments) {
    const v = s?.meta?.[key];
    if (v !== undefined && v !== null && v !== '') return v;
  }
  return undefined;
}

function runSingleIsoEngine(engine, sid, geometry, baseSettings, solverConfig, allow, pipe0, componentRows) {
  if (sid === 'spatial-frame-3d' || sid === 'modal-frame-3d' || sid === 'response-spectrum-3d') {
    const s = sid === 'modal-frame-3d' ? { ...baseSettings, modalAnalysis: solverConfig.modalOptions??true }
      : sid === 'response-spectrum-3d' ? { ...baseSettings, modalAnalysis: true, responseSpectrum: solverConfig.responseSpectrum }
      : baseSettings;
    return engine.runSolver(sid, { geometry, settings: s }, { assets: { componentRows } });
  }
  if (sid === 'piping-load-cases' || sid === 'physical-flexibility-cases') {
    const cases = [
      { id: 'OPE', category: 'OPERATING', ...(allow != null ? { allowableMPa: allow } : {}) },
      { id: 'SUS', category: 'SUSTAINED', ...(allow != null ? { allowableMPa: allow } : {}) },
    ];
    const ranges = [{ id: 'EXP', from: 'SUS', to: 'OPE', ...(allow != null ? { allowableMPa: allow * 1.5 } : {}) }];
    return engine.runSolver(sid, { geometry, baseSettings, cases, ranges }, { assets: { componentRows } });
  }
  if (sid === 'contact-history') {
    return runIsoContactHistory(engine, geometry, baseSettings, componentRows,
      [{ id: 'SUS', category: 'SUSTAINED' }, { id: 'OPE', category: 'OPERATING' }],
      solverConfig.spatialPath === 'CYCLE' ? solverConfig.reverseThermalFactor ?? -0.1 : null);
  }
  if (sid === 'gc3d-cantilever' || sid === 'branch-screening') {
    const memberLimit = geometry.segments[0]?.meta?.allowableMPa;
    const commonLimit = memberLimit > 0 && geometry.segments.every(s => s.meta.rigid || s.meta.allowableMPa === memberLimit)
      ? memberLimit : null;
    const limit = baseSettings.allowableMPa ?? commonLimit;
    const saPsi = solverConfig.Sa_psi ?? (limit > 0 ? limit / 0.006894757293168361 : null);
    return engine.runSolver(sid, {
      geometry,
      params: {
        material: pipe0?.material,
        canonicalMaterial: true,
        Sa_psi: saPsi,
        ...(saPsi==null?{memberAllowablesPsi:Object.fromEntries(geometry.segments
          .filter(s=>Number.isFinite(s.meta.allowableMPa)&&s.meta.allowableMPa>0)
          .map(s=>[s.id,s.meta.allowableMPa/0.006894757293168361]))}:{}),
        restraintPolicy: 'ASSUME_ENDPOINT_ANCHORS',
      },
      settings: baseSettings,
    }, { assets: { componentRows } });
  }
  if (sid === 'straight-pipe-pressure-design') {
    return checkIsoWallCoverage(engine, geometry, solverConfig, componentRows);
  }
  if (sid === 'piping-stress-project') {
    const cases = [{ id: 'SUS', kind: 'SUSTAINED' }, { id: 'OPE', kind: 'OPERATING' }];
    const combinations = [
      { id: 'C_SUS', category: 'SUSTAINED', caseId: 'SUS' },
      { id: 'C_EXP', category: 'DISPLACEMENT', caseId: 'OPE', referenceCaseId: 'SUS' },
    ];
    const qf = solverConfig.qualityFactor ?? pickSegMeta(geometry.segments, 'qualityFactor');
    const wf = solverConfig.weldStrengthFactor ?? pickSegMeta(geometry.segments, 'weldStrengthFactor');
    const yf = solverConfig.coefficientY ?? pickSegMeta(geometry.segments, 'coefficientY');
    const stressBasis = {
      source: pickSegMeta(geometry.segments, 'source') ?? 'User Allowable Input',
      codeEdition: pickSegMeta(geometry.segments, 'codeEdition') ?? 'ASME B31.3 Screen',
      ...(allow != null ? { hotAllowableMPa: allow, coldAllowableMPa: allow, displacementAllowableMPa: allow * 1.5, stressRangeFactor: 1 } : {}),
      ...(qf != null ? { weldEfficiency: qf } : {}),
      ...(wf != null ? { weldReduction: wf } : {}),
      ...(yf != null ? { y: yf } : {}),
      corrosionMm: baseSettings.corrosionMm ?? 0,
      millTolerancePct: baseSettings.millTolerance ?? 0,
    };
    return engine.runSolver(sid, { geometry, project: { frameSettings: baseSettings, cases, combinations, stressBasis } }, { assets: { componentRows } });
  }
  return engine.runSolver(sid, { geometry, settings: baseSettings }, { assets: { componentRows } });
}

/** Run isolated 3D solver inside worker or tests without touching src/engine/. */
export function runIsoSolver(doc, mode = 'AUTO', solverConfig = {}, { componentRows = [] } = {}) {
  const readiness = evaluateIsoReadiness(doc, mode, solverConfig);
  if (!readiness.ready) {
    return {
      ok: false,
      solverId: readiness.resolvedSolverId,
      status: 'MISSING_DATA',
      warnings: readiness.blockers,
      readiness,
      results: null,
    };
  }

  const engine = createIso3dEngine();
  const { resolvedSolverId: sid, geometry, baseSettings, checklist } = readiness;
  const limits=new Set(geometry.segments.filter(s=>!s.meta.rigid).map(s=>s.meta.allowableMPa));
  const metaAllow = limits.size===1?Number([...limits][0]):undefined;
  const allow = Number(solverConfig.allowableMPa) > 0 ? Number(solverConfig.allowableMPa)
    : Number.isFinite(metaAllow) && metaAllow > 0 ? metaAllow : undefined;
  const pipe0 = geometry.segments.find((s) => s.type === 'PIPE') ?? geometry.segments[0];

  const replay = mode === 'spatial-frame-3d' && solverConfig.spatialPath === 'REPLAY';
  const useCases = replay || mode === 'ISO_CASES' || mode === 'AUTO' && sid === 'piping-load-cases';
  const basis = useCases ? isoContactBasis(replay?'AUTO':mode,solverConfig) : sid === 'contact-history' ? 'HISTORY' : 'STATIC';
  const out = useCases
    ? runIsoCaseSuite(engine,doc,geometry,{...baseSettings,requireContactEquilibrium:true},componentRows,{contactHistory:basis==='HISTORY'})
    : runSingleIsoEngine(engine, sid, geometry, baseSettings, solverConfig, allow, pipe0, componentRows);
  const contactFailure = describeContactFailure(out,baseSettings,{loadStep:'STATIC'});
  const companionChecks = {};
  if (mode === 'AUTO' || replay) {
    if (sid !== 'straight-pipe-pressure-design' && (checklist.pressureOk || Number(solverConfig.pressureMPa) > 0)) {
      companionChecks.pressure = runSingleIsoEngine(engine, 'straight-pipe-pressure-design', geometry, baseSettings, solverConfig, allow, pipe0, componentRows);
    }
    const operating = out.results?.cases?.OPE1;
    if (operating?.frame?.results?.contactConverged && checklist.massOk) {
      const operatingSettings = operating.effectiveSettings;
      const modal = baseSettings.contacts?.length
        ? frozenSupportSettings(geometry, operatingSettings, operating.frame) : { settings: operatingSettings, usable:true, warnings:[] };
      companionChecks.modal = modal.usable ? {
        ...runSingleIsoEngine(engine, 'modal-frame-3d', geometry, modal.settings, solverConfig, allow, pipe0, componentRows),
        operatingBasis: 'OPE1', checkWarnings: modal.warnings,
      } : { status: 'UNAVAILABLE', checkWarnings: modal.warnings };
    } else {
      companionChecks.modal = { status: 'UNAVAILABLE', checkWarnings: ['Modal check requires a converged operating frame and a mass basis.'] };
    }
  }

  return {
    ok: true,
    solverId: sid,
    requestedMode: mode,
    allowableMPa: mode === 'AUTO' || replay ? baseSettings.allowableMPa ?? null : allow ?? null,
    status: contactFailure ? 'UNAVAILABLE' : out.status,
    warnings: [...readiness.warnings, ...(out.warnings ?? [])],
    readiness,
    raw: out,
    ...(checklist.contactsCount ? {contactSolve:{basis,friction:baseSettings.contactFriction!==false},
      ...(['piping-load-cases','spatial-frame-3d','contact-history'].includes(sid)
        ? {contactAnalysis:summarizeIsoContactRun(doc,geometry,baseSettings,out,basis,contactFailure)} : {})} : {}),
    ...(contactFailure ? {contactFailure} : {}),
    ...(Object.keys(companionChecks).length ? { companionChecks } : {}),
  };
}

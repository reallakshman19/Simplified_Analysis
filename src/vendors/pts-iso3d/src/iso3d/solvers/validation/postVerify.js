import { createDiagnostic, SEVERITY } from './ruleEngine.js';

export function verifyEquilibrium({ globalEquilibrium, freeResidualMax, totalLoadScale = 1, relTol = 1e-4 } = {}) {
  const diags = [];
  if (!Array.isArray(globalEquilibrium) || globalEquilibrium.length !== 6
      || !globalEquilibrium.every(Number.isFinite) || !Number.isFinite(freeResidualMax)
      || freeResidualMax < 0 || !Number.isFinite(totalLoadScale) || totalLoadScale <= 0) {
    return { passed: false, freeRel: null, forceBalanceN: null, momentBalanceNmm: null,
      diagnostics: [createDiagnostic({ code: 'POST_RESIDUAL_INVALID', severity: SEVERITY.ERROR,
        message: 'Equilibrium verification requires six finite components and a finite residual/load scale.' })] };
  }
  const scale = Math.max(1, totalLoadScale);
  const fNorm = Math.max(...globalEquilibrium.slice(0, 3).map(Math.abs), 0);
  const mNorm = Math.max(...globalEquilibrium.slice(3, 6).map(Math.abs), 0);
  const freeRel = freeResidualMax / scale;
  const fRel = fNorm / scale;
  const mRel = mNorm / Math.max(1, scale * 1000);

  if (!Number.isFinite(freeRel) || freeRel > relTol) {
    diags.push(createDiagnostic({
      code: 'POST_FREE_RESIDUAL_HIGH',
      severity: SEVERITY.ERROR,
      message: `Free-DOF solver residual ${freeResidualMax.toExponential(2)} exceeds tolerance.`,
    }));
  }
  if (!Number.isFinite(fRel) || fRel > relTol || !Number.isFinite(mRel) || mRel > relTol * 10) {
    diags.push(createDiagnostic({
      code: 'POST_GLOBAL_EQUILIBRIUM_IMBALANCE',
      severity: SEVERITY.ERROR,
      message: `Global 6-DOF equilibrium imbalance F=${fNorm.toExponential(2)} N, M=${mNorm.toExponential(2)} N-mm.`,
    }));
  }
  return {
    passed: diags.length === 0,
    freeRel,
    forceBalanceN: fNorm,
    momentBalanceNmm: mNorm,
    diagnostics: diags,
  };
}

export function verifyStrainEnergy({ workDone = 0, loadScale = 1, tol = 1e-6 } = {}) {
  const limit = -tol * Math.max(1, Math.abs(loadScale));
  if (!Number.isFinite(workDone) || workDone < limit) {
    return {
      passed: false,
      workDone,
      diagnostics: [createDiagnostic({
        code: 'POST_NEGATIVE_STRAIN_ENERGY',
        severity: SEVERITY.ERROR,
        message: `Computed work ${workDone} < ${limit}; stiffness matrix may be indefinite or singular.`,
      })],
    };
  }
  return { passed: true, workDone, diagnostics: [] };
}

export function verifyLiftOffKkt({ reactionsBySiteId = {}, releasedSiteIds = [], twoWaySiteIds = [], clearanceBySiteId = {}, tolMm = 1e-6, tolN = 1e-3 } = {}) {
  const twoWay = new Set(twoWaySiteIds);
  const released = new Set(releasedSiteIds);
  const diags = [];
  for (const [siteId, r] of Object.entries(reactionsBySiteId)) {
    if (!Number.isFinite(r)) {
      diags.push(createDiagnostic({ code: 'POST_SUPPORT_REACTION_INVALID', severity: SEVERITY.ERROR, entityId: siteId, message: 'Support reaction is missing or non-finite.' }));
      continue;
    }
    if (twoWay.has(siteId)) continue;
    const gap=clearanceBySiteId[siteId];
    if (Number.isFinite(gap) && (gap < -tolMm || (!released.has(siteId) && Math.abs(gap)>tolMm))) diags.push(createDiagnostic({code:'POST_CONTACT_GAP_VIOLATION',severity:SEVERITY.ERROR,entityId:siteId,message:'Contact displacement is incompatible with bearing gap.'}));
    if (!released.has(siteId) && r < -tolN) {
      diags.push(createDiagnostic({
        code: 'POST_LIFTOFF_KKT_VIOLATION',
        severity: SEVERITY.ERROR,
        entityId: siteId,
        message: `One-way support ${siteId} shows downward pull reaction ${r.toFixed(2)} N.`,
      }));
    }
    if (released.has(siteId) && Math.abs(r) > tolN) {
      diags.push(createDiagnostic({
        code: 'POST_RELEASED_SUPPORT_NONZERO',
        severity: SEVERITY.ERROR,
        entityId: siteId,
        message: `Released support ${siteId} retains non-zero reaction ${r.toFixed(2)} N.`,
      }));
    }
  }
  return { passed: diags.length === 0, diagnostics: diags };
}

export const BUILTIN_POST_RULES = [
  {
    id: 'CHECK_FREE_RESIDUAL',
    stage: 'POST_VERIFY',
    description: 'Audit free-DOF equilibrium residual after solve.',
    check: (ctx) => verifyEquilibrium({
      globalEquilibrium: ctx?.result?.globalEquilibrium,
      freeResidualMax: ctx?.result?.freeResidualMax,
      totalLoadScale: ctx?.loadScale ?? Math.max(1, ctx?.result?.totalMassKg ? ctx.result.totalMassKg * 9.81 : 1000),
    }).diagnostics,
  },
  {
    id: 'CHECK_STRAIN_ENERGY_PSD',
    stage: 'POST_VERIFY',
    description: 'Verify positive external work done on unconstrained stiffness.',
    check: (ctx) => (ctx?.workDone === undefined ? [] : verifyStrainEnergy({ workDone: ctx.workDone, loadScale: ctx?.loadScale }).diagnostics),
  },
  {
    id: 'CHECK_LIFTOFF_KKT',
    stage: 'POST_VERIFY',
    description: 'Verify unilateral rest-support complementarity (no pull-down on one-way supports).',
    check: (ctx) => verifyLiftOffKkt(ctx?.liftoff ?? {}).diagnostics,
  },
];

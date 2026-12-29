/**
 * Heavy 3D Calc tasks, loaded only when first run (step S1b of
 * docs/PLAN_3D_ONE_TAB_2026-12-10.md). The worker (methodWorker.js) and the inline path
 * (Node, or a browser without workers) use this same table, so both give the same result.
 * Input and result must be plain data: they cross into the worker by structured clone.
 */
export const TASKS = Object.freeze({
  'pts-compound-contact-reference':async()=>{const {runCompoundContactReference}=await import('../../core/ptsIso3d/ptsCompoundContactReference.js');return runCompoundContactReference;},
  'pts-reviewed-source-bend-cases':async()=>{const {runReviewedSourceBendCases}=await import('./ptsReviewedSourceBend.js');return runReviewedSourceBendCases;},
  'native-pts-local-solid-screen':async()=>{const {runReviewedNativeLocalSolidWorker}=await import('./ptsNativeLocalSolidReview.js');return runReviewedNativeLocalSolidWorker;},
  'native-pts-project-cases':async()=>{const {runNativeGuideWorker}=await import('./ptsNativeGuideCases.js');return runNativeGuideWorker;},
  'pts-reviewed-source-friction-history':async()=>{const {runReviewedSourceFrictionWorker}=await import('./ptsReviewedSourceFriction.js');return runReviewedSourceFrictionWorker;},
  'pts-industrial-rack-reference':async()=>{const {runIndustrialRackReferenceWorker}=await import('./ptsIndustrialRackReference.js');return runIndustrialRackReferenceWorker;},
  'native-pts-rigid-local-solid-screen':async()=>{const {runReviewedRigidLocalSolidWorker}=await import('./ptsNativeRigidLocalSolid.js');return runReviewedRigidLocalSolidWorker;},
  'native-explicit-rigid-named-cases':async()=>{const {runNativeRigidNamedCaseWorker}=await import('./ptsNativeRigidNamedCases.js');return runNativeRigidNamedCaseWorker;},
  'native-explicit-rigid-mass':async()=>{const {runNativeRigidMassWorker}=await import('./ptsNativeRigidMass.js');return runNativeRigidMassWorker;},
  'native-source-guide-cases':async()=>{const {runNativeGuideWorker}=await import('./ptsNativeGuideCases.js');return runNativeGuideWorker;},
  // Explicit isolated migration diagnostic; never selected by native method defaults.
  'pts-iso-physical-component-diagnostic': async () => {
    const {runPtsPhysicalComponents}=await import('../../core/ptsIso3d/ptsPhysicalComponents.js');
    return runPtsPhysicalComponents;
  },
  'pts-iso-native-physical-arc-diagnostic': async () => {
    const {runPtsPhysicalArc}=await import('../../core/ptsIso3d/ptsIsoPhysicalArc.js');
    return runPtsPhysicalArc;
  },
  'pts-iso-case-coverage-diagnostic': async () => {
    const {runPtsIsoLoadCaseDiagnostic}=await import('../../core/ptsIso3d/ptsIsoLoadCaseDiagnostic.js');
    return runPtsIsoLoadCaseDiagnostic;
  },
  'pts-iso-dynamic-diagnostic': async () => {
    const {runPtsIsoDynamicDiagnostic}=await import('../../core/ptsIso3d/ptsIsoDynamicDiagnostic.js');
    return runPtsIsoDynamicDiagnostic;
  },
  'pts-iso-solver-diagnostic': async () => {
    const {runPtsIsoDiagnostic}=await import('../../core/ptsIso3d/ptsIso3dApi.js');
    return runPtsIsoDiagnostic;
  },
  'sa-authored-cyclic-reference':async()=>{const {runAuthoredCyclicReference}=await import('../rust/cyclicReference.js');return runAuthoredCyclicReference;},
  'rust-v13-cold-reference': async () => {
    const {runColdReference}=await import('../rust/runColdReference.js');
    return runColdReference;
  },
  'pcd-caepipe-problem-2-benchmark': async () => {
    const [{ runCaepipeProblem2Benchmark }, { PCD_UPSTREAM }] = await Promise.all([
      import('../benchmarks/caepipeProblem2Benchmark.js'), import('../../core/pcd/pcdApi.js'),
    ]);
    return () => ({ ...runCaepipeProblem2Benchmark(), pcdCommit: PCD_UPSTREAM.commit });
  },
  'pcd-caesar-tutorial-b-benchmark': async () => {
    const [{ runCaesarTutorialBBenchmark }, { PCD_UPSTREAM }] = await Promise.all([
      import('../benchmarks/caesarTutorialBBenchmark.js'), import('../../core/pcd/pcdApi.js'),
    ]);
    return () => ({ ...runCaesarTutorialBBenchmark(), pcdCommit: PCD_UPSTREAM.commit });
  },
  'pcd-caesar-tutorial-a-benchmark': async () => {
    const [{ runCaesarTutorialABenchmark }, { PCD_UPSTREAM }] = await Promise.all([
      import('../benchmarks/caesarTutorialABenchmark.js'), import('../../core/pcd/pcdApi.js'),
    ]);
    return () => ({ ...runCaesarTutorialABenchmark(), pcdCommit: PCD_UPSTREAM.commit });
  },
  'pcd-s301-benchmark': async () => {
    const [{ runS301Benchmark }, { PCD_UPSTREAM }] = await Promise.all([
      import('../benchmarks/s301Benchmark.js'), import('../../core/pcd/pcdApi.js'),
    ]);
    return () => ({ ...runS301Benchmark(), pcdCommit: PCD_UPSTREAM.commit });
  },
  'pcd-s302-benchmark': async () => {
    const [{ runS302Benchmark }, { PCD_UPSTREAM }] = await Promise.all([
      import('../benchmarks/s302Benchmark.js'), import('../../core/pcd/pcdApi.js'),
    ]);
    return () => ({ ...runS302Benchmark(), pcdCommit: PCD_UPSTREAM.commit });
  },
  'bm3-accdb-source-case': async () => {
    const {runBm3SourceCaseReport}=await import('../solvers/bm3NativeCase.js');
    return runBm3SourceCaseReport;
  },
  'support-loads': async () => {
    const { solveSupportLoads } = await import('../solvers/supportLoadMethods.js');
    return ({ model, options }) => solveSupportLoads(model, options);
  },
  // Frame (PCD), step S3: loads the PCD copy inside the worker only.
  'pcd-frame-support-loads': async () => {
    const [{ withWeightDefaults }, { solvePcdFrameSupportLoads }] = await Promise.all([
      import('../solvers/supportLoadMethods.js'), import('../solvers/pcdFrameSupportLoads.js'),
    ]);
    return ({ model, options }) => withWeightDefaults((m, verticalAxis) => solvePcdFrameSupportLoads(m, { verticalAxis }), model, options);
  },
  // Load cases (PCD) with contact and friction, step S6a: support loads (SUS) and every case.
  'pcd-load-case-support-loads': async () => {
    const [{ withWeightDefaults }, { solveLoadCaseSupportLoads }] = await Promise.all([
      import('../solvers/supportLoadMethods.js'), import('../solvers/loadCaseSupportLoads.js'),
    ]);
    return async ({ model, options }) => {
      let weightedModel = model;
      const cases = { ...options.cases, ...(options.flange ? { flangeIds: options.flange.ids } : {}), ...(options.equipment ? { equipment: options.equipment } : {}) };
      const rawLoads = withWeightDefaults((m, verticalAxis) => {
        weightedModel = m;
        return solveLoadCaseSupportLoads(m, { verticalAxis, cases });
      }, model, {...options,respectPtsSourceBodies:cases.useMemberProcess===true});
      const { equipmentLoads, ...loadCases } = rawLoads.loadCases;
      const loads = equipmentLoads ? { ...rawLoads, loadCases, equipmentLoads } : rawLoads;
      if (!options.flange) return loads;
      const { ids: _ids, ...flange } = options.flange;
      try {
        const { solveFlangeChecks } = await import('../flanges/solveFlangeChecks.js');
        return { ...loads, flangeChecks: await solveFlangeChecks(weightedModel, { ...flange, pressure_MPa: cases.pressure_MPa, loadCaseRun: loads.loadCases }) };
      } catch (error) {
        return { ...loads, flangeChecks: { status: 'UNDEFINED', rows: [], basis: flange.settings?.basis, message: `the flange check failed (${error.message}).` } };
      }
    };
  },
  // Flexibility (PCD), step S7: the same cases by PCD's force method; rests hold both ways.
  'pcd-flex-support-loads': async () => {
    const [{ withWeightDefaults }, { solveLoadCaseSupportLoads }] = await Promise.all([
      import('../solvers/supportLoadMethods.js'), import('../solvers/loadCaseSupportLoads.js'),
    ]);
    return ({ model, options }) => withWeightDefaults((m, verticalAxis) => solveLoadCaseSupportLoads(m, { verticalAxis, cases: options.cases, solver: 'FLEXIBILITY' }), model, {...options,respectPtsSourceBodies:options.cases?.useMemberProcess===true});
  },
  // Nozzle loads from Flexibility (PCD) OPE, step S7 (no consistency run: loads only).
  'pcd-flex-nozzle-loads': async () => {
    const [{ applyWeightDefaults }, { solvePcdFlexibility }] = await Promise.all([
      import('../solvers/weightDefaults.js'), import('../solvers/pcdFlexibility.js'),
    ]);
    return ({ model, options: { weightDefaults, ...options } }) => solvePcdFlexibility(weightDefaults?.enabled ? applyWeightDefaults(model, {...weightDefaults,respectPtsSourceBodies:options.useMemberProcess===true}).model : model, { ...options, occasional: null, compare: false });
  },
  // Flange check, step S8a: forces from the chosen PCD solver, G and rating from PCD's rows.
  'pcd-flange-check': async () => {
    const [{ applyWeightDefaults }, { solveFlangeChecks }] = await Promise.all([
      import('../solvers/weightDefaults.js'), import('../flanges/solveFlangeChecks.js'),
    ]);
    return ({ model, options: { weightDefaults, ...options } }) => solveFlangeChecks(weightDefaults?.enabled ? applyWeightDefaults(model, weightDefaults).model : model, options);
  },
  // Modes (PCD), step S10: on Run only; same weight defaults as support loads.
  'pcd-modes': async () => {
    const [{ applyWeightDefaults }, { solvePcdModes }] = await Promise.all([
      import('../solvers/weightDefaults.js'), import('../solvers/pcdModal.js'),
    ]);
    return ({ model, options: { weightDefaults, ...options } }) => solvePcdModes(weightDefaults?.enabled ? applyWeightDefaults(model, weightDefaults).model : model, options);
  },
  // Nozzle loads from the load cases' OPE (rests lift off, friction), step S6a.
  'pcd-load-case-nozzle-loads': async () => {
    const [{ applyWeightDefaults }, { solvePcdLoadCases }] = await Promise.all([
      import('../solvers/weightDefaults.js'), import('../solvers/pcdLoadCases.js'),
    ]);
    return ({ model, options: { weightDefaults, ...options } }) => solvePcdLoadCases(weightDefaults?.enabled ? applyWeightDefaults(model, {...weightDefaults,respectPtsSourceBodies:options.useMemberProcess===true}).model : model, { ...options, occasional: null });
  },
  // Nozzle loads from the PCD frame (weight + heat), step S3b; same weight defaults as support loads.
  'pcd-nozzle-frame-loads': async () => {
    const [{ applyWeightDefaults }, { solveNozzleFrameLoads }] = await Promise.all([
      import('../solvers/weightDefaults.js'), import('../solvers/nozzleFrameLoads.js'),
    ]);
    return ({ model, options: { weightDefaults, ...options } }) => solveNozzleFrameLoads(weightDefaults?.enabled ? applyWeightDefaults(model, weightDefaults).model : model, options);
  },
});

export async function runTaskInline(task, input) {
  const load = TASKS[task];
  if (!load) throw new Error(`Unknown 3D Calc task "${task}".`);
  const run = await load();
  return run(input);
}

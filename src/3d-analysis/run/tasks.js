/**
 * Heavy 3D Calc tasks, loaded only when first run (step S1b of
 * docs/PLAN_3D_ONE_TAB_2026-12-10.md). The worker (methodWorker.js) and the inline path
 * (Node, or a browser without workers) use this same table, so both give the same result.
 * Input and result must be plain data: they cross into the worker by structured clone.
 */
export const TASKS = Object.freeze({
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
    return ({ model, options }) => withWeightDefaults((m, verticalAxis) => solveLoadCaseSupportLoads(m, { verticalAxis, cases: options.cases }), model, options);
  },
  // Flexibility (PCD), step S7: the same cases by PCD's force method; rests hold both ways.
  'pcd-flex-support-loads': async () => {
    const [{ withWeightDefaults }, { solveLoadCaseSupportLoads }] = await Promise.all([
      import('../solvers/supportLoadMethods.js'), import('../solvers/loadCaseSupportLoads.js'),
    ]);
    return ({ model, options }) => withWeightDefaults((m, verticalAxis) => solveLoadCaseSupportLoads(m, { verticalAxis, cases: options.cases, solver: 'FLEXIBILITY' }), model, options);
  },
  // Nozzle loads from Flexibility (PCD) OPE, step S7 (no consistency run: loads only).
  'pcd-flex-nozzle-loads': async () => {
    const [{ applyWeightDefaults }, { solvePcdFlexibility }] = await Promise.all([
      import('../solvers/weightDefaults.js'), import('../solvers/pcdFlexibility.js'),
    ]);
    return ({ model, options: { weightDefaults, ...options } }) => solvePcdFlexibility(weightDefaults?.enabled ? applyWeightDefaults(model, weightDefaults).model : model, { ...options, occasional: null, compare: false });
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
    return ({ model, options: { weightDefaults, ...options } }) => solvePcdLoadCases(weightDefaults?.enabled ? applyWeightDefaults(model, weightDefaults).model : model, { ...options, occasional: null });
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

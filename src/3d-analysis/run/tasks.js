/**
 * Heavy 3D Calc tasks, loaded only when first run (step S1b of
 * docs/PLAN_3D_ONE_TAB_2026-12-10.md). The worker (methodWorker.js) and the inline path
 * (Node, or a browser without workers) use this same table, so both give the same result.
 * Input and result must be plain data: they cross into the worker by structured clone.
 */
export const TASKS = Object.freeze({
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
});

export async function runTaskInline(task, input) {
  const load = TASKS[task];
  if (!load) throw new Error(`Unknown 3D Calc task "${task}".`);
  const run = await load();
  return run(input);
}

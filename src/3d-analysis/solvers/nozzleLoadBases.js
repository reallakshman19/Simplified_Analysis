/**
 * Where the nozzle check takes its loads (step S3b of docs/PLAN_3D_ONE_TAB_2026-12-10.md).
 * Kept apart from nozzleFrameLoads.js so the main thread never loads the PCD copy.
 */
export const NOZZLE_LOAD_BASES = Object.freeze([
  { id: 'FRAME_PCD', label: 'Frame (PCD): weight + heat', background: true, note: 'One PCD frame solve of weight + heat + anchor movement, same E, alpha and deltaT as per leg. Signed loads; runs in the background.' },
  { id: 'LOAD_CASES_PCD', label: 'Load cases (PCD): OPE, rests lift off', background: true, note: 'The OPE case of Load cases (PCD): weight + heat + anchor movement, with rests that push up only and friction from the support editor. Signed loads; runs in the background.' },
  { id: 'FLEX_PCD', label: 'Flexibility (PCD): OPE, force method', background: true, note: 'The OPE case of Flexibility (PCD): weight + heat + anchor movement by PCD\'s force method; rests hold both ways (no lift-off, no friction). Signed loads; runs in the background.' },
  { id: 'METHOD', label: 'Calc method (heat only)', note: 'Loads from the chosen calc method: per leg or lumped route, heat only, magnitudes. A screening value; it can read low at a nozzle.' },
]);
// Owner, 2026-12-10: the frame is the default nozzle basis (per leg read low on the mocks, PR #31).
export const DEFAULT_NOZZLE_LOAD_BASIS = 'FRAME_PCD';
export const isNozzleLoadBasis = (id) => NOZZLE_LOAD_BASES.some((b) => b.id === id);
/** The worker task (run/tasks.js) behind a background basis. */
export const NOZZLE_BASIS_TASKS = Object.freeze({ FRAME_PCD: 'pcd-nozzle-frame-loads', LOAD_CASES_PCD: 'pcd-load-case-nozzle-loads', FLEX_PCD: 'pcd-flex-nozzle-loads' });

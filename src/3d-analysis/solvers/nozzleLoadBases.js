/**
 * Where the nozzle check takes its loads (step S3b of docs/PLAN_3D_ONE_TAB_2026-12-10.md).
 * Kept apart from nozzleFrameLoads.js so the main thread never loads the PCD copy.
 */
export const NOZZLE_LOAD_BASES = Object.freeze([
  { id: 'FRAME_PCD', label: 'Frame (PCD): weight + heat', background: true, note: 'One PCD frame solve of weight + heat + anchor movement, same E, alpha and deltaT as per leg. Signed loads; runs in the background.' },
  { id: 'METHOD', label: 'Calc method (heat only)', note: 'Loads from the chosen calc method: per leg or lumped route, heat only, magnitudes. A screening value; it can read low at a nozzle.' },
]);
// Owner, 2026-12-10: the frame is the default nozzle basis (per leg read low on the mocks, PR #31).
export const DEFAULT_NOZZLE_LOAD_BASIS = 'FRAME_PCD';
export const isNozzleLoadBasis = (id) => NOZZLE_LOAD_BASES.some((b) => b.id === id);

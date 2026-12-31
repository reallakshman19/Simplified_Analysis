import { solveCanonicalFlexibility, solveFlexibilityCases } from './engine/flexibility/canonicalProject.js';
import { solveFlexibility } from './engine/flexibility/solveFlexibility.js';
import { solveStressProjectKernel } from './engine/frame/stressProject.js';
import { solveContactHistoryKernel } from './engine/frame/contactHistory.js';
import { solvePipingLoadCasesKernel } from './engine/frame/loadCases.js';
import { straightPipePressureDesign, pressureMembrane } from './engine/props/pressureDesign.js';
import { solveSpatialFrameKernel } from './engine/frame/solveSpatialFrame.js';
import { solveSimplified2DKernel } from './engine/screening/simplified2d.js';
import { solveGc3dKernel } from './engine/screening/gc3d.js';
import { solveBranchScreeningKernel } from './engine/screening/branchScreening.js';
import { solveEquipmentProjectKernel } from './engine/equipment/equipmentProject.js';
import { graphToCanonicalGeometry } from './engine/adapters/graphToCanonical.js';
import { createDefaultValidator } from './validation/index.js';
import { createSolverRegistry } from './engine/registry.js';
import { createEngineRunner } from './engine/pipeline.js';

export const ISO3D_SOLVER_IDS = Object.freeze([
  'spatial-frame-3d',
  'piping-load-cases',
  'gc3d-cantilever',
  'branch-screening',
  'physical-flexibility-cases',
  'physical-flexibility-3d',
  'piping-stress-project',
  'contact-history',
  'modal-frame-3d',
  'response-spectrum-3d',
  'straight-pipe-pressure-design',
  'equipment-loads',
  'simplified-2d',
]);

/** Register the isolated 13-solver suite owned exclusively by 3D Iso Draw. */
export function registerIso3dSolvers(registry) {
  const rowsOf = (src, opts) => src ?? opts?.assets?.componentRows ?? [];
  registry.registerSolvers([
    { id: 'physical-flexibility-cases', domain: 'PIPING', engineeringLevel: 'LINEAR_ELASTIC_FRAME', description: 'Physical-component static load cases (non-FEA)', solve: (ctx, opts) => solveFlexibilityCases({ ...ctx, baseSettings: { ...ctx.baseSettings, componentRows: rowsOf(ctx.baseSettings?.componentRows, opts) } }) },
    { id: 'physical-flexibility-3d', domain: 'PIPING', engineeringLevel: 'LINEAR_ELASTIC_FRAME', description: 'Physical-component force/flexibility (non-FEA)', unitContract: { length: 'mm', force: 'N', moment: 'Nmm', stress: 'MPa' }, solve: (ctx) => (ctx.geometry ? solveCanonicalFlexibility(ctx.geometry, ctx.settings) : solveFlexibility(ctx.project ?? ctx, ctx.options)) },
    { id: 'spatial-frame-3d', domain: 'STRUCTURAL_3D', engineeringLevel: 'LINEAR_ELASTIC_FRAME', preRules: ['REQUIRE_UNITS_MM', 'FINITE_NODES_SEGMENTS'], postRules: ['CHECK_FREE_RESIDUAL', 'CHECK_STRAIN_ENERGY_PSD'], inputProjector: (i, opts) => ({ geometry: graphToCanonicalGeometry(i.geometry ?? i, { assets: opts?.assets }), settings: i.settings || {} }), solve: (ctx, opts) => solveSpatialFrameKernel(ctx.geometry, { ...ctx.settings, componentRows: rowsOf(ctx.settings.componentRows, opts) }) },
    { id: 'modal-frame-3d', domain: 'STRUCTURAL_3D', engineeringLevel: 'LINEAR_ELASTIC_FRAME', inputProjector: (i, opts) => ({ geometry: graphToCanonicalGeometry(i.geometry ?? i, { assets: opts?.assets }), settings: i.settings ?? {} }), solve: (ctx, opts) => { const frame = solveSpatialFrameKernel(ctx.geometry, { ...ctx.settings, modalAnalysis: ctx.settings.modalAnalysis ?? true, componentRows: rowsOf(ctx.settings.componentRows, opts) }); return { ...frame, methodId: 'LINEARIZED_FRAME_MODES', status: frame.status === 'PARTIAL' ? 'PARTIAL' : frame.results.modal?.status ?? 'PARTIAL', warnings: [...frame.warnings, ...(frame.results.modal?.warnings ?? [])] }; } },
    { id: 'response-spectrum-3d', domain: 'STRUCTURAL_3D', engineeringLevel: 'LINEAR_ELASTIC_FRAME', inputProjector: (i, opts) => ({ geometry: graphToCanonicalGeometry(i.geometry ?? i, { assets: opts?.assets }), settings: i.settings ?? {} }), solve: (ctx, opts) => { const frame = solveSpatialFrameKernel(ctx.geometry, { ...ctx.settings, modalAnalysis: ctx.settings.modalAnalysis ?? true, componentRows: rowsOf(ctx.settings.componentRows, opts) }); return { ...frame, methodId: 'DIRECTIONAL_RESPONSE_SPECTRUM', status: frame.status === 'PARTIAL' ? 'PARTIAL' : frame.results.spectrum?.status ?? 'PARTIAL', warnings: [...frame.warnings, ...(frame.results.spectrum?.warnings ?? [])] }; } },
    { id: 'contact-history', domain: 'STRUCTURAL_3D', engineeringLevel: 'LINEAR_ELASTIC_FRAME', inputProjector: (i, opts) => ({ ...i, geometry: graphToCanonicalGeometry(i.geometry ?? i, { assets: opts?.assets }) }), solve: (ctx, opts) => solveContactHistoryKernel({ ...ctx, baseSettings: { ...ctx.baseSettings, componentRows: rowsOf(ctx.baseSettings?.componentRows, opts) } }) },
    { id: 'piping-load-cases', domain: 'PIPING', engineeringLevel: 'SCREENING', inputProjector: (i, opts) => ({ ...i, geometry: graphToCanonicalGeometry(i.geometry ?? i, { assets: opts?.assets }) }), solve: (ctx, opts) => solvePipingLoadCasesKernel({ ...ctx, baseSettings: { ...ctx.baseSettings, componentRows: rowsOf(ctx.baseSettings?.componentRows, opts) } }, opts?.contactCaseFrames) },
    { id: 'straight-pipe-pressure-design', domain: 'PRESSURE', engineeringLevel: 'SCREENING', solve: (ctx) => { const r = straightPipePressureDesign(ctx); return { methodId: 'STRAIGHT_PIPE_PRESSURE_DESIGN', status: r.status, results: r, warnings: r.warnings ?? [] }; } },
    { id: 'gc3d-cantilever', domain: 'SCREENING_3D', engineeringLevel: 'SCREENING', solve: (ctx) => solveGc3dKernel(ctx) },
    { id: 'branch-screening', domain: 'SCREENING_3D', engineeringLevel: 'SCREENING', solve: (ctx) => solveBranchScreeningKernel(ctx) },
    { id: 'simplified-2d', domain: 'SCREENING_2D', engineeringLevel: 'SCREENING', solve: (ctx, opts) => solveSimplified2DKernel({ ...ctx.geometry ?? ctx, settings: { ...ctx.settings, componentRows: rowsOf(ctx.settings?.componentRows, opts) } }, ctx.params || ctx.settings) },
    { id: 'piping-stress-project', domain: 'PIPING_STRESS', engineeringLevel: 'SCREENING', solve: (ctx, opts) => { const p = ctx.project ?? ctx; return solveStressProjectKernel({ geometry: graphToCanonicalGeometry(ctx.geometry, { assets: opts?.assets ?? ctx.assets }), project: { ...p, frameSettings: { ...p.frameSettings, componentRows: rowsOf(p.frameSettings?.componentRows, opts ?? ctx) } } }); } },
    { id: 'equipment-loads', domain: 'EQUIPMENT', engineeringLevel: 'SCREENING', solve: (ctx, opts) => solveEquipmentProjectKernel({ geometry: graphToCanonicalGeometry(ctx.geometry, { assets: opts?.assets }), project: ctx.project ?? ctx, assets: opts?.assets ?? ctx.assets }) },
  ]);
  return registry;
}

/** Instantiate an isolated solver engine for 3D Iso Draw with zero link to main solvers. */
export function createIso3dEngine({ validator = createDefaultValidator() } = {}) {
  const registry = registerIso3dSolvers(createSolverRegistry());
  const { runSolver } = createEngineRunner(registry, validator);
  return { registry, validator, runSolver };
}

export { straightPipePressureDesign, pressureMembrane };

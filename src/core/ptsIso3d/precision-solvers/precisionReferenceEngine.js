import {solveSpatialFrameKernel} from './engine/frame/solveSpatialFrame.js';
import {solveContactHistoryKernel} from './engine/frame/contactHistory.js';
import {graphToCanonicalGeometry} from '../../../vendors/pts-iso3d/src/iso3d/solvers/engine/adapters/graphToCanonical.js';
import {createDefaultValidator} from '../../../vendors/pts-iso3d/src/iso3d/solvers/validation/index.js';
import {createSolverRegistry} from '../../../vendors/pts-iso3d/src/iso3d/solvers/engine/registry.js';
import {createEngineRunner} from '../../../vendors/pts-iso3d/src/iso3d/solvers/engine/pipeline.js';
export const PRECISION_REFERENCE_VERSION='precision-cold-reference-v2';
export function createPrecisionReferenceEngine({validator=createDefaultValidator()}={}){
 const rowsOf=(src,opts)=>src??opts?.assets?.componentRows??[];
 const registry=createSolverRegistry();registry.registerSolvers([
{ id: 'spatial-frame-3d', domain: 'STRUCTURAL_3D', engineeringLevel: 'LINEAR_ELASTIC_FRAME', preRules: ['REQUIRE_UNITS_MM', 'FINITE_NODES_SEGMENTS'], postRules: ['CHECK_FREE_RESIDUAL', 'CHECK_STRAIN_ENERGY_PSD'], inputProjector: (i, opts) => ({ geometry: graphToCanonicalGeometry(i.geometry ?? i, { assets: opts?.assets }), settings: i.settings || {} }), solve: (ctx, opts) => solveSpatialFrameKernel(ctx.geometry, { ...ctx.settings, componentRows: rowsOf(ctx.settings.componentRows, opts) }) },
{ id: 'contact-history', domain: 'STRUCTURAL_3D', engineeringLevel: 'LINEAR_ELASTIC_FRAME', inputProjector: (i, opts) => ({ ...i, geometry: graphToCanonicalGeometry(i.geometry ?? i, { assets: opts?.assets }) }), solve: (ctx, opts) => solveContactHistoryKernel({ ...ctx, baseSettings: { ...ctx.baseSettings, componentRows: rowsOf(ctx.baseSettings?.componentRows, opts) } }) },
 ]);const {runSolver}=createEngineRunner(registry,validator);return {registry,validator,runSolver};
}

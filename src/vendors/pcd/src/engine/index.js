import {solveCanonicalFlexibility,solveFlexibilityCases} from './flexibility/canonicalProject.js';
import {solveFlexibility} from './flexibility/solveFlexibility.js';
import {solveStressProjectKernel} from './frame/stressProject.js';
import {solveContactHistoryKernel} from './frame/contactHistory.js';
import { resolveComponentMass } from './props/componentMass.js';
import { solvePipingLoadCasesKernel } from './frame/loadCases.js';
import { straightPipePressureDesign,pressureMembrane } from './props/pressureDesign.js';
import { createDefaultValidator } from '../validation/index.js';
import { createSolverRegistry } from './registry.js';
import { createEngineRunner } from './pipeline.js';
import { graphToCanonicalGeometry } from './adapters/graphToCanonical.js';
import { projectRackLineToCanonical } from './adapters/rackToCanonical.js';
import { solveSpatialFrameKernel } from './frame/solveSpatialFrame.js';
import { calcCantileverEndLoad, calcGuidedCantileverThermal, calcSimpleSpanDistributedLoad, calcSimpleSpanPointLoad } from './screening/math2d.js';
import { solveSimplified2DKernel } from './screening/simplified2d.js';
import { solveGc3dKernel } from './screening/gc3d.js';
import { solveBranchScreeningKernel } from './screening/branchScreening.js';
import { solveContinuousSpanKernel } from './screening/continuousSpan.js';
import { solvePipeRackKernel, solveRackLoopOrderKernel } from './rack/loopOrder.js';
import { solveRackLayoutKernel } from './rack/rackLayout.js';
import { applySmartTierFixToLines, calculateRackPipeSpacing } from './rack/spacing.js';
import { solveRackProjectKernel } from './rack/rackProject.js';
import { solveEquipmentProjectKernel } from './equipment/equipmentProject.js';
import { resolveMaterialThermalProps } from './props/materialProps.js';
import { resolveCatalogFlange, resolveCatalogPipe, resolveFlangePressureBasis } from './props/catalogBridge.js';
import { circularSection } from './props/sectionProps.js';

export function registerBuiltinSolvers(registry) {
  registry.registerSolvers([
    {id:'physical-flexibility-cases',domain:'PIPING',engineeringLevel:'LINEAR_ELASTIC_FRAME',description:'Physical-component static load cases (non-FEA)',solve:(ctx,opts)=>solveFlexibilityCases({...ctx,baseSettings:{...ctx.baseSettings,componentRows:ctx.baseSettings?.componentRows??opts?.assets?.componentRows??[]}})},
    {id:'physical-flexibility-3d',domain:'PIPING',engineeringLevel:'LINEAR_ELASTIC_FRAME',description:'Physical-component force/flexibility (non-FEA)',unitContract:{length:'mm',force:'N',moment:'Nmm',stress:'MPa'},solve:ctx=>ctx.geometry?solveCanonicalFlexibility(ctx.geometry,ctx.settings):solveFlexibility(ctx.project??ctx,ctx.options)},
    { id: 'spatial-frame-3d', domain: 'STRUCTURAL_3D', engineeringLevel: 'LINEAR_ELASTIC_FRAME', preRules: ['REQUIRE_UNITS_MM', 'FINITE_NODES_SEGMENTS'], postRules: ['CHECK_FREE_RESIDUAL', 'CHECK_STRAIN_ENERGY_PSD'], inputProjector: (i,opts) => ({ geometry: graphToCanonicalGeometry(i.geometry ?? i,{assets:opts?.assets}), settings: i.settings || {} }), solve: (ctx,opts) => solveSpatialFrameKernel(ctx.geometry,{...ctx.settings,componentRows:ctx.settings.componentRows??opts?.assets?.componentRows??[]}) },
    { id:'modal-frame-3d',domain:'STRUCTURAL_3D',engineeringLevel:'LINEAR_ELASTIC_FRAME',inputProjector:(i,opts)=>({geometry:graphToCanonicalGeometry(i.geometry??i,{assets:opts?.assets}),settings:i.settings??{}}),solve:(ctx,opts)=>{const frame=solveSpatialFrameKernel(ctx.geometry,{...ctx.settings,modalAnalysis:ctx.settings.modalAnalysis??true,componentRows:ctx.settings.componentRows??opts?.assets?.componentRows??[]});return {...frame,methodId:'LINEARIZED_FRAME_MODES',status:frame.status==='PARTIAL'?'PARTIAL':frame.results.modal?.status??'PARTIAL',warnings:[...frame.warnings,...(frame.results.modal?.warnings??[])]};} },
    { id:'response-spectrum-3d',domain:'STRUCTURAL_3D',engineeringLevel:'LINEAR_ELASTIC_FRAME',inputProjector:(i,opts)=>({geometry:graphToCanonicalGeometry(i.geometry??i,{assets:opts?.assets}),settings:i.settings??{}}),solve:(ctx,opts)=>{const frame=solveSpatialFrameKernel(ctx.geometry,{...ctx.settings,modalAnalysis:ctx.settings.modalAnalysis??true,componentRows:ctx.settings.componentRows??opts?.assets?.componentRows??[]});return {...frame,methodId:'DIRECTIONAL_RESPONSE_SPECTRUM',status:frame.status==='PARTIAL'?'PARTIAL':frame.results.spectrum?.status??'PARTIAL',warnings:[...frame.warnings,...(frame.results.spectrum?.warnings??[])]};} },
    { id:'contact-history',domain:'STRUCTURAL_3D',engineeringLevel:'LINEAR_ELASTIC_FRAME',inputProjector:(i,opts)=>({...i,geometry:graphToCanonicalGeometry(i.geometry??i,{assets:opts?.assets})}),solve:(ctx,opts)=>solveContactHistoryKernel({...ctx,baseSettings:{...ctx.baseSettings,componentRows:ctx.baseSettings?.componentRows??opts?.assets?.componentRows??[]}}) },
    { id:'piping-load-cases',domain:'PIPING',engineeringLevel:'SCREENING',inputProjector:(i,opts)=>({...i,geometry:graphToCanonicalGeometry(i.geometry??i,{assets:opts?.assets})}),solve:(ctx,opts)=>solvePipingLoadCasesKernel({...ctx,baseSettings:{...ctx.baseSettings,componentRows:ctx.baseSettings?.componentRows??opts?.assets?.componentRows??[]}}) },
    { id:'straight-pipe-pressure-design',domain:'PRESSURE',engineeringLevel:'SCREENING',solve:ctx=>{const r=straightPipePressureDesign(ctx);return {methodId:'STRAIGHT_PIPE_PRESSURE_DESIGN',status:r.status,results:r,warnings:r.warnings??[]};} },
    { id: 'gc3d-cantilever', domain: 'SCREENING_3D', engineeringLevel: 'SCREENING', solve: (ctx) => solveGc3dKernel(ctx) },
    { id: 'branch-screening', domain: 'SCREENING_3D', engineeringLevel: 'SCREENING', solve: (ctx) => solveBranchScreeningKernel(ctx) },
    { id: 'simplified-2d', domain: 'SCREENING_2D', engineeringLevel: 'SCREENING', solve: (ctx,opts) => solveSimplified2DKernel({...ctx.geometry??ctx,settings:{...ctx.settings,componentRows:ctx.settings?.componentRows??opts?.assets?.componentRows??[]}}, ctx.params || ctx.settings) },
    { id: 'math-2d', domain: 'SCREENING_2D', engineeringLevel: 'SCREENING', solve: (ctx) => ({ CANTILEVER_END_LOAD: calcCantileverEndLoad, SIMPLE_SPAN_DISTRIBUTED: calcSimpleSpanDistributedLoad, SIMPLE_SPAN_CONCENTRATED: calcSimpleSpanPointLoad, GC_BASIC_12EI: calcGuidedCantileverThermal }[ctx.calculationType || ctx.methodId]?.(ctx.inputs ?? ctx)) },
    { id: 'continuous-span-lift-off', domain: 'EMPIRICAL_SPAN', engineeringLevel: 'EMPIRICAL', postRules: ['CHECK_LIFTOFF_KKT'], solve: (ctx) => { const r = solveContinuousSpanKernel(ctx); return { methodId:ctx.method==='CLAPEYRON_LIFTOFF_V1'?'CONTINUOUS_SPAN_CLAPEYRON':'CONTINUOUS_BEAM_CONTACT', status:r.status,results:r,warnings:r.warnings??[], liftoff: { reactionsBySiteId: r.reactionsBySiteId, releasedSiteIds: r.releasedSiteIds, twoWaySiteIds: r.twoWaySiteIds, clearanceBySiteId:r.clearanceBySiteId, contactGapChecked:r.contactGapChecked } }; } },
    { id: 'rack-loop-order', domain: 'PIPERACK', engineeringLevel: 'DESIGN_AID', solve: (ctx, opts) => solvePipeRackKernel(ctx.lines, ctx.globalSettings, ctx.globalSettings?.methodology, ctx.globalInputs, opts?.assets ?? ctx.assets) },
    { id: 'rack-section-layout', domain: 'PIPERACK', engineeringLevel: 'DESIGN_AID', solve: (ctx, opts) => solveRackLayoutKernel(ctx.lines, ctx.globalSettings, ctx.structuralSettings, opts?.assets ?? ctx.assets) },
    { id: 'rack-project-loads', domain: 'PIPERACK_3D', engineeringLevel: 'LINEAR_ELASTIC_FRAME', solve: (ctx, opts) => solveRackProjectKernel(ctx, opts?.assets ?? ctx.assets) },
    { id:'piping-stress-project',domain:'PIPING_STRESS',engineeringLevel:'SCREENING',solve:(ctx,opts)=>{const p=ctx.project??ctx;return solveStressProjectKernel({geometry:graphToCanonicalGeometry(ctx.geometry,{assets:opts?.assets??ctx.assets}),project:{...p,frameSettings:{...p.frameSettings,componentRows:p.frameSettings?.componentRows??opts?.assets?.componentRows??[]}}});} },
    { id: 'equipment-loads', domain: 'EQUIPMENT', engineeringLevel: 'SCREENING', solve: (ctx, opts) => solveEquipmentProjectKernel({ geometry: graphToCanonicalGeometry(ctx.geometry,{assets:opts?.assets}), project: ctx.project ?? ctx, assets: opts?.assets ?? ctx.assets }) },
  ]);
  return registry;
}

export function createDefaultEngine({ validator = createDefaultValidator() } = {}) {
  const registry = registerBuiltinSolvers(createSolverRegistry());
  const { runSolver } = createEngineRunner(registry, validator);
  return { registry, validator, runSolver };
}

export {
  solveFlexibility,solveCanonicalFlexibility,solveFlexibilityCases,
  createSolverRegistry,
  createEngineRunner,
  graphToCanonicalGeometry,
  projectRackLineToCanonical,
  solveSpatialFrameKernel,solvePipingLoadCasesKernel,solveContactHistoryKernel,straightPipePressureDesign,pressureMembrane,resolveComponentMass,
  solveSimplified2DKernel,
  solveGc3dKernel,
  solveBranchScreeningKernel,
  solveContinuousSpanKernel,
  solvePipeRackKernel,
  solveRackLoopOrderKernel,
  solveRackLayoutKernel,
  solveRackProjectKernel,
  solveEquipmentProjectKernel,solveStressProjectKernel,
  applySmartTierFixToLines,
  calculateRackPipeSpacing,
  calcCantileverEndLoad,
  calcSimpleSpanDistributedLoad,
  calcSimpleSpanPointLoad,
  calcGuidedCantileverThermal,
  circularSection,
  resolveMaterialThermalProps,
  resolveCatalogPipe,
  resolveCatalogFlange,
  resolveFlangePressureBasis,
};

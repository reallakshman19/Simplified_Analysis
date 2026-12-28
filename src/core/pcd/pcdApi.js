/**
 * The one gate into the vendored PipeComponentData copy (src/vendors/pcd), step S2 of
 * docs/PLAN_3D_ONE_TAB_2026-12-10.md. Nothing else imports from the vendor folder, so a
 * re-vendor or a trap guard changes one file.
 *
 * - Data and parsing (used since 2026-06): createPipeDataDb, fromCsv, enrichWithPipeData,
 *   resolveConnectivity, toCanonicalGeometry.
 * - Flange check (S8a): flangeScreen, resolveFlangePressureBasis, loadPcdFlangeCatalog().
 * - Nozzle loads (S8 shim, src/core/solvers/equipment/equipmentLoads.js): nozzleAxes,
 *   translateWrench, fromFrameReaction, combineWrenches, toNozzleLoads, vendorInteraction, mistShell.
 * - Solvers (used from S3): runPcdSolver(id, input, options) on one shared engine.
 *   Ids: 'spatial-frame-3d', 'piping-load-cases', 'physical-flexibility-3d',
 *   'physical-flexibility-cases'. Results are pipetools-solver-result/v2; PARTIAL is common and
 *   is not a failure. See src/vendors/pcd/README-VENDOR.md for the traps to guard.
 */
import {
  createPipeDataDb, fromCsv, enrichWithPipeData, resolveConnectivity, toCanonicalGeometry, fromUxmlXml, toUxmlXml,
} from '../../vendors/pcd/src/index.js';
import { createDefaultEngine } from '../../vendors/pcd/src/engine/index.js';
import { solveEquipmentProjectKernel } from '../../vendors/pcd/src/engine/equipment/equipmentProject.js';
// Flange check (S8a) and nozzle loads (S8 shim): PCD's screens, wrench algebra and pressure-rating basis.
export { flangeScreen, mistShell, vendorInteraction } from '../../vendors/pcd/src/engine/equipment/nozzleEval.js';
export {
  nozzleAxes, translateWrench, fromFrameReaction, combineWrenches, toNozzleLoads,
} from '../../vendors/pcd/src/engine/equipment/wrench3d.js';
export { prepareComponentMesh as preparePcdComponentMesh } from '../../vendors/pcd/src/engine/frame/componentMesh.js';
export { settingsFor as pcdCaseSettings } from '../../vendors/pcd/src/engine/frame/caseExecution.js';
export { resolveMemberConstitutive as resolvePcdMemberConstitutive } from '../../vendors/pcd/src/engine/project/resolvedMemberProperties.js';
export {localStiffness3d as pcdLocalStiffness3d} from '../../vendors/pcd/src/engine/frame/stiffness3d.js';
export { bendSifPressureDivisor, weldingElbowFactors as resolvePcdWeldingElbowFactors } from '../../vendors/pcd/src/engine/props/bendFactors.js';
export { circularSection as pcdCircularSection } from '../../vendors/pcd/src/engine/props/sectionProps.js';
// Material curves (S5a, src/3d-analysis/model/materialBasis.js): 47 materials, E and expansion vs temperature.
export {
  interpolateMaterialTable, normalizeMaterialKey, resolveExpansionTableKey, resolveMaterialTableKey,
} from '../../vendors/pcd/src/engine/props/materialProps.js';
export { MATERIAL_MODULUS as PCD_MATERIAL_MODULUS, MATERIAL_EXPANSION as PCD_MATERIAL_EXPANSION } from '../../vendors/pcd/src/engine/props/materialCurves.js';
export { resolveFlangePressureBasis } from '../../vendors/pcd/src/engine/props/catalogBridge.js';
export { fromFrameMemberEnd } from '../../vendors/pcd/src/engine/equipment/memberEndWrench.js';

export { createPipeDataDb, fromCsv, enrichWithPipeData, resolveConnectivity, toCanonicalGeometry, fromUxmlXml, toUxmlXml };
export {escapeXml as escapeUxmlAttribute,unescapeXml as unescapeUxmlAttribute} from '../../vendors/pcd/src/uxml/xmlEscapes.js';

export const PCD_UPSTREAM = Object.freeze({ repo: 'reallakshman19/PipeComponentData', commit: '1cd0a91ee33e0b48cade8ce398b3bac1bc701e19' });

let engine = null;
const pcdEngine = () => (engine ??= createDefaultEngine());

/** Run a PCD solver. `options.assets` carries catalog rows (pipeRows, componentRows). */
export function runPcdSolver(solverId, input, options = {}) {
  return pcdEngine().runSolver(solverId, input, options);
}

/** Evaluate connections from supplied native frames without enabling the kernel's frame-case solver. */
export function evaluatePcdEquipment({ geometry, connections, solvedFrames }) {
  return solveEquipmentProjectKernel({ geometry, project: { connections }, solvedFrames });
}

let flangeCatalog = null;
/** PCD's gasket and flange rows for the flange check (S8a), loaded once and only when asked (about 2 MB). */
export function loadPcdFlangeCatalog() {
  flangeCatalog ??= import('./pcdFlangeData.js').then((m) => m.PCD_FLANGE_CATALOG);
  return flangeCatalog;
}

/** The solver ids this PCD copy registers. */
export function pcdSolverIds() {
  const { registry } = pcdEngine();
  return registry.listSolvers().map((solver) => solver.id).sort();
}

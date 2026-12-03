import { classifySolverTopology, SOLVER_TOPOLOGY_TYPE } from './classifySolverTopology.js';
import { createSolverResultContract, ENGINEERING_LEVEL } from '../certification/solverResultContract.js';
import { solveGC3D } from '../../../solvers/3d/solveGC3D.js';
import { solveBranchScreening } from '../branch/solveBranchScreening.js';

export const SOLVER_ROUTER_SCHEMA_VERSION = 'solver-topology-router-v1';

function buildUnroutableResult(topology, routing) {
  if (topology.topologyType === SOLVER_TOPOLOGY_TYPE.EMPTY) {
    return {
      ...createSolverResultContract({
        moduleId: 'solver-topology-router',
        methodId: 'SOLVER_TOPOLOGY_ROUTER_V1',
        formulaIds: ['TOPOLOGY_ROUTER_GATE'],
        engineeringLevel: ENGINEERING_LEVEL.SCREENING,
        status: 'NOT_QUALIFIED',
        results: {
          topologyType: topology.topologyType,
          legResults: [],
          nodeResults: [],
          criticalNode: null,
          maxRatio: null,
          overallResult: 'NOT_QUALIFIED',
        },
        diagnostics: [{ severity: 'warn', code: 'EMPTY_TOPOLOGY', message: 'No nodes or segments to route.' }],
      }),
      routing: { ...routing, selectedSolver: 'NONE' },
    };
  }

  return {
    ...createSolverResultContract({
      moduleId: 'solver-topology-router',
      methodId: 'SOLVER_TOPOLOGY_ROUTER_V1',
      formulaIds: ['TOPOLOGY_ROUTER_GATE'],
      engineeringLevel: ENGINEERING_LEVEL.SCREENING,
      status: 'NOT_QUALIFIED',
      results: {
        topologyType: topology.topologyType,
        legResults: [],
        nodeResults: [],
        criticalNode: null,
        maxRatio: null,
        overallResult: 'NOT_QUALIFIED',
      },
      diagnostics: [
        ...topology.diagnostics,
        {
          severity: 'error',
          code: 'UNSUPPORTED_GEOMETRY',
          message: `Topology type ${topology.topologyType} is not supported by available solvers.`,
        },
      ],
    }),
    routing: { ...routing, selectedSolver: 'UNSUPPORTED' },
  };
}

/** Synchronous topology router used by Zustand stores (`AnalysisStore`) and direct synchronous workflows. */
export function solveByTopologyRouterSync(payload = {}, options = {}) {
  const topology = classifySolverTopology(payload);
  const routing = {
    schemaVersion: SOLVER_ROUTER_SCHEMA_VERSION,
    selectedSolver: null,
    topologyType: topology.topologyType,
    route: topology.route,
    canRunGC3D: topology.canRunGC3D,
    canRunBranchScreening: topology.canRunBranchScreening,
  };

  if (topology.topologyType === SOLVER_TOPOLOGY_TYPE.GC3D_SUPPORTED_ROUTE) {
    const gc3dSolver = options.gc3dSolver || solveGC3D;
    routing.selectedSolver = 'GC3D';
    return { ...gc3dSolver(payload), routing };
  }

  if (topology.topologyType === SOLVER_TOPOLOGY_TYPE.BRANCH_ROUTE) {
    const branchSolver = options.branchSolver || solveBranchScreening;
    routing.selectedSolver = 'BRANCH_SCREENING';
    return { ...branchSolver(payload), routing };
  }

  return buildUnroutableResult(topology, routing);
}

/** Route a solver payload asynchronously (supports async mock stubs) and return its result with topology metadata. */
export async function solveByTopologyRouter(payload = {}, options = {}) {
  const topology = classifySolverTopology(payload);
  const routing = {
    schemaVersion: SOLVER_ROUTER_SCHEMA_VERSION,
    selectedSolver: null,
    topologyType: topology.topologyType,
    route: topology.route,
    canRunGC3D: topology.canRunGC3D,
    canRunBranchScreening: topology.canRunBranchScreening,
  };

  if (topology.topologyType === SOLVER_TOPOLOGY_TYPE.GC3D_SUPPORTED_ROUTE) {
    const gc3dSolver = options.gc3dSolver || solveGC3D;
    routing.selectedSolver = 'GC3D';
    const result = await gc3dSolver(payload);
    return { ...result, routing };
  }

  if (topology.topologyType === SOLVER_TOPOLOGY_TYPE.BRANCH_ROUTE) {
    const branchSolver = options.branchSolver || solveBranchScreening;
    routing.selectedSolver = 'BRANCH_SCREENING';
    const result = await branchSolver(payload);
    return { ...result, routing };
  }

  return buildUnroutableResult(topology, routing);
}

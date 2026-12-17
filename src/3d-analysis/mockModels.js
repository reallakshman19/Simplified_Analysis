// One-click mock models for testing 3D Calc. [SIMULATED] inputs, not project data.
// Each builds Sketcher-style nodes (positions in mm) and segments (6 in Sch 40,
// carbon steel) for AnalysisStore.importFromSketcher, except BM-01, which loads
// the canonical engineering sample.
import { loadBM01 } from '../benchmarking/samples/bm01.js';
import { PIPE_SOLVER_MOCKS } from '../calc-extended/mocks/pipeSolverMocks.js';
import { parseCalc3DProject, pipeSolver3DToCalc3D } from './project/calc3DProject.js';
import { buildS302Project } from './benchmarks/s302Project.js';
import { buildS301Project } from './benchmarks/s301Project.js';
import { buildCaesarTutorialAProject } from './benchmarks/caesarTutorialAProject.js';
import { buildCaesarTutorialBProject } from './benchmarks/caesarTutorialBProject.js';
import { buildCaepipeProblem2Project } from './benchmarks/caepipeProblem2Project.js';

const IN = 25.4;
const pipe = { od_mm: 168.3, wall_mm: 7.11, nps: '6', schedule: '40' };
const node = (x, y, z, type = 'free') => ({ pos: [x * IN, y * IN, z * IN], type });
// Carbon steel pipe full of water.
const seg = (startNode, endNode) => ({ startNode, endNode, properties: { pipe: { ...pipe }, material: 'A106-B', materialDensity_kg_m3: 7850, fluidDensity_kg_m3: 1000 } });
const route = (points) => {
  const nodes = {};
  points.forEach(([id, x, y, z, type]) => { nodes[id] = node(x, y, z, type); });
  const segments = points.slice(1).map(([id], i) => ({ id: `S${i + 1}`, ...seg(points[i][0], id) }));
  return { nodes, segments };
};

export const MOCK_MODELS = Object.freeze([
  {
    id: 'l-bend', label: 'L-bend', note: 'Anchor, 240 in along X, 120 in along Y, anchor.',
    build: () => route([['A', 0, 0, 0, 'anchor'], ['B', 240, 0, 0, 'elbow'], ['C', 240, 120, 0, 'anchor']]),
  },
  {
    id: 'z-shape', label: 'Z-shape', note: 'Anchor, 216 in X, 240 in Y, 168 in X, anchor. The offset takes the net X growth.',
    build: () => route([['A', 0, 0, 0, 'anchor'], ['B', 216, 0, 0, 'elbow'], ['C', 216, 240, 0, 'elbow'], ['D', 384, 240, 0, 'anchor']]),
  },
  {
    id: 'u-loop', label: 'U-loop', note: 'Expansion loop between two anchors; the loop legs cancel in Y.',
    build: () => route([
      ['A', 0, 0, 0, 'anchor'], ['B', 240, 0, 0, 'elbow'], ['C', 240, 120, 0, 'elbow'],
      ['D', 360, 120, 0, 'elbow'], ['F', 360, 0, 0, 'elbow'], ['G', 600, 0, 0, 'anchor'],
    ]),
  },
  {
    id: '3d-route', label: '3D route', note: 'X, Y and Z legs between two anchors.',
    build: () => route([['A', 0, 0, 0, 'anchor'], ['B', 300, 0, 0, 'elbow'], ['C', 300, 180, 0, 'elbow'], ['D', 300, 180, 120, 'anchor']]),
  },
  { id: 'bm01', label: 'BM-01', note: 'BM-01 engineering sample: header, tee, branch, flanges and valves.', canonical: loadBM01 },
  {
    id: 's301', label: 'S301 model',
    note: 'Load the Appendix S Example 1 geometry on the canvas with normal 3D Calc settings.',
    project: buildS301Project,
  },
  {
    id: 's302', label: 'S302 lift-off',
    note: 'B31.3-2022 Appendix S Example 2. Compare node 50 in SUS and OPE using the 3D Calc defaults.',
    project: buildS302Project,
  },
  {
    id: 's302-condition-3', label: 'S302 sustained 3',
    note: 'Review SUS with the operating support layout. The rest at node 50 is omitted.',
    project: () => buildS302Project({ releaseNode50: true }),
  },
  {
    id: 'caesar-tutorial-a', label: 'CAESAR II Tutorial A model', vendor: true,
    note: 'Load the pump-to-stripper model on the 3D Calc canvas. Published comparisons are in Benchmarks.',
    project: buildCaesarTutorialAProject,
  },
  {
    id: 'caesar-tutorial-b2', label: 'CAESAR II Tutorial B2 · flexible nozzle', vendor: true,
    note: 'Same routing as Tutorial A with a flexible vessel nozzle and a size 9 hanger.',
    project: () => buildCaesarTutorialBProject({ loop: false }),
  },
  {
    id: 'caesar-tutorial-b3', label: 'CAESAR II Tutorial B3 · expansion loop', vendor: true,
    note: 'Tutorial B final redesign, with an expansion loop, relocated supports and a size 12 hanger.',
    project: buildCaesarTutorialBProject,
  },
  {
    id: 'caepipe-problem-2', label: 'CAEPIPE Problem 2 model', vendor: true,
    note: 'Load the branched header, tapered reducer, flanged valves and pump suction from the June 2021 report.',
    project: buildCaepipeProblem2Project,
  },
  // The former Pipe Solver 3D Solver fixtures (8 in Sch 40), opened on the lumped route with 3EI,
  // as the 3D Solver calculated them (step 5 of the 3D merge plan).
  ...PIPE_SOLVER_MOCKS['3d'].map((fixture) => ({
    id: `ps-${fixture.id}`, label: `${fixture.label} (3D Solver)`,
    note: `Former 3D Solver fixture: ${fixture.label}. Opens on the lumped route, 3EI force convention, with its vessel nozzle at anchor 1.`,
    legacy: () => {
      const project = pipeSolver3DToCalc3D(fixture.inputs, fixture.inputs.methodology);
      return { ...project, settings: { ...project.settings, verticalAxis: 'Z' } };
    },
  })),
]);

/** Load a mock model into the 3D Calc store. Returns true when it loaded. */
export function loadMockModel(store, id) {
  const mock = MOCK_MODELS.find((m) => m.id === id);
  if (!mock) return false;
  // Samples other than saved projects are drawn Z-up. The project frame outlives a model, so reset it first.
  if (!mock.project) store.setVerticalAxis?.('Z');
  if (mock.canonical) return store.importFromCanonicalGeometry(mock.canonical());
  if (mock.project) return store.loadCalc3DProject(parseCalc3DProject(mock.project()));
  if (mock.legacy) return store.loadCalc3DProject(mock.legacy());
  const { nodes, segments } = mock.build();
  store.importFromSketcher(nodes, segments);
  return true;
}

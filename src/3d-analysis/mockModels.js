// One-click mock models for testing 3D Calc. [SIMULATED] inputs, not project data.
// Each builds Sketcher-style nodes (positions in mm) and segments (6 in Sch 40,
// carbon steel) for AnalysisStore.importFromSketcher, except BM-01, which loads
// the canonical engineering sample.
import { loadBM01 } from '../benchmarking/samples/bm01.js';
import { PIPE_SOLVER_MOCKS } from '../calc-extended/mocks/pipeSolverMocks.js';
import { pipeSolver3DToCalc3D } from './project/calc3DProject.js';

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
  // The former Pipe Solver 3D Solver fixtures (8 in Sch 40), opened on the lumped route with 3EI,
  // as the 3D Solver calculated them (step 5 of the 3D merge plan).
  ...PIPE_SOLVER_MOCKS['3d'].map((fixture) => ({
    id: `ps-${fixture.id}`, label: `${fixture.label} (3D Solver)`,
    note: `Former 3D Solver fixture: ${fixture.label}. Opens on the lumped route, 3EI force convention, with its vessel nozzle at anchor 1.`,
    legacy: () => pipeSolver3DToCalc3D(fixture.inputs, fixture.inputs.methodology),
  })),
]);

/** Load a mock model into the 3D Calc store. Returns true when it loaded. */
export function loadMockModel(store, id) {
  const mock = MOCK_MODELS.find((m) => m.id === id);
  if (!mock) return false;
  if (mock.canonical) return store.importFromCanonicalGeometry(mock.canonical());
  if (mock.legacy) return store.loadCalc3DProject(mock.legacy());
  const { nodes, segments } = mock.build();
  store.importFromSketcher(nodes, segments);
  return true;
}

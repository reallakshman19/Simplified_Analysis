/**
 * Modes (PCD): step S10 of docs/PLAN_3D_ONE_TAB_2026-12-10.md. PipeComponentData's linear modes
 * ('modal-frame-3d': frame stiffness and consistent mass, N, mm, tonne) on the same frame and
 * elbows as Load cases (PCD) (pcdLoadCases.js). It runs in the 3D Calc worker, on Run only.
 * - Mass: the SUS weights (pipe, fluid, insulation, point masses), with the weight defaults.
 * - Rests and guides hold both ways (linear modes, as Flexibility (PCD)); springs keep their rate.
 * - No heat, no pressure stiffening, no fluid-acoustic modes (PCD's own note is kept).
 * - A mode below the low-frequency limit (default 4 Hz, set per project) is flagged.
 * Hand checks (tests/calc3d-modes-pcd.test.js): cantilever f1 = (1.8751^2 / 2 pi) sqrt(EI / m L^4),
 * simply supported f1 = (pi / 2) sqrt(EI / m L^4), mode 1 effective mass (8 / pi^2) m L.
 */
import { runPcdSolver } from '../../core/pcd/pcdApi.js';
import { loadCaseInput } from './pcdLoadCases.js';
import { invalidSpringMessage, invalidSpringSupports } from './frameSupportLoads.js';

export const MODES_METHOD_ID = 'ADV-PCD-MODES';
export const DEFAULT_MODE_COUNT = 6;
export const DEFAULT_LOW_FREQUENCY_HZ = 4;
const AXES = ['X', 'Y', 'Z'];

const positive = (x, fallback) => (Number.isFinite(Number(x)) && Number(x) > 0 ? Number(x) : fallback);
export const MAX_ELEMENT_MM = 300;
const MIN_PIECES = 4;

/**
 * PCD solves one element per segment, and one element per span gets the higher modes badly wrong
 * (a 3 m cantilever: f2 178.7 Hz on one element against 113.1 Hz by hand). So each straight pipe
 * is cut into pieces of at most MAX_ELEMENT_MM (at least MIN_PIECES), mass shared equally. Elbow
 * arcs stay whole. New nodes carry no support and no point mass.
 */
export function meshForModes(geometry, maxElementMm = MAX_ELEMENT_MM) {
  const at = new Map(geometry.nodes.map((n) => [n.id, n]));
  const nodes = [...geometry.nodes], segments = [];
  for (const s of geometry.segments) {
    const a = at.get(s.startNodeId), b = at.get(s.endNodeId);
    const L = a && b ? Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) : 0;
    if (s.type !== 'PIPE' || !(L > 0)) { segments.push(s); continue; }
    const pieces = Math.max(MIN_PIECES, Math.ceil(L / maxElementMm));
    const ids = [a.id];
    for (let k = 1; k < pieces; k += 1) {
      const t = k / pieces, id = `${s.id}~m${k}`;
      nodes.push({ id, x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y), z: a.z + t * (b.z - a.z), meta: { sketcherSupport: { restraint: {} }, massKg: 0 } });
      ids.push(id);
    }
    ids.push(b.id);
    for (let k = 0; k < pieces; k += 1) {
      segments.push({ ...s, id: `${s.id}~${k}`, startNodeId: ids[k], endNodeId: ids[k + 1], meta: { ...s.meta, massKg: (Number(s.meta?.massKg) || 0) / pieces } });
    }
  }
  return { ...geometry, nodes, segments };
}

/**
 * @param {object} model 3D Calc model contract (mm)
 * @param {object} options verticalAxis, params (E_psi), count, lowFrequencyHz, elbows ('ARCS' | 'CHORDS')
 */
export function solvePcdModes(model = {}, { verticalAxis = 'Z', params = {}, count = DEFAULT_MODE_COUNT, lowFrequencyHz = DEFAULT_LOW_FREQUENCY_HZ, elbows = 'ARCS' } = {}) {
  const modeCount = Math.max(1, Math.min(50, Math.round(positive(count, DEFAULT_MODE_COUNT))));
  const limitHz = positive(lowFrequencyHz, DEFAULT_LOW_FREQUENCY_HZ);
  const out = { methodId: MODES_METHOD_ID, status: 'UNDEFINED', modes: [], totalMassKg: null, lowFrequencyHz: limitHz, lowModes: [], notes: [], warnings: [] };
  if (!model.segments?.length) return { ...out, warnings: ['No pipe in the model.'] };
  const invalidSprings=invalidSpringSupports(model);
  if(invalidSprings.length) return {...out,warnings:[invalidSpringMessage(invalidSprings)]};
  let input;
  try {
    input = loadCaseInput(model, { verticalAxis, params, twoWayRests: true, elbows, code: null });
  } catch (e) {
    return { ...out, warnings: [e.message] };
  }
  const settings = { ...input.baseSettings, thermalStrain: 0, thermalEnabled: false, pressure: undefined, modalAnalysis: { count: modeCount } };
  const geometry = meshForModes(input.geometry);
  const r = runPcdSolver('modal-frame-3d', { geometry, settings });
  const modal = r.results?.modal;
  const totalMassKg = geometry.segments.reduce((s, g) => s + (Number(g.meta?.massKg) || 0), 0)
    + geometry.nodes.reduce((s, n) => s + (Number(n.meta?.massKg) || 0), 0);
  const cumulative = [0, 0, 0];
  const modes = (modal?.modes || []).map((m) => {
    const effectiveMassKg = Object.fromEntries(AXES.map((a, i) => [a, m.participation?.[i]?.effectiveMassKg ?? 0]));
    AXES.forEach((a, i) => { cumulative[i] += effectiveMassKg[a]; });
    const pct = (v) => (totalMassKg > 0 ? (100 * v) / totalMassKg : null);
    return {
      mode: m.mode, frequencyHz: m.frequencyHz, periodSec: m.periodSec, effectiveMassKg,
      effectiveMassPct: Object.fromEntries(AXES.map((a) => [a, pct(effectiveMassKg[a])])),
      cumulativePct: Object.fromEntries(AXES.map((a, i) => [a, pct(cumulative[i])])),
      low: m.frequencyHz < limitHz,
    };
  });
  const lowModes = modes.filter((m) => m.low).map((m) => m.mode);
  // PCD says some notes once per element; mesh pieces (S1~0) and elbow arcs (B~elbow::arc:1) repeated them.
  const warnings = [...new Set((r.warnings || []).map((w) => String(w).replace(/^\S*~\S*: /, '')))];
  if (lowModes.length) warnings.unshift(`Mode${lowModes.length > 1 ? 's' : ''} ${lowModes.join(', ')} below ${limitHz} Hz: check supports for vibration.`);
  return {
    ...out,
    status: !modes.length ? 'UNDEFINED' : r.status === 'CALCULATED' ? 'CALCULATED' : 'PARTIAL',
    modes, totalMassKg, lowModes, warnings,
    notes: ['Linear modes about the supports as modelled: rests and guides hold both ways; no heat or pressure stiffening.', ...input.notes],
  };
}

// WT-01 S-09 option A: copy each imported line's own design temperature and
// pressure (UXML sourceProcess) into the Sketcher Temp/Press fields.
// Opt-in from the UI; typed values are kept unless overwrite is chosen.
import {connectionIndex} from './connectionIndex.js';
import {appendHistory} from './historyRetention.js';

const finite = (v) => typeof v === 'number' && Number.isFinite(v);

export function fileProcessValues(segment) {
  const p = segment?.properties?.sourceProcess;
  if (!p) return null;
  const temperature_C = finite(p.temperature_C) ? p.temperature_C : null;
  // UXML process pressure is gauge, in MPa; the Sketcher field is barg.
  const pressure_barg = finite(p.pressure_MPa) ? Math.round(p.pressure_MPa * 10 * 1e6) / 1e6 : null;
  return temperature_C === null && pressure_barg === null ? null : { temperature_C, pressure_barg };
}

/** Segments with file values, and how many would change. */
export function fileProcessSummary(segments = [], { overwrite = false } = {}) {
  let available = 0, fillable = 0;
  for (const s of segments) {
    const v = fileProcessValues(s);
    if (!v) continue;
    available += 1;
    if (planned(s, v, overwrite)) fillable += 1;
  }
  return { available, fillable };
}

function planned(segment, v, overwrite) {
  const op = segment.properties?.operating || {};
  const next = { ...op };
  if (v.temperature_C !== null && (overwrite || !finite(op.designTemperature_C))) next.designTemperature_C = v.temperature_C;
  if (v.pressure_barg !== null && (overwrite || !finite(op.designPressure_barg))) next.designPressure_barg = v.pressure_barg;
  if (next.designTemperature_C === op.designTemperature_C && next.designPressure_barg === op.designPressure_barg) return null;
  return { ...next, source: 'FILE' };
}

/** One undo step for every changed segment. Returns null when nothing changes. */
export function fillProcessFromFileTransaction(state, { overwrite = false } = {}) {
  const { slots } = connectionIndex(state.segments);
  const segments = state.segments.slice(), replaced = {};
  for (const s of state.segments) {
    const v = fileProcessValues(s), operating = v && planned(s, v, overwrite);
    if (!operating) continue;
    replaced[s.id] = s;
    segments[slots.get(s.id)] = { ...s, properties: { ...s.properties, operating } };
  }
  const count = Object.keys(replaced).length;
  if (!count) return null;
  return { count, patch: { segments, history: { past: appendHistory(state.history.past, { segmentReplacements: replaced, nodePatch: {} }, state.historyLimit), future: [] }, transformPreview: null } };
}

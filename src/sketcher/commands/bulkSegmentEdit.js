// WT-01 SP-07 (S-05): edit Temp, Press, material, schedule and insulation on several
// segments at once. A field shows its value only when every selected segment shares it;
// a blank field means "values differ". One edit is one undo step for the whole selection.
import {connectionIndex} from './connectionIndex.js';
import {appendHistory} from './historyRetention.js';
import {getPipeDimensions} from '../../core/geometry/pipeSchedules.js';

const DENSITY = { 'CARBON STEEL': 7850, 'STAINLESS STEEL': 8000, 'ALLOY STEEL': 7850, DUPLEX: 7800, COPPER: 8960, PVC: 1380 };
const isPipe = (p) => ['PIPE', 'TUBE'].includes(String(p?.type ?? 'PIPE').toUpperCase());

/** The fields the bulk editor shows: read(properties) -> value; write(properties, value) -> properties or null (skip). */
export const BULK_FIELDS = Object.freeze({
  temperature_C: {
    read: (p) => p.operating?.designTemperature_C ?? p.designTemperature_C ?? null,
    write: (p, v) => ({ ...p, operating: { ...(p.operating || {}), designTemperature_C: v ?? undefined } }),
  },
  pressure_barg: {
    read: (p) => p.operating?.designPressure_barg ?? p.designPressure_barg ?? null,
    write: (p, v) => ({ ...p, operating: { ...(p.operating || {}), designPressure_barg: v ?? undefined } }),
  },
  material: {
    read: (p) => p.pipe?.material ?? p.material ?? null,
    write: (p, v) => (v ? { ...p, material: v, pipe: { ...(p.pipe || {}), material: v }, ...(DENSITY[v] ? { materialDensity_kg_m3: DENSITY[v] } : {}) } : null),
  },
  schedule: {
    read: (p) => (isPipe(p) ? p.pipe?.schedule ?? p.schedule ?? null : undefined),
    write: (p, v) => {
      if (!v || !isPipe(p)) return null;
      const bore = Number(p.pipe?.dn_mm ?? p.bore), dims = bore > 0 ? getPipeDimensions(bore, v) : null;
      return { ...p, schedule: v, pipe: { ...(p.pipe || {}), schedule: v, ...(dims?.wt > 0 ? { wall_mm: dims.wt, od_mm: dims.od ?? p.pipe?.od_mm ?? p.od_mm } : {}) } };
    },
  },
  insulation_mm: {
    read: (p) => p.insulation?.thickness_mm ?? p.insulationThickness_mm ?? null,
    write: (p, v) => ({ ...p, insulation: { ...(p.insulation || {}), thickness_mm: v ?? undefined } }),
  },
});

/** The value every given segment shares for a field, or '' when they differ (fields that do not apply are ignored). */
export function sharedValue(segments, field) {
  const values = segments.map((s) => BULK_FIELDS[field].read(s.properties || {})).filter((v) => v !== undefined);
  if (!values.length) return '';
  return values.every((v) => v === values[0]) ? values[0] ?? '' : '';
}

/** Set one field on every listed segment; one history entry. Returns {count, patch} or null. */
export function bulkSegmentEditTransaction(state, ids, field, value) {
  const spec = BULK_FIELDS[field];
  if (!spec) return null;
  const want = new Set(ids), { slots } = connectionIndex(state.segments);
  const segments = state.segments.slice(), replaced = {};
  for (const s of state.segments) {
    if (!want.has(s.id)) continue;
    const next = spec.write(s.properties || {}, value);
    if (!next) continue;
    replaced[s.id] = s;
    segments[slots.get(s.id)] = { ...s, properties: next };
  }
  const count = Object.keys(replaced).length;
  if (!count) return null;
  return { count, patch: { segments, history: { past: appendHistory(state.history.past, { segmentReplacements: replaced, nodePatch: {} }, state.historyLimit), future: [] }, transformPreview: null } };
}

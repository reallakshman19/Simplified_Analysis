// WT-01 S-09 option C: "each line's own temperature" basis for the per-leg and branch
// screening methods. A line's temperature is the Sketcher Temp field when set, else the
// file's own value (UXML sourceProcess); lines with neither use the global temperature.
import { getMaterialProperties } from '../../utils/materialUtils.js';

export const TEMPERATURE_BASES = Object.freeze([
  { id: 'GLOBAL', label: 'One global temperature', note: 'Every line uses the design temperature in Params (the original behaviour).' },
  { id: 'PER_LINE', label: "Each line's own temperature", note: "Per leg (GC3D) and branch screening grow each element by its own line's α·ΔT (Sketcher Temp, else the file's value). Lumped methods and load cases keep their own temperature settings." },
]);

const finite = (v) => typeof v === 'number' && Number.isFinite(v);

export function lineTemperature_C(segment) {
  const typed = segment?.operating?.designTemperature_C ?? segment?.properties?.operating?.designTemperature_C;
  if (finite(typed)) return { value: typed, source: 'SKETCHER' };
  const file = segment?.rawProperties?.sourceProcess?.temperature_C ?? segment?.properties?.sourceProcess?.temperature_C;
  return finite(file) ? { value: file, source: 'FILE' } : null;
}

/**
 * Thermal strain (in/in) by segment id: α(T_line) · (T_line − T_install), with α the mean
 * coefficient from the material table at the line temperature (per °C). Lines without a
 * temperature are left out (the solver then uses the global α·ΔT for them).
 */
export function segmentThermalStrains(segments = [], params = {}) {
  const install_C = ((Number(params.installTemp_F) || 70) - 32) * 5 / 9;
  const out = {}, used = { SKETCHER: 0, FILE: 0, GLOBAL: 0 };
  for (const seg of segments) {
    const t = lineTemperature_C(seg);
    if (!t) { used.GLOBAL += 1; continue; }
    const tableAlpha = Number(getMaterialProperties(seg.material, t.value, null, null)?.alpha);
    const alpha_C = tableAlpha > 0 ? tableAlpha : (Number(params.alpha_in_in_F) || 0) * 1.8;
    out[seg.id] = Math.max(0, alpha_C * (t.value - install_C));
    used[t.source] += 1;
  }
  return { strains: out, used };
}

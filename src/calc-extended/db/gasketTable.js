/**
 * One lookup of the gasket G table (gasket_dimensions.json, built by scripts/gasket-g-table.mjs
 * from the vendored PCD rows by ASME VIII-1 App 2 Table 2-5.2) for Pipe Solver and the equipment
 * nozzle check. Spiral wound unless the input names another gasket.
 */
import gasketDims from './gasket_dimensions.json' with { type: 'json' };
import { DEFAULT_GASKET, GASKET_LABELS, GASKET_TYPES } from '../../3d-analysis/flanges/gasketSeating.js';

export { DEFAULT_GASKET, GASKET_LABELS, GASKET_TYPES };

/** The row for NPS, class and gasket type, or null. An unknown type is treated as the default. */
export function lookupGasketG(nps, flangeClass, gasket) {
  const type = GASKET_TYPES.includes(gasket) ? gasket : DEFAULT_GASKET;
  const row = gasketDims.find((r) => r.nominal_size === nps && r.class === flangeClass && r.gasket === type);
  return row && Number.isFinite(row.G_in) && row.G_in > 0 ? row : null;
}

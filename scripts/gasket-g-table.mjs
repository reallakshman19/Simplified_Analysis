// Builds src/calc-extended/db/gasket_dimensions.json, the gasket G table that Pipe Solver and the
// equipment nozzle check read (step S8b-1 of docs/PLAN_3D_ONE_TAB_2026-12-10.md).
// G is ASME VIII-1 App 2 Table 2-5.2, worked by catalogGasketG from the vendored PCD gasket and
// flange rows, the same code the 3D Calc flange check uses. The old table held G = raised-face OD,
// which is too large and so unconservative in the Koves check.
//   node scripts/gasket-g-table.mjs          rewrite the table
//   tests/gasket-g-table.test.js             fails if the table drifts from the PCD rows
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PCD_FLANGE_CATALOG } from '../src/core/pcd/pcdFlangeData.js';
import { catalogGasketG, GASKET_TYPES } from '../src/3d-analysis/flanges/gasketSeating.js';

export const TABLE_PATH = fileURLToPath(new URL('../src/calc-extended/db/gasket_dimensions.json', import.meta.url));
const NPS = [0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3, 3.5, 4, 5, 6, 8, 10, 12, 14, 16, 18, 20, 24];
const CLASSES = [150, 300, 600, 900, 1500, 2500];

export function buildGasketGTable(catalog = PCD_FLANGE_CATALOG) {
  const rows = [];
  for (const nps of NPS) for (const cls of CLASSES) for (const gasket of GASKET_TYPES) {
    const g = catalogGasketG(catalog, { nps, ratingClass: cls, type: gasket });
    if (!(g.G_mm > 0)) continue;
    rows.push({ nominal_size: nps, class: cls, gasket, G_in: g.G_mm / 25.4, note: `${g.rule}; ${g.source}` });
  }
  return rows;
}

export const tableText = (rows) => '[\n' + rows.map((r) => '  ' + JSON.stringify(r)).join(',\n') + '\n]\n';

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const rows = buildGasketGTable();
  writeFileSync(TABLE_PATH, tableText(rows));
  console.log(`gasket_dimensions.json: ${rows.length} rows`);
}

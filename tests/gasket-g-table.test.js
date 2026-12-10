// The gasket G table Pipe Solver and the equipment check read (src/calc-extended/db/gasket_dimensions.json)
// must equal what scripts/gasket-g-table.mjs builds from the vendored PCD rows (step S8b-1).
// If this fails after a PCD re-vendor: node scripts/gasket-g-table.mjs, then review the before/after.
import test from 'node:test';
import assert from 'node:assert/strict';
import table from '../src/calc-extended/db/gasket_dimensions.json' with { type: 'json' };
import { buildGasketGTable } from '../scripts/gasket-g-table.mjs';
import { lookupGasketG, DEFAULT_GASKET } from '../src/calc-extended/db/gasketTable.js';

test('gasket_dimensions.json has not drifted from the PCD rows', () => {
  assert.deepEqual(table, buildGasketGTable());
});

test('every Pipe Solver size (NPS 2-16) has all three gaskets at classes 150, 300 and 600; SW and flat-ring G sit inside the raised face', () => {
  const rf = { 2: 92.1, 4: 157.2, 6: 215.9, 8: 269.9, 10: 323.8, 16: 469.9 };
  for (const nps of [2, 4, 6, 8, 10, 16]) for (const cls of [150, 300, 600]) for (const g of ['SPIRAL_WOUND', 'FLAT_RING', 'RTJ']) {
    const row = lookupGasketG(nps, cls, g);
    assert.ok(row, `${nps}/${cls} ${g}`);
    // A ring joint sits in a groove, not on the raised face, so its pitch is not bounded by it.
    if (g !== 'RTJ') assert.ok(row.G_in * 25.4 < rf[nps], `${nps}/${cls} ${g} G ${row.G_in} in`);
  }
  assert.equal(DEFAULT_GASKET, 'SPIRAL_WOUND');
  assert.equal(lookupGasketG(8, 300).gasket, 'SPIRAL_WOUND');
  assert.equal(lookupGasketG(8, 300, 'NOT_A_GASKET').gasket, 'SPIRAL_WOUND');
  assert.equal(lookupGasketG(16, 2500), null);
});

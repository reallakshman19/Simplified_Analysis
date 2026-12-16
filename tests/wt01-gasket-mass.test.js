// WT-01 R02: the valve-set gaskets arrive from UXML with no material density. A gasket is a
// few mm thick, so it counts as weightless with an info note, never a guessed density;
// other pieces without density still warn as before.
import test from 'node:test';
import assert from 'node:assert/strict';
import { segmentMass, gasketWithoutDensity } from '../src/3d-analysis/solvers/segmentMass.js';

const piece = (type, density) => ({ id: 'X:' + type, type, length_mm: 3.2,
  pipe: { od_mm: 219.1, wall_mm: 8.18, ...(density ? { materialDensity_kg_m3: density } : {}) }, fluidDensity_kg_m3: 1000 });

test('gasket without density: metal mass 0, mass complete', () => {
  const g = piece('GASKET');
  assert.equal(gasketWithoutDensity(g), true);
  const m = segmentMass(g);
  assert.equal(m.masses.metalMass_kg, 0);
  assert.ok(!m.missingMassTerms.includes('metalMass_kg'));
});

test('gasket with density and other pieces keep their rules', () => {
  assert.ok(segmentMass(piece('GASKET', 7850)).masses.metalMass_kg > 0);
  assert.equal(gasketWithoutDensity(piece('FLANGE')), false);
  assert.ok(segmentMass(piece('FLANGE')).missingMassTerms.includes('metalMass_kg'), 'a flange without density is still incomplete');
});

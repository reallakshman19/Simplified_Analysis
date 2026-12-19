import test from 'node:test';
import assert from 'node:assert/strict';
import { solveSupportLoads } from '../src/3d-analysis/solvers/supportLoadMethods.js';
import fs from 'node:fs';
import { applyWeightDefaults, DEFAULT_WEIGHT_SETTINGS, inlineCatalogRows, lookupBoltSet, lookupComponentWeight, segmentDn, FLANGE_WEIGHT_TYPES, LOADCALC_WEIGHTS, PCD_FLANGE_WEIGHTS, PCD_LOADCALC_VALVE_WEIGHTS, PCD_VALVE_WEIGHTS, VALVE_WEIGHT_TYPES } from '../src/3d-analysis/solvers/weightDefaults.js';
import { segmentMass } from '../src/3d-analysis/solvers/segmentMass.js';

const on = { ...DEFAULT_WEIGHT_SETTINGS };
const master = JSON.parse(fs.readFileSync(new URL('../src/vendors/loadcalc-master-data/wtValveweights.json', import.meta.url), 'utf8'));
// As a trainee enters it: size and schedule, material; nothing else.
const pipeSeg = (id, startNode, endNode, length_mm, extra = {}) => ({
  id, type: 'PIPE', startNode, endNode, length_mm,
  pipe: { nps: '6', schedule: '40', material: 'CS-A106-B', od_mm: null, wall_mm: null, materialDensity_kg_m3: null },
  contents: { fluidDensity_kg_m3: null }, insulation: { thickness_mm: null, density_kg_m3: null }, component: { componentWeight_kg: null },
  ...extra,
});
const near = (actual, expected, tol, label) => assert.ok(Math.abs(actual - expected) <= tol, `${label}: ${actual} vs ${expected}`);

test('hand check: 6" Sch 40 carbon steel, 6 m, water-filled = 169.6 + 111.8 = 281.4 kg', () => {
  const { model, defaultsUsed } = applyWeightDefaults({ segments: [pipeSeg('S1', 'A', 'B', 6000)] }, on);
  const s = model.segments[0];
  near(s.pipe.od_mm, 168.3, 0.05, 'OD'); near(s.pipe.wall_mm, 7.11, 0.01, 'wall');
  const m = segmentMass(s);
  // metal: π/4 × (0.16828² − 0.15405²) × 6 × 7850; water: π/4 × 0.15405² × 6 × 1000
  near(m.masses.metalMass_kg, 169.6, 0.1, 'metal'); near(m.masses.fluidMass_kg, 111.8, 0.1, 'water');
  near(m.knownMass_kg, 281.4, 0.2, 'total'); assert.equal(m.incomplete, false);
  assert.deepEqual(defaultsUsed.map((d) => d.field), ['Outside diameter', 'Wall thickness', 'Material density', 'Fluid density', 'Insulation thickness']);
  assert.match(defaultsUsed.find((d) => d.field === 'Fluid density').source, /assumed water-filled/u);
});

test('a value the user entered is kept and not listed as a default', () => {
  const seg = pipeSeg('S1', 'A', 'B', 6000);
  seg.pipe.materialDensity_kg_m3 = 7900; seg.contents.fluidDensity_kg_m3 = 0;
  const { model, defaultsUsed } = applyWeightDefaults({ segments: [seg] }, on);
  assert.equal(model.segments[0].pipe.materialDensity_kg_m3, 7900);
  assert.equal(model.segments[0].contents.fluidDensity_kg_m3, 0);
  assert.ok(!defaultsUsed.some((d) => d.field === 'Material density' || d.field === 'Fluid density'));
  assert.equal(seg.pipe.materialDensity_kg_m3, 7900, 'input model not changed');
});

test('valve weight from the PCD catalog (6" gate, class 150 = 88 kg); its pipe metal is not added again', () => {
  assert.equal(lookupComponentWeight('Flanged Gate Valve', 150, 150).weight_kg, 88);
  assert.deepEqual(FLANGE_WEIGHT_TYPES, ['Blind Flange', 'SPECTACLE BLIND', 'Weldneck Flange', 'Weldneck Flange Series A', 'Weldneck Flange Series B']);
  assert.ok(VALVE_WEIGHT_TYPES.includes('Flanged Gate Valve') && !VALVE_WEIGHT_TYPES.includes('Blind Flange'));
  const valve = pipeSeg('V1', 'B', 'C', 267, { type: 'VALVE' });
  const { model, defaultsUsed } = applyWeightDefaults({ segments: [valve] }, on);
  const m = segmentMass(model.segments[0]);
  assert.equal(m.masses.metalMass_kg, 0); assert.equal(m.masses.componentMass_kg, 88);
  near(m.masses.fluidMass_kg, 111.83 * 267 / 6000, 0.05, 'water in the valve bore');
  assert.match(defaultsUsed.find((d) => d.field === 'Valve weight').source, /Flanged Gate Valve, DN 150, class 150 \(assumed\)/u);
});

test('the line class is used when given (class 300 gate = 146 kg); a typed valve weight is kept', () => {
  const v300 = pipeSeg('V1', 'B', 'C', 403, { type: 'VALVE', lineClass: { ratingClass: 300 } });
  assert.equal(applyWeightDefaults({ segments: [v300] }, on).model.segments[0].component.componentWeight_kg, 146);
  const typed = pipeSeg('V2', 'B', 'C', 403, { type: 'VALVE', component: { componentWeight_kg: 120 } });
  const out = applyWeightDefaults({ segments: [typed] }, on).model.segments[0];
  assert.equal(out.component.componentWeight_kg, 120); assert.ok(!out.component.weightIncludesBody);
});

test('DN comes from DN, NPS or outside diameter; unknown material stays unresolved with a reason', () => {
  assert.equal(segmentDn({ pipe: { od_mm: 168.3 } }), 150);
  const odd = pipeSeg('S1', 'A', 'B', 1000); odd.pipe.material = 'UNSPECIFIED';
  const { model, diagnostics } = applyWeightDefaults({ segments: [odd] }, on);
  assert.equal(segmentMass(model.segments[0]).incomplete, true);
  assert.ok(diagnostics.some((d) => d.code === 'WEIGHT_DEFAULT_MATERIAL_UNKNOWN'));
});

test('support loads resolve with defaults on, and stay unresolved with them off', () => {
  const node = (id, x) => [id, { id, point: { x_mm: x, y_mm: 0, z_mm: 0 } }];
  const model = {
    nodes: Object.fromEntries([node('A', 0), node('B', 6000), node('C', 12000)]),
    segments: [pipeSeg('S1', 'A', 'B', 6000), pipeSeg('S2', 'B', 'C', 6000)],
    supports: ['A', 'B', 'C'].map((n) => ({ id: `SUP-${n}`, nodeId: n, type: 'support', restraint: { x: true, y: true, z: true } })),
  };
  const r = solveSupportLoads(model, { method: 'THREE_MOMENT', weightDefaults: on });
  const w = 281.43 * 9.80665; // one water-filled span, N
  near(r.supportReactions.find((s) => s.nodeId === 'B').reaction_N, 1.25 * w, 1, 'middle support');
  assert.equal(r.defaultsUsed.length, 10);
  const off = solveSupportLoads(model, { method: 'THREE_MOMENT', weightDefaults: { ...on, enabled: false } });
  assert.equal(off.supportReactions.find((s) => s.nodeId === 'B').reaction_N, null);
  assert.deepEqual(off.defaultsUsed, []);
});

test('S5b: weld-neck and blind flanges weigh what PCD lists; LOADCALC keeps the rest', async () => {
  const at = (type, dn, rating) => { const hit = lookupComponentWeight(type, dn, rating); return [hit?.weight_kg, hit?.source]; };
  assert.deepEqual(at('Weldneck Flange', 150, 150), [10.9, PCD_FLANGE_WEIGHTS]);
  // ASME B16.5 NPS 16 class 150 blind: 1.44 in thick, 23.5 in OD, so about 36.6 x 596.9 mm of steel = 80 kg, less the bolt holes plus the raised face.
  assert.deepEqual(at('Blind Flange', 400, 150), [82, PCD_FLANGE_WEIGHTS]);
  assert.equal(at('Blind Flange', 25, 150)[1], PCD_FLANGE_WEIGHTS);                      // LOADCALC has no blind below DN 50
  assert.equal(at('Blind Flange', 750, 300)[1], LOADCALC_WEIGHTS);                      // PCD stops at NPS 24
  assert.equal(at('Weldneck Flange Series A', 700, 300)[1], LOADCALC_WEIGHTS);
  assert.equal(lookupComponentWeight('Weldneck Flange', 151, 150), null);

  const seg = pipeSeg('F1', 'A', 'B', 89, { type: 'FLANGE', lineClass: { ratingClass: 300 } });
  const { model, defaultsUsed } = applyWeightDefaults({ segments: [seg] }, on);
  assert.equal(model.segments[0].component.componentWeight_kg, 19.1);
  assert.equal(defaultsUsed.find((d) => d.field === 'Flange weight').source, `${PCD_FLANGE_WEIGHTS}: Weldneck Flange, DN 150, class 300`);
  const inline = inlineCatalogRows(150, 'RF').find((r) => r.name === 'Weldneck Flange' && r.rating === 300);
  assert.equal(inline.weight_kg, 19.1); assert.equal(inline.source, PCD_FLANGE_WEIGHTS); assert.ok(inline.length_mm > 0);
});

test('valve weights come from PCD, with LOADCALC only where PCD has no row', () => {
  const at = (type, dn, rating) => { const hit = lookupComponentWeight(type, dn, rating); return [hit?.weight_kg, hit?.source]; };
  assert.deepEqual(at('Flanged Gate Valve', 200, 150), [144, PCD_VALVE_WEIGHTS]);
  assert.deepEqual(at('Flanged Globe Valve', 150, 2500), [770, PCD_VALVE_WEIGHTS]);      // LOADCALC: 990
  assert.deepEqual(at('Lug type Valve', 250, 150), [40, PCD_VALVE_WEIGHTS]);             // LOADCALC: 55
  assert.equal(lookupComponentWeight('Flanged Gate Valve', 151, 150), null);
  // Weights PCD took from LOADCALC.
  assert.deepEqual(at('Flanged Globe Valve', 400, 600), [2074, PCD_LOADCALC_VALVE_WEIGHTS]);
  assert.deepEqual(at('Instrument-ESDV/UZV', 450, 300), [2949, PCD_LOADCALC_VALVE_WEIGHTS]);
  assert.deepEqual(at('Instrument-XCV', 150, 600), [407, PCD_LOADCALC_VALVE_WEIGHTS]);
  assert.deepEqual(at('Triple Offset Flanged Butterfly valve', 80, 150), [30, PCD_LOADCALC_VALVE_WEIGHTS]);
  // LOADCALC's NPS column has 1 1/4 and 1 1/2 the wrong way round; PCD has them right.
  assert.deepEqual([32, 40].map((dn) => at('Instrument-ESDV/UZV', dn, 150)[0]), [22, 28]);
  // The only valve weights still taken from LOADCALC: PCD lists these two sizes without a weight.
  const direct = VALVE_WEIGHT_TYPES.flatMap((type) => master.filter((r) => r.TypeDesc === type && r.DN).filter((r) => at(type, r.DN, r.Rating)[1] === LOADCALC_WEIGHTS).map((r) => [type, r.DN, r.Rating]));
  assert.deepEqual(direct, [['Flanged Swing check Valve', 550, 900], ['Flanged Swing check Valve', 550, 1500]]);
  const { defaultsUsed } = applyWeightDefaults({ segments: [pipeSeg('V1', 'B', 'C', 403, { type: 'VALVE', lineClass: { ratingClass: 300 } })] }, { ...on, valveType: 'Flanged Globe Valve' });
  assert.equal(defaultsUsed.find((d) => d.field === 'Valve weight').source, `${PCD_VALVE_WEIGHTS}: Flanged Globe Valve, DN 150, class 300`);
});

test('the 228 kg NPS 22 globe valve is refused: it is listed lighter than the same valve with butt-weld ends', () => {
  assert.equal(master.find((r) => r.TypeDesc === 'Flanged Globe Valve' && r.DN === 550 && r.Rating === 150)['RF/RTJ KG'], 228);
  const seg = pipeSeg('V1', 'A', 'B', 1000, { type: 'VALVE' }); seg.pipe.nps = null; seg.pipe.dn_mm = 550;
  const { model, diagnostics } = applyWeightDefaults({ segments: [seg] }, { ...on, valveType: 'Flanged Globe Valve' });
  assert.equal(model.segments[0].component.componentWeight_kg, null);
  assert.ok(diagnostics.some((d) => d.code === 'WEIGHT_DEFAULT_COMPONENT_NOT_FOUND' && d.data.dn === 550));
  assert.ok(!inlineCatalogRows(550, 'RF').some((r) => r.name === 'Flanged Globe Valve' && r.rating === 150));
  assert.ok(inlineCatalogRows(550, 'RF').some((r) => r.name === 'Flanged Globe Valve'));
});

test('a ball valve weighs what PCD lists for its bore, never less than its own two flanges', () => {
  const ball = { full: 'Flanged Ball Valve -Full Bore', reduced: 'Flanged Ball Valve-Reduced Bore', short: 'Flanged Ball Valve -Short Pattern' };
  const kg = (type, dn, rating) => lookupComponentWeight(type, dn, rating)?.weight_kg;
  assert.deepEqual(Object.values(ball).map((type) => kg(type, 150, 300)), [227, 143, 82]);
  assert.equal(lookupComponentWeight(ball.full, 150, 300).source, PCD_LOADCALC_VALVE_WEIGHTS);
  assert.equal(lookupComponentWeight(ball.short, 150, 2500), null);                       // no short pattern above class 300
  let compared = 0;
  for (const type of Object.values(ball)) for (const rating of [150, 300, 600, 900, 1500, 2500]) for (const dn of [50, 80, 100, 150, 200, 300, 400, 600]) {
    const flangeKg = lookupComponentWeight('Weldneck Flange', dn, rating)?.weight_kg, valveKg = kg(type, dn, rating);
    if (!flangeKg || !valveKg) continue;
    assert.ok(valveKg >= 2 * flangeKg, `${type} DN ${dn} class ${rating}: ${valveKg} kg, two flanges ${2 * flangeKg} kg`); compared += 1;
  }
  assert.ok(compared > 90, String(compared));
});

const flange = (id, startNode, endNode, extra = {}) => pipeSeg(id, startNode, endNode, 89, { type: 'FLANGE', lineClass: { ratingClass: 300 }, ...extra });
const weigh = (segments, more = {}) => {
  const out = applyWeightDefaults({ segments }, { ...on, addBoltWeights: true, ...more });
  return { ...out, kg: Object.fromEntries(out.model.segments.map((s) => [s.id, s.component.componentWeight_kg])) };
};

test('Add bolt weights is off unless chosen, and a joint gets one bolt set however it is drawn', () => {
  const set = lookupBoltSet(150, 300);
  assert.deepEqual(set, { weight_kg: 4.86, count: 12, size: '3/4', face: 'RF' });
  assert.equal(DEFAULT_WEIGHT_SETTINGS.addBoltWeights, false);
  assert.equal(weigh([flange('F1', 'A', 'B')], { addBoltWeights: false }).kg.F1, 19.1);
  // Alone, or on a valve: the full set. The valve's own weight does not change.
  const valve = pipeSeg('V1', 'B', 'C', 403, { type: 'VALVE', lineClass: { ratingClass: 300 } });
  const onValve = weigh([flange('F1', 'A', 'B'), valve, flange('F2', 'C', 'D')]);
  near(onValve.kg.F1, 19.1 + 4.86, 1e-9, 'flange on a valve'); near(onValve.kg.F2, 19.1 + 4.86, 1e-9, 'other side'); assert.equal(onValve.kg.V1, 146);
  // A pair shares one set, with or without a gasket between.
  const pair = weigh([flange('F1', 'A', 'B'), flange('F2', 'B', 'C')]);
  near(pair.kg.F1 + pair.kg.F2, 2 * 19.1 + 4.86, 1e-9, 'pair');
  const gasket = weigh([flange('F1', 'A', 'B'), pipeSeg('G', 'B', 'C', 4, { type: 'GASKET' }), flange('F2', 'C', 'D')]);
  near(gasket.kg.F1 + gasket.kg.F2, 2 * 19.1 + 4.86, 1e-9, 'pair with a gasket');
  assert.match(pair.defaultsUsed.find((d) => d.field === 'Bolt weight').source, /12 bolts 3\/4 in with nuts, DN 150, class 300, RF; half the set/u);
  near(weigh([flange('F1', 'A', 'B', { lineClass: { ratingClass: 300, faceType: 'RTJ' } })]).kg.F1, 19.1 + 5.36, 1e-9, 'ring joint');
});

test('bolts are added to PCD flange weights only: not to a typed weight, nor to a LOADCALC one', () => {
  assert.equal(weigh([flange('F1', 'A', 'B', { component: { componentWeight_kg: 25 } })]).kg.F1, 25);
  const placed = (kg) => flange('F1', 'A', 'B', { propertySource: PCD_FLANGE_WEIGHTS, component: { componentWeight_kg: kg, weightIncludesBody: true } });
  near(weigh([placed(19.1)]).kg.F1, 19.1 + 4.86, 1e-9, 'placed from the catalog');
  assert.equal(weigh([placed(30)]).kg.F1, 30);
  const big = flange('F1', 'A', 'B'); big.pipe.nps = null; big.pipe.dn_mm = 750;
  const r = weigh([big], { flangeType: 'Blind Flange' });
  assert.equal(r.kg.F1, lookupComponentWeight('Blind Flange', 750, 300).weight_kg);
  assert.ok(!r.defaultsUsed.some((d) => d.field === 'Bolt weight'));
});

test('the PCD bolt sets: a hand check, and LOADCALC flange weights are PCD plus half a set', () => {
  // NPS 8 class 150: 8 studs 3/4 in x 110 mm (about 0.93 of the bolt diameter over the threads) and 16 nuts of 0.088 kg.
  const hand = 8 * (Math.PI / 4) * (0.93 * 1.905) ** 2 * 11 * 0.00785 + 16 * 0.088;
  near(lookupBoltSet(200, 150).weight_kg, hand, 0.12, 'bolt set, kg');
  const shares = master.filter((r) => r.TypeDesc === 'Weldneck Flange' && r.DN >= 80 && r['RF/RTJ KG'] > 0).flatMap((r) => {
    const hit = lookupComponentWeight(r.TypeDesc, r.DN, r.Rating), set = lookupBoltSet(r.DN, r.Rating);
    return hit?.source === PCD_FLANGE_WEIGHTS && set ? [(r['RF/RTJ KG'] - hit.weight_kg) / set.weight_kg] : [];
  }).sort((a, b) => a - b);
  assert.ok(shares.length >= 70); near(shares[Math.floor(shares.length / 2)], 0.5, 0.02, 'median share of a bolt set');
});

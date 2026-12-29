// CAESAR II ACCDB to UXML (docs/ACCDB_TO_UXML.md), on a small made-up model in the shape of CAESAR's INPUT_* tables.
import test from 'node:test';
import assert from 'node:assert/strict';
import { accdbTablesToUxml, readAccdbTables } from '../src/core/geometry/adapters/accdbToUxml.js';
import { sourceOrientation } from '../src/core/geometry/projectFrame.js';
import { prepareSourceImport } from '../src/core/geometry/adapters/prepareSourceImport.js';
import { buildSketchAnalysisInput } from '../src/sketcher/adapters/sketchAnalysisInput.js';
import { fromUxmlXml, toUxmlXml } from '../src/vendors/pcd/src/index.js';
import { coordinateReviewMessage, ACCDB_COORDINATE_CONFLICT } from '../src/core/geometry/adapters/accdbNodeCoordinates.js';
import { problems } from '../src/vendors/uxml-axes/uxml-axes.mjs';

const NO = -1.01010000705719, SHA = 'a'.repeat(64);
const METRIC = { LENGTH: 'mm.', TEMP: 'C', CLENGTH: 25.399999618530273, CDIAMETER: 25.399999618530273, CTHICKNESS: 25.399999618530273, CFORCE: 4.4482197761535645, CPRESSURE: 6.8947601318359375, CEMOD: 6.8947601318359375, CPDENS: 0.02768000029027462, CIDENS: 0.02768000029027462, CFDENS: 0.02768000029027462, CTRANS: 1.751270055770874 };
const el = (ELEMENTID, FROM_NODE, TO_NODE, more = {}) => ({ ELEMENTID, FROM_NODE, TO_NODE, DIAMETER: NO, WALL_THICK: NO, MODULUS: NO, HOT_MOD1: NO, POISSONS: NO, TEMP_EXP_C1: NO, PRESSURE1: NO, PIPE_DENSITY: NO, FLUID_DENSITY: NO, INSUL_THICK: NO, INSUL_DENSITY: NO, CORR_ALLOW: NO, BEND_PTR: 0, RIGID_PTR: 0, REDUCER_PTR: 0, REST_PTR: 0, MATERIAL_NAME: '', ...more });
const xyz = { 10: [0, 0, 0], 20: [3000, 0, 0], 30: [3000, 4000, 0], 40: [3000, 4000, 2000], 50: [3000, 4000, 2500], 60: [3000, 4000, 4000] };
const at = (a, b, pos = xyz) => ({ FROM_NODE: a, TO_NODE: b, FROM_NODE_X: pos[a][0], FROM_NODE_Y: pos[a][1], FROM_NODE_Z: pos[a][2], TO_NODE_X: pos[b][0], TO_NODE_Y: pos[b][1], TO_NODE_Z: pos[b][2] });
const hold = (NODE_NUM, RES_TYPEID, REST_PTR, cosines = [0, 0, 0], more = {}) => ({ NODE_NUM, RES_TYPEID, REST_PTR, XCOSINE: cosines[0], YCOSINE: cosines[1], ZCOSINE: cosines[2], GAP: NO, STIFFNESS: NO, FRIC_COEF: NO, CNODE: NO, ...more });
/** 10-20 level, 20-30 riser, 30-40 level along source Z, 40-50 valve, 50-60 reducer to nothing. Y is up. */
const tables = (more = {}) => ({
  INPUT_UNITS: [METRIC], INPUT_CONTROL: [{ NUMELT: 5, VERT_I: 0, VERT_J: 1, VERT_K: 0, NORTH_X: -1, NORTH_Y: 0, NORTH_Z: 0, VERSION: 'CAESAR II 14.00' }],
  INPUT_BASIC_ELEMENT_DATA: [
    el(1, 10, 20, { DIAMETER: 273.04998779296875, WALL_THICK: 9.270999908447266, MODULUS: 203395328, HOT_MOD1: 203395328, POISSONS: 0.292, TEMP_EXP_C1: 120, PRESSURE1: 1000, PIPE_DENSITY: 0.00783, FLUID_DENSITY: 0.001, CORR_ALLOW: 1, BEND_PTR: 1, REST_PTR: 1, MATERIAL_NAME: 'A106 Grade B' }),
    el(2, 20, 30, { BEND_PTR: 2 }), el(3, 30, 40, { REST_PTR: 2 }), el(4, 40, 50, { RIGID_PTR: 1 }), el(5, 50, 60, { REDUCER_PTR: 1 })],
  INPUT_NODAL_COORDINATES: [at(10, 20), at(20, 30), at(30, 40), at(40, 50), at(50, 60)],
  INPUT_BENDS: [{ BEND_PTR: 1, RADIUS: 381, TYPE: 0, KFACTOR: NO, NUM_MITER: NO }, { BEND_PTR: 2, RADIUS: 381, TYPE: 1, KFACTOR: NO, NUM_MITER: NO }],
  INPUT_RIGIDS: [{ RIGID_PTR: 1, RIGID_WGT: 1961.33, RIGID_TYPE: 'Valve' }],
  INPUT_REDUCERS: [{ RED_PTR: 1, DIAMETER2: 219.0749969482422, THICKNESS2: 8.178799629211426 }],
  INPUT_RESTRAINTS: [hold(10, 1, 1), hold(40, 14, 2, [0, 1, 0], { GAP: 3, FRIC_COEF: 0.3 }), hold(40, 8, 2, [1, 0, 0]), hold(40, 9, 2, [0, 0, 1])],
  ...more });
const convert = (more, source = { sha256: SHA, fileName: 'demo.accdb' }) => accdbTablesToUxml(tables(more), source);
const part = (doc, id) => doc.components.find((c) => c.id === id);
const point = (doc, id) => { const p = doc.anchors.find((a) => a.id === id).point; return [p.x, p.y, p.z]; };
const rowsOf = (doc, id) => { const { additionalRestraints = [], ...first } = doc.supports.find((s) => s.componentId === id).restraint; return [first, ...additionalRestraints]; };
const open = (more) => prepareSourceImport('uxml', toUxmlXml(convert(more).doc));

test('positions turn from Y up to the stored Z up, and the header says so', () => {
  const { doc, summary } = convert();
  assert.deepEqual(point(doc, 'E2:EP2'), [3000, 0, 4000]);
  assert.deepEqual(point(doc, 'E5:EP2'), [3000, -4000, 4000]);
  assert.deepEqual(doc.header.axes.source, { format: 'CAESAR_ACCDB', up: '+Y', map: 'X,-Z,Y', plantNorth: '-X' });
  assert.deepEqual(problems(doc), []);
  assert.deepEqual([summary.elements, summary.nodes, summary.bends, summary.supports, summary.restraintRows, summary.notes], [5, 6, 2, 2, 4, []]);
});

test('a Z-up database is not turned; another axis is refused', () => {
  const control = { NUMELT: 5, VERT_I: 0, VERT_J: 0, VERT_K: 1 };
  assert.deepEqual(point(convert({ INPUT_CONTROL: [control] , INPUT_RESTRAINTS: [] }).doc, 'E5:EP2'), [3000, 4000, 4000]);
  assert.throws(() => convert({ INPUT_CONTROL: [{ ...control, VERT_K: 0, VERT_I: 1 }] }), /vertical axis/);
});

test('sizes, process values, bends, the valve weight and the reducer reach the Sketcher', () => {
  const s = open(), seg = (id) => s.segments.find((x) => x.id === id).properties;
  assert.equal(seg('E1').od_mm, 273.05);
  assert.equal(seg('E3').wall_mm, 9.271); // blank in the file: the value of the element before
  assert.equal(seg('E3').sourceProcess.temperature_C, 120);
  assert.equal(seg('E3').sourceProcess.pressure_MPa, 1);
  assert.equal(seg('E3').sourceProcess.metalDensity_kg_m3, 7830);
  assert.ok(Math.abs(seg('E4').component.componentWeight_kg - 200) < 1e-9);
  assert.equal(seg('E4').sourceStiffness.section.wall_mm, 92.71);
  assert.equal(seg('E5').sourceReducer.outletOdMm, 219.075);
  const elbows = Object.values(s.nodes).flatMap((n) => n.meta?.uxmlElbows ?? []);
  assert.deepEqual(elbows.map((e) => e.tangents), [[[2619, 0, 0], [3000, 0, 381]], [[3000, 0, 3619], [3000, -381, 4000]]]);
});

test('supports are written in the contract\'s words, on the pipe that carries them', () => {
  const { doc } = convert();
  assert.deepEqual(rowsOf(doc, 'S10'), [{ kind: 'ANCHOR', frame: 'GLOBAL', direction: null, unilateral: false }]);
  assert.deepEqual(rowsOf(doc, 'S40'), [
    { kind: 'REST', frame: 'GLOBAL', direction: 'Z', unilateral: true, gap: 3, frictionCoefficient: 0.3 },
    { kind: 'GUIDE', frame: 'PIPE', direction: 'LATERAL', unilateral: false }, { kind: 'LINESTOP', frame: 'PIPE', direction: 'AXIAL', unilateral: false }]);
  assert.equal(doc.supports.find((s) => s.componentId === 'S40').hostCandidates[0].componentId, 'E3');
  const node = Object.values(open().nodes).find((x) => x.meta?.uxmlSupportRecords?.[0]?.componentId === 'S40');
  // A guide holds the vertical and the sideways direction by its type; the line stop adds the pipe's axis (source Z).
  assert.deepEqual([node.supportType, node.restraint], ['guide', { y: true }]);
});

test('at a corner the direction numbers choose the pipe; when none fits, the direction is unknown and named', () => {
  const stop = (cosines) => convert({ INPUT_RESTRAINTS: [hold(20, 9, 1, cosines)] });
  assert.equal(stop([1, 0, 0]).doc.supports[0].hostCandidates[0].componentId, 'E1');
  assert.equal(stop([0, 1, 0]).doc.supports[0].hostCandidates[0].componentId, 'E2');
  const none = stop([0, 0, 1]);
  assert.deepEqual(none.doc.supports[0].hostCandidates, []);
  assert.match(none.summary.notes.join(' '), /at 20 fits no pipe/);
});

test('a rest that also holds X and Y sideways retains projected holds but unrepresented gap prevents solve', () => {
  const s = open({ INPUT_RESTRAINTS: [hold(10, 1, 1), hold(40, 14, 2, [0, 1, 0]), hold(40, 2, 2, [1, 0, 0], { GAP: 5 }), hold(50, 4, 2, [0, 0, 1])] });
  const at40 = Object.values(s.nodes).find((x) => x.meta?.uxmlSupportRecords?.[0]?.componentId === 'S40').restraint;
  assert.deepEqual(at40, { x: true }); // the rest holds the vertical by its type
  const at50 = Object.values(s.nodes).find((x) => x.meta?.uxmlSupportRecords?.[0]?.componentId === 'S50').restraint;
  assert.deepEqual(at50, { x: false, y: true, z: false });
  const said = s.diagnostics.map((d) => d.message).join(' ');
  assert.match(said, /gap sideways in the file; 3D Calc holds them without it: S40/);
  assert.match(said, /S50 holds Y only; it does not carry weight/);
  const input=buildSketchAnalysisInput(s);
  assert.equal(input.settings.deferRun,true);
  assert.ok(input.settings.sourceDiagnostics.some(d=>d.code==='ANALYSIS_SOURCE_MECHANICS_HOLD'&&d.message.includes('S40')&&d.message.includes('5 mm')));
});

test('a CAESAR guide (type 8) without a rest carries no weight, in a Z-up and a Y-up project; a rod beside it keeps the weight', () => {
  const guideAt40 = (rows, options) => { const s = prepareSourceImport('uxml', toUxmlXml(convert({ INPUT_RESTRAINTS: [hold(10, 1, 1), ...rows] }).doc), options); return { node: Object.values(s.nodes).find((x) => x.meta?.uxmlSupportRecords?.[0]?.componentId === 'S40'), said: s.diagnostics.map((d) => d.message).join(' ') }; };
  const guide = hold(40, 8, 2, [1, 0, 0]), zUp = guideAt40([guide]);
  assert.deepEqual([zUp.node.supportType, zUp.node.restraint], ['guide', { z: false }]);
  assert.match(zUp.said, /sideways only and carry no weight: S40/);
  const yUp = guideAt40([guide], { verticalAxis: 'Y', orientation: sourceOrientation('Z', 'Y') });
  assert.deepEqual([yUp.node.supportType, yUp.node.restraint], ['guide', { y: false }]);
  const rod = guideAt40([guide, hold(40, 55, 2, [0, 1, 0])]); // type 55 is kept by its CAESAR name
  assert.notEqual(rod.node.restraint.z, false);
  assert.match(rod.said, /keep carrying weight.*S40 \(YSPR\)/);
});

test('what cannot be carried is kept by name and said, never turned into another support', () => {
  const { doc, summary } = convert({ INPUT_RESTRAINTS: [hold(10, 55, 1, [0, 1, 0]), hold(40, 3, 2, [0, 1, 0], { CNODE: 41 }), hold(99, 1, 3)], INPUT_HANGERS: [{ NODE: 30 }], INPUT_DISPLMNT: [{ DX: 5 }, { DX: NO }], INPUT_FORCMNT: [{ FX: 0, FY: NO }] });
  assert.equal(rowsOf(doc, 'S10')[0].kind, 'YSPR');
  assert.equal(rowsOf(doc, 'S40')[0].kind, 'Y');
  assert.equal(rowsOf(doc, 'S30')[0].kind, 'SPRING');
  assert.deepEqual(problems(doc), []);
  const said = summary.notes.join('\n');
  for (const text of ['YSPR at 10', '40 to 41', 'left out: 99', '1 hanger(s)', 'Not carried over: 1 imposed movement row(s).']) assert.ok(said.includes(text), text + '\n' + said);
  const s = prepareSourceImport('uxml', toUxmlXml(doc));
  assert.equal(buildSketchAnalysisInput(s).settings.deferRun, true);
});

test('single-precision noise is one node; a real second position, a zero length and a missing node are refused', () => {
  const far = Object.fromEntries(Object.entries(xyz).map(([k, [x, y, z]]) => [k, [x, y, z - 27711]]));
  const list = [at(10, 20, far), at(20, 30, far), at(30, 40, far), at(40, 50, far), at(50, 60, far)];
  list[1].FROM_NODE_Y += 0.0009765625;
  assert.equal(convert({ INPUT_NODAL_COORDINATES: list }).summary.nodes, 6);
  list[1].FROM_NODE_Y += 1;
  assert.throws(() => convert({ INPUT_NODAL_COORDINATES: list }), /two positions for node 20/);
  assert.throws(() => convert({ INPUT_NODAL_COORDINATES: list.slice(2) }), /E1 has no coordinates/);
  assert.throws(() => convert({ INPUT_NODAL_COORDINATES: [at(10, 20), at(20, 30, { ...xyz, 30: xyz[20] })] }), /E2 .*no length/);
});

// Synthetic loop with distinct, individually valid coordinate rows and a closure gap at each node.
// Node IDs mirror the reported error only; no customer ACCDB or coordinates are in this fixture.
function disputedLoop() {
  const a = 2885, b = 3210, c = 3435;
  const rows = [
    at(a, b, { [a]: [0, 0, 0], [b]: [1000, 0, 0] }),
    at(b, c, { [b]: [1000, 8, 0], [c]: [0, 1000, 0] }),
    at(c, a, { [c]: [0, 1010, 0], [a]: [0, 0, 6] }),
  ];
  const basic = rows.map((r, i) => el(i + 1, r.FROM_NODE, r.TO_NODE, {
    ...(i === 0 ? { DIAMETER: 273.05, WALL_THICK: 9.27, REST_PTR: 1 } : {}),
    ...Object.fromEntries(['X', 'Y', 'Z'].map(k => ['DELTA_' + k, r['TO_NODE_' + k] - r['FROM_NODE_' + k]])),
  }));
  return tables({ INPUT_BASIC_ELEMENT_DATA: basic, INPUT_NODAL_COORDINATES: rows,
    INPUT_CONTROL: [{ NUMELT: 3, VERT_I: 0, VERT_J: 1, VERT_K: 0 }],
    INPUT_RESTRAINTS: [hold(b, 1, 1)], INPUT_BENDS: [], INPUT_REDUCERS: [], INPUT_RIGIDS: [] });
}

test('verified loop gaps are reviewable; strict import does not guess a coordinate', () => {
  assert.throws(() => accdbTablesToUxml(disputedLoop()), error => {
    assert.equal(error.code, ACCDB_COORDINATE_CONFLICT);
    const { nodes } = error.reconciliation;
    assert.deepEqual(nodes.map(n => n.nodeId), [2885, 3210, 3435]);
    assert.deepEqual(nodes.map(n => n.maxGapMm), [6, 8, 10]);
    assert.deepEqual(nodes.map(n => n.maxMovementMm), [3, 4, 5]);
    assert.match(coordinateReviewMessage(error.reconciliation), /Node 3210: gap 8.00 mm; maximum endpoint movement 4.00 mm/);
    return true;
  });
});

test('approved loop reconciliation shares one stored point per node and saves source custody', () => {
  const t = disputedLoop(), options = { reconcileCoordinateConflicts: true };
  const { doc, summary } = accdbTablesToUxml(t, {}, options);
  assert.deepEqual([summary.elements, summary.nodes, summary.supports, summary.restraintRows], [3, 3, 1, 1]);
  assert.deepEqual(point(doc, 'E1:EP1'), [0, -3, 0]);
  assert.deepEqual(point(doc, 'E1:EP2'), [1000, 0, 4]);
  assert.deepEqual(point(doc, 'E2:EP1'), point(doc, 'E1:EP2'));
  assert.deepEqual(point(doc, 'E2:EP2'), [0, 0, 1005]);
  assert.deepEqual(point(doc, 'E3:EP1'), point(doc, 'E2:EP2'));
  assert.deepEqual(point(doc, 'E3:EP2'), point(doc, 'E1:EP1'));
  assert.deepEqual(point(doc, 'S3210:SUPPORT_POINT'), point(doc, 'E1:EP2'));
  assert.deepEqual(problems(doc), []);
  assert.match(summary.notes.join(' '), /2885, 3210, 3435.*Largest source gap 10.00 mm/);
  const receipt = summary.coordinateReconciliation;
  assert.equal(receipt.method, 'MEAN_DISTINCT_POSITIONS');
  assert.deepEqual(receipt.nodes[1].observations.map(o => o.sourceCoordinates), [[1000, 0, 0], [1000, 8, 0]]);
  assert.deepEqual(receipt.nodes[1].affectedElementIds, ['1', '2']);
  const xml = toUxmlXml(doc);
  assert.deepEqual(fromUxmlXml(xml).header.accdbCoordinateReconciliation, receipt);
  const s = prepareSourceImport('uxml', xml);
  assert.deepEqual([Object.keys(s.nodes).length, s.segments.length], [3, 3]);
  assert.match(s.diagnostics.map(d => d.message).join(' '), /ACCDB loop-closure coordinates reconciled/);
  assert.deepEqual(s.sourceModel.coordinateReconciliation, receipt);
  assert.equal(buildSketchAnalysisInput(s).settings.deferRun, true);
  const reversed = accdbTablesToUxml({ ...t, INPUT_NODAL_COORDINATES: [...t.INPUT_NODAL_COORDINATES].reverse() }, {}, options);
  assert.deepEqual(reversed.doc.anchors, doc.anchors);
});

test('consent cannot force a non-loop duplicate or a loop with unverified element displacements', () => {
  const options = { reconcileCoordinateConflicts: true };
  const t = tables();
  t.INPUT_NODAL_COORDINATES[1].FROM_NODE_Y += 2;
  assert.throws(() => accdbTablesToUxml(t, {}, options), /no verified closed loop/);
  const loop = disputedLoop();
  loop.INPUT_BASIC_ELEMENT_DATA[0].DELTA_X += 50;
  assert.throws(() => accdbTablesToUxml(loop, {}, options), /no verified closed loop/);
  delete loop.INPUT_BASIC_ELEMENT_DATA[0].DELTA_X;
  assert.throws(() => accdbTablesToUxml(loop, {}, options), /no verified closed loop/);
});

test('inch, pound and Fahrenheit databases give the same model', () => {
  const inch = (v) => (v === NO ? v : v / 25.4), basic = tables().INPUT_BASIC_ELEMENT_DATA;
  const US = { ...METRIC, LENGTH: 'in.', TEMP: 'F', CLENGTH: 1, CDIAMETER: 1, CTHICKNESS: 1, CFORCE: 1, CPRESSURE: 1, CEMOD: 1 };
  const pos = Object.fromEntries(Object.entries(xyz).map(([k, p]) => [k, p.map(inch)]));
  const { doc } = convert({ INPUT_UNITS: [US], INPUT_NODAL_COORDINATES: [at(10, 20, pos), at(20, 30, pos), at(30, 40, pos), at(40, 50, pos), at(50, 60, pos)],
    INPUT_BASIC_ELEMENT_DATA: [{ ...basic[0], DIAMETER: 10.75, WALL_THICK: 0.365, TEMP_EXP_C1: 248, PRESSURE1: 145.0377 }, ...basic.slice(1)], INPUT_RESTRAINTS: [] });
  assert.deepEqual(point(doc, 'E5:EP2'), [3000, -4000, 4000]);
  const raw = part(doc, 'E1').rawAttributes;
  assert.deepEqual([raw['OUTSIDE-DIAMETER'], raw['WALL-THICKNESS'], raw['TEMPERATURE-1']], [273.05, 9.271, '120 C']);
  assert.ok(Math.abs(parseFloat(raw['PRESSURE-1']) - 1000) < 0.01);
});

test('a reducer with a blank far end takes the size of the pipe that follows; without one it is named', () => {
  const blank = { INPUT_REDUCERS: [{ RED_PTR: 1, DIAMETER2: 0, THICKNESS2: 0 }] };
  assert.match(convert(blank).summary.notes.join(' '), /1 reducer\(s\) is not in the file: E5/);
  const list = tables(), more = { ...blank, INPUT_BASIC_ELEMENT_DATA: [...list.INPUT_BASIC_ELEMENT_DATA, el(6, 60, 70, { DIAMETER: 219.075, WALL_THICK: 8.179 })], INPUT_NODAL_COORDINATES: [...list.INPUT_NODAL_COORDINATES, at(60, 70, { ...xyz, 70: [3000, 4000, 5000] })] };
  const g = part(convert(more).doc, 'E5').derived.engineeringGeometry.directedReducer;
  assert.deepEqual([g.outletOdMm, g.outletWallMm, g.wallBasis], [219.075, 8.179, 'UNIQUE_MATCHING_DOWNSTREAM']);
});

test('a file that is not a database is refused in plain words', async () => {
  await assert.rejects(readAccdbTables(new Uint8Array(8192)), /could not be opened as an Access database/);
});

test('rounded adjacent source bends retain equal tangents and nominal radius without overlap', async () => {
  const pos={10:[0,0,0],20:[152,0,0],30:[152,304,0],40:[304,304,0]};
  const t=tables({
    INPUT_BASIC_ELEMENT_DATA:[el(1,10,20,{DIAMETER:114.3,WALL_THICK:6,BEND_PTR:1}),el(2,20,30,{BEND_PTR:2}),el(3,30,40)],
    INPUT_NODAL_COORDINATES:[at(10,20,pos),at(20,30,pos),at(30,40,pos)],
    INPUT_BENDS:[{BEND_PTR:1,RADIUS:152.4,TYPE:0},{BEND_PTR:2,RADIUS:152.4,TYPE:0}],
    INPUT_RESTRAINTS:[],INPUT_CONTROL:[{NUMELT:3,VERT_J:1}],INPUT_REDUCERS:[],INPUT_RIGIDS:[],
  });
  const {doc,summary}=accdbTablesToUxml(t);
  assert.equal(summary.bends,2); assert.equal(summary.roundedBends,2);
  for(const id of ['BEND-1','BEND-2']){
    assert.equal(part(doc,id).rawAttributes['ACCDB-NOMINAL-BEND-RADIUS-MM'],152.4);
    const c=point(doc,id+':CP'), dist=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
    assert.ok(Math.abs(dist(c,point(doc,id+':EP1'))-dist(c,point(doc,id+':EP2')))<1e-5);
  }
  assert.ok(point(doc,'BEND-2:EP1')[2]-point(doc,'BEND-1:EP2')[2]>=.019);
  const sketch=prepareSourceImport('uxml',toUxmlXml(doc));
  assert.equal(buildSketchAnalysisInput(sketch).settings.deferRun,true);
  const {planElbows}=await import('../src/3d-analysis/view/elbowGeometry.js');
  const nodes=Object.fromEntries(Object.entries(sketch.nodes).map(([id,n])=>[id,{...n,rawProperties:{sketcherSourceMeta:n.meta}}]));
  const segments=sketch.segments.map(s=>({...s,...s.properties,compType:s.type??s.properties.type}));
  const plan=planElbows({nodes,segments});
  assert.equal(plan.arcs.length,2); assert.equal(plan.sharp.length,0);assert.ok(plan.arcs.every(a=>a.solverReason===null));
  const {elbowArcs}=await import('../src/3d-analysis/solvers/pcdArcs.js');
  const geo={nodes:Object.entries(nodes).map(([id,n])=>({id,x:n.pos[0],y:n.pos[1],z:n.pos[2]})),segments:segments.map(s=>({id:s.id,type:'PIPE',startNodeId:s.startNode,endNodeId:s.endNode,meta:{pipe:{od_mm:s.od_mm,wall_mm:s.wall_mm},massKg:1}}))};
  const sourceElbows=new Map(Object.entries(nodes).filter(([,n])=>n.meta.uxmlElbows).map(([id,n])=>[id,n.meta.uxmlElbows]));
  const solved=elbowArcs(geo,{sourceElbows,useSourceProcess:false});
  assert.equal(solved.geometry.segments.filter(s=>s.type==='ELBOW').length,2);
  // A genuinely undersized leg must still be rejected.
  t.INPUT_BENDS[0].RADIUS=170;
  assert.equal(accdbTablesToUxml(t).summary.bends,1);
});

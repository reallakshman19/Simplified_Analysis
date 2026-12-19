// How this app follows the shared UXML contract uxml-axes/1 (docs/UXML_AXES.md). The contract's own cases
// are in src/vendors/uxml-axes; these tests cover the app's reader, exporter and drawing.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fromUxmlXml, toUxmlXml } from '../src/vendors/pcd/src/index.js';
import { axesBlock, problems } from '../src/vendors/uxml-axes/uxml-axes.mjs';
import { uxmlToCanonical } from '../src/core/geometry/adapters/uxmlToCanonical.js';
import { prepareSourceImport } from '../src/core/geometry/adapters/prepareSourceImport.js';
import { sourceRestraintGlyphs } from '../src/core/geometry/adapters/sourceRestraintGlyphs.js';
import { sourceOrientation } from '../src/core/geometry/projectFrame.js';
import { exportEditedUxml } from '../src/sketcher/adapters/exportEditedUxml.js';

const wt01 = readFileSync(new URL('./fixtures/uxml/editor-wt01-c2.uxml', import.meta.url), 'utf8');
const parse = (text) => fromUxmlXml(text.trim());
const span = (points) => [0, 1, 2].map((i) => Math.round(Math.max(...points.map((p) => p[i])) - Math.min(...points.map((p) => p[i]))));
const anchorSpan = (g) => span(g.anchors.map((a) => [a.point.x, a.point.y, a.point.z]));
const nodeSpan = (s) => span(Object.values(s.nodes).map((n) => n.pos));
const near = (a, b) => a.every((x, i) => Math.abs(x - b[i]) < 1e-6);
const row = (kind, frame, direction, unilateral, more = {}) => ({ kind, frame, direction, unilateral, gap: null, stiffness: null, ...more });

/** Two pipes A-B-C (EP1, EP2) with one support record at the given point. */
function model({ a = [0, 0, 0], b = [4000, 0, 0], c = [8000, 0, 0], at = b, restraint, hosts = ['P1'], header = { axes: axesBlock('TEST', '+Z') }, attrs = {}, supportKind = restraint?.kind ?? '' }) {
  const P = (p) => ({ x: p[0], y: p[1], z: p[2] });
  const pipe = (id, p, q) => ({ component: { id, type: 'PIPE', bore: 200, boreUnit: 'MM', rawAttributes: { SCHEDULE: '40' }, derived: {}, anchorIds: [id + ':1', id + ':2'] },
    anchors: [{ id: id + ':1', componentId: id, role: 'EP1', point: P(p) }, { id: id + ':2', componentId: id, role: 'EP2', point: P(q) }] });
  const pipes = [pipe('P1', a, b), pipe('P2', b, c)];
  return { header, units: { coordinates: 'MM', bore: 'MM' }, ports: [], segments: [], topologyHints: [], sources: [],
    components: [...pipes.map((p) => p.component), { id: 'S', name: 'S', type: 'SUPPORT', rawAttributes: attrs, derived: {}, anchorIds: ['S:p'] }],
    anchors: [...pipes.flatMap((p) => p.anchors), { id: 'S:p', componentId: 'S', role: 'SUPPORT_POINT', point: P(at) }],
    supports: [{ id: 'S:SUPPORT', componentId: 'S', supportKind, restraint, hostCandidates: hosts.map((componentId) => ({ componentId, stationMm: 0, confidence: 'EXPLICIT_ENGINEERING' })) }] };
}
const open = (g, options) => prepareSourceImport('uxml', toUxmlXml(g), options);
const supportNode = (s) => Object.entries(s.nodes).find(([, n]) => n.meta?.uxmlSupportRecords?.length);
function drawn(g, verticalAxis = 'Z') {
  const s = open(g, { verticalAxis }), [id, node] = supportNode(s);
  return sourceRestraintGlyphs(id, node, s.nodes, s.segments, verticalAxis).items;
}

test('a real file without the block: read as Z up with a warning, saved with the block and nothing else moved', () => {
  const g = parse(wt01), s = prepareSourceImport('uxml', wt01);
  assert.deepEqual(anchorSpan(g), [7000, 8000, 3000]);
  assert.deepEqual(nodeSpan(s), [7000, 8000, 3000]);
  assert.match(s.diagnostics[0].message, /^AXES_NOT_STATED/);
  const out = exportEditedUxml(s), saved = parse(out.text);
  assert.deepEqual(saved.header, { ...g.header, axes: axesBlock('UXML without axes', '+Z') });
  assert.deepEqual(anchorSpan(saved), [7000, 8000, 3000]);
  assert.deepEqual(problems(saved), []);
  assert.deepEqual(out.contractProblems, []);
  const withoutHeader = (t) => t.replace(/<Header data="[^"]*"\/>/u, '');
  assert.equal(withoutHeader(out.text), withoutHeader(wt01));
  // Saved and opened again: stated, no warning, the same model.
  const again = prepareSourceImport('uxml', out.text);
  assert.ok(!again.diagnostics.some((d) => /AXES/.test(d.message)));
  assert.deepEqual(again.nodes, s.nodes);
  assert.equal(exportEditedUxml(again).text, out.text);
});

test('kept on open and save: the block, a LIMITSTOP row and an unknown header field', () => {
  const g = model({ restraint: row('LIMITSTOP', 'PIPE', 'AXIAL', false), header: { note2: { kept: [1, '"<&>"'] }, axes: axesBlock('CII 11.0', '+Y', '-Z') } });
  const text = toUxmlXml(g);
  assert.equal(exportEditedUxml(prepareSourceImport('uxml', text)).text, text);
});

test('refused by name: a mirror image, a stored Y up, and an InputXML-made file without the block', () => {
  const axes = axesBlock('X', '+Y'), bad = (header, sources = []) => () => uxmlToCanonical('', { graph: { ...model({ restraint: {} }), header, sources } });
  assert.throws(bad({ axes: { ...axes, source: { ...axes.source, map: 'X,Z,Y' } } }), { code: 'AXES_MAP_WRONG' });
  assert.throws(bad({ axes: { ...axes, stored: { ...axes.stored, up: '+Y' } } }), { code: 'AXES_STORED_NOT_Z_UP' });
  assert.throws(bad({}, [{ format: 'CAESARII_INPUTXML' }]), (e) => e.code === 'AXES_MISSING_INPUTXML' && /Convert the InputXML to UXML again/.test(e.message));
});

test('a Y-up project gets the plant standing up, not on its side, and exports the stored axes', () => {
  const z = prepareSourceImport('uxml', wt01), y = prepareSourceImport('uxml', wt01, { verticalAxis: 'Y' });
  assert.deepEqual(nodeSpan(y), [7000, 3000, 8000]);
  for (const [id, n] of Object.entries(z.nodes)) assert.ok(near(y.nodes[id].pos, [n.pos[0], n.pos[2], -n.pos[1]]), id);
  assert.equal(y.sourceModel.sourceFrame.verticalAxis, 'Z');
  assert.deepEqual(y.sourceModel.appliedOrientation, sourceOrientation('Z', 'Y'));
  assert.equal(exportEditedUxml(y).text, exportEditedUxml(z).text);
  assert.throws(() => prepareSourceImport('uxml', wt01, { orientation: sourceOrientation('Y', 'Z') }), /always stores Z up/);
});

test('drawing: guides and line stops follow the pipe, rests stay vertical', () => {
  const dir = (g, axis) => drawn(g, axis).map((i) => i.dirs ?? (i.dir ? [i.dir] : []));
  const same = (got, want) => assert.ok(got.length === want.length && want.every((w, i) => near(got[i], w) || near(got[i].map((x) => -x), w)), JSON.stringify(got));
  const slope = { a: [0, 0, 0], b: [3000, 0, 4000], c: [6000, 0, 8000] }, riser = { a: [0, 0, 0], b: [0, 0, 2000], c: [0, 0, 5000] };
  const guide = row('GUIDE', 'PIPE', 'LATERAL', false), stop = row('LINESTOP', 'PIPE', 'AXIAL', false), rest = row('REST', 'GLOBAL', 'Z', true);
  same(dir(model({ restraint: guide }))[0], [[0, 1, 0]]);
  same(dir(model({ ...slope, restraint: guide }))[0], [[0, 1, 0]]);
  same(dir(model({ ...slope, restraint: stop }))[0], [[0.6, 0, 0.8]]);
  assert.ok(near(dir(model({ ...slope, restraint: rest }))[0][0], [0, 0, 1]));
  same(dir(model({ ...riser, restraint: guide }))[0], [[1, 0, 0], [0, 1, 0]]);
  // Direction numbers on a guide are ignored.
  same(dir(model({ restraint: { ...guide, vector: { x: 1, y: 0, z: 0 } } }))[0], [[0, 1, 0]]);
  // A one-way stop points the way it pushes the pipe, also in a Y-up project (stored Y- is project +Z).
  const push = model({ restraint: row('RESTRAINT', 'GLOBAL', 'Y-', true) });
  assert.ok(near(dir(push)[0][0], [0, -1, 0]));
  assert.ok(near(dir(push, 'Y')[0][0], [0, 0, 1]));
  assert.ok(near(dir(model({ restraint: rest }), 'Y')[0][0], [0, 1, 0]));
});

test('at a corner the certain host decides; without one the direction is unknown, not guessed', () => {
  const corner = { a: [0, 0, 0], b: [4000, 0, 0], c: [4000, 3000, 0] }, stop = row('LINESTOP', 'PIPE', 'AXIAL', false), guide = row('GUIDE', 'PIPE', 'LATERAL', false);
  const held = (g) => supportNode(open(g))[1].restraint;
  assert.ok(near(drawn(model({ ...corner, restraint: stop, hosts: ['P2'] }))[0].dir, [0, 1, 0]));
  assert.equal(drawn(model({ ...corner, restraint: stop, hosts: [] }))[0].dir, null);
  assert.equal(held(model({ ...corner, restraint: stop, hosts: ['P1'] })).x, true);
  assert.equal(held(model({ ...corner, restraint: stop, hosts: ['P2'] })).y, true);
  assert.ok(!Object.values(held(model({ ...corner, restraint: stop, hosts: [] }))).includes(true));
  assert.equal(held(model({ ...corner, restraint: guide, hosts: ['P2'] })).x, true);
  const two = open(model({ ...corner, restraint: stop, hosts: ['P1', 'P2'] }));
  assert.ok(two.diagnostics.some((d) => /SUPPORT_HOST_NOT_UNIQUE/.test(d.message)));
});

test('the file\'s support rows win over the editor\'s own record, and the difference is said', () => {
  const g = model({ restraint: row('REST', 'GLOBAL', 'Z', true, { gap: 5 }), attrs: { 'SUPPORT-KIND': 'REST', 'ENGINEERING-RESTRAINTS': JSON.stringify([row('REST', 'GLOBAL', 'Z', true, { gap: 2 })]) } });
  const r = uxmlToCanonical(toUxmlXml(g));
  assert.deepEqual(Object.values(r.supportExtras), [{ gap_mm: 5 }]);
  assert.ok(r.notes.some((n) => /differ from the editor's own record/.test(n)));
});

test('a row outside the contract is kept, shown as not understood, and does not block the file', () => {
  const odd = row('GUIDE', 'GLOBAL', 'X', false), g = model({ restraint: odd });
  const [item] = drawn(g);
  assert.equal(item.dir, null);
  assert.match(item.problem, /GUIDE: GLOBAL X/);
  const s = open(g);
  assert.ok(s.diagnostics.some((d) => /not understood/.test(d.message)));
  assert.deepEqual(supportNode(s)[1].meta.uxmlSupportRecords[0].rows, [odd]);
  assert.equal(exportEditedUxml(s).contractProblems.length, 1);
});

test('a drawing saved before this change still exports', () => {
  const s = prepareSourceImport('uxml', wt01);
  for (const n of Object.values(s.nodes)) for (const r of n.meta?.uxmlSupportRecords ?? []) { delete r.contract; delete r.hostId; r.rows = r.rows.map(({ kind }) => ({ kind })); }
  assert.match(exportEditedUxml(s).text, /uxml-axes\/1/);
});

// WT-01 SP-08 (S-07): UXML export after Convert Bend. The converted corner is written on the
// two pieces that meet there (SKETCHER-BEND: point, long radius, angle) and reopens as an elbow.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { prepareSourceImport } from '../src/core/geometry/adapters/prepareSourceImport.js';
import { exportEditedUxml } from '../src/sketcher/adapters/exportEditedUxml.js';
import { convertSelectedNodeToBend } from '../src/sketcher/commands/professionalDraftingCommands.js';
import { uxmlToCanonical } from '../src/core/geometry/adapters/uxmlToCanonical.js';
import { canonicalGeometryToSketcher } from '../src/core/geometry/adapters/sketcherToCanonicalGeometry.js';

const raw = fs.readFileSync(new URL('./fixtures/uxml/glb-pcf-route-z.uxml', import.meta.url), 'utf8');
const load = () => prepareSourceImport('uxml', raw, { verticalAxis: 'Z' });

test('SP-08: Convert Bend at a corner exports, and the corner reopens as an elbow with its radius', () => {
  const p = load();
  assert.equal(p.nodes.U3.type, 'free');
  const bent = convertSelectedNodeToBend({ nodes: p.nodes, segments: p.segments, selectedNodeId: 'U3' });
  assert.equal(bent.nodes.U3.type, 'elbow');
  const out = exportEditedUxml({ sourceModel: p.sourceModel, nodes: bent.nodes, segments: bent.segments });
  assert.deepEqual(out.bendNodeIds, ['U3']);
  assert.equal(out.changedComponents, 2, 'written on both pieces at the corner');
  assert.match(out.text, /SKETCHER-BEND/);
  const reopened = canonicalGeometryToSketcher(uxmlToCanonical(out.text, { verticalAxis: 'Z' }).geometry);
  assert.equal(reopened.nodes.U3.type, 'elbow');
  assert.ok(reopened.nodes.U3.meta.bendRadius_mm > 0, 'radius carried');
  assert.equal(reopened.nodes.U5.type, 'free', 'other corners unchanged');
  assert.equal(reopened.segments.length, p.segments.length, 'same pieces');
});

test('SP-08: an unsupported node edit is refused and names the field', () => {
  const p = load();
  const nodes = { ...p.nodes, U3: { ...p.nodes.U3, meta: { ...p.nodes.U3.meta, note: 'x' } } };
  assert.throws(() => exportEditedUxml({ sourceModel: p.sourceModel, nodes, segments: p.segments }), /Node U3: meta\.note edit is not supported/);
});

test('SP-08: an unedited model still exports unchanged, apart from the axes block', () => {
  const p = load();
  const out = exportEditedUxml({ sourceModel: p.sourceModel, nodes: p.nodes, segments: p.segments });
  const withoutHeader = (t) => t.replace(/<Header data="[^"]*"\/>/u, '');
  assert.equal(withoutHeader(out.text), withoutHeader(raw));
  assert.deepEqual(out.bendNodeIds, []);
});

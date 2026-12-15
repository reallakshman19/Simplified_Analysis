// WT-01 SP-02: an editor olet (base on the run's surface, outlet face linked to the drain)
// joins its run on import: the run is split at the olet's station and the drain is one
// connected system with the header. Fixture: editor Export UXML of the WT-01 6" header with a
// 2" olet and drain (synthetic walkthrough model).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { uxmlToCanonical } from '../src/core/geometry/adapters/uxmlToCanonical.js';

const raw = fs.readFileSync(new URL('./fixtures/uxml/editor-olet-drain-sp02.uxml', import.meta.url), 'utf8');

test('SP-02: the olet splits its run at the station and the drain joins the header', () => {
  const r = uxmlToCanonical(raw, {}), g = r.geometry;
  const at = (x, y, z) => g.nodes.find((n) => Math.abs(n.x - x) < 0.5 && Math.abs(n.y - y) < 0.5 && Math.abs(n.z - z) < 0.5);
  const seat = at(3000, 5500, 4000);
  assert.ok(seat, 'run split at the olet station on its centreline');
  assert.equal(seat.meta.sketcherType, 'olet');
  const touching = g.segments.filter((s) => s.startNodeId === seat.id || s.endNodeId === seat.id).map((s) => s.type).sort();
  assert.deepEqual(touching, ['OLET', 'PIPE', 'PIPE']);
  const olet = g.segments.find((s) => s.type === 'OLET'), far = g.nodes.find((n) => n.id === (olet.startNodeId === seat.id ? olet.endNodeId : olet.startNodeId));
  assert.ok(Math.abs(far.z - 3877.75) < 0.01, 'olet reaches its outlet face');
  // One connected system.
  const parent = new Map(g.nodes.map((n) => [n.id, n.id])), find = (x) => (parent.get(x) === x ? x : find(parent.get(x)));
  for (const s of g.segments) parent.set(find(s.startNodeId), find(s.endNodeId));
  assert.equal(new Set(g.nodes.map((n) => find(n.id))).size, 1);
  assert.ok(r.notes.some((n) => /olet joined to its run at 848 mm/.test(n)));
});

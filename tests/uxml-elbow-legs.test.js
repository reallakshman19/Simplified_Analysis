// WT-01 SP-01: an editor elbow wired between its pipes (pipes stop at the tangent points)
// imports as two elbow legs whose shared corner is an 'elbow' node, so 3D Calc applies
// the elbow SIF there.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { uxmlToCanonical } from '../src/core/geometry/adapters/uxmlToCanonical.js';

const raw = fs.readFileSync(new URL('./fixtures/uxml/editor-l-elbow-sp01.uxml', import.meta.url), 'utf8');

test('SP-01: wired elbow imports as two legs to an elbow corner node', () => {
  const g = uxmlToCanonical(raw, {}).geometry;
  const at = (x, y, z) => g.nodes.find((n) => Math.abs(n.x - x) < 0.01 && Math.abs(n.y - y) < 0.01 && Math.abs(n.z - z) < 0.01);
  const corner = at(3000, 0, 0);
  assert.ok(corner, 'corner node');
  assert.equal(corner.meta.sketcherType, 'elbow');
  const legs = g.segments.filter((s) => s.type === 'ELBOW');
  assert.equal(legs.length, 2);
  assert.ok(legs.every((s) => s.startNodeId === corner.id || s.endNodeId === corner.id));
  assert.ok(at(2750, 0, 0) && at(3000, 250, 0), 'tangent points at R tan(45) = 250 mm');
  // Centreline length is unchanged: 3000 + 2000.
  const len = (s) => { const a = g.nodes.find((n) => n.id === s.startNodeId), b = g.nodes.find((n) => n.id === s.endNodeId); return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z); };
  assert.ok(Math.abs(g.segments.reduce((t, s) => t + len(s), 0) - 5000) < 0.01);
  // Tangent points stay plain pipe joints.
  assert.equal(at(2750, 0, 0).meta.sketcherType, 'free');
});

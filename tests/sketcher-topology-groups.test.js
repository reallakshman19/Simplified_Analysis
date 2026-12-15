// WT-01 S-02: Sketcher Validate reports separate connected groups.
import test from 'node:test';
import assert from 'node:assert/strict';
import { validateSketchTopology, connectedGroups } from '../src/sketcher/topology/validateSketchTopology.js';

const nodes = { a: { pos: [0, 0, 0] }, b: { pos: [1000, 0, 0] }, c: { pos: [2000, 0, 0] }, d: { pos: [0, 5000, 0] }, e: { pos: [0, 5150, 0] } };
const seg = (id, startNode, endNode) => ({ id, startNode, endNode });

test('S-02: two separate runs give a DISCONNECTED_GROUPS warning', () => {
  const r = validateSketchTopology(nodes, [seg('s1', 'a', 'b'), seg('s2', 'b', 'c'), seg('drain', 'd', 'e')]);
  const w = r.issues.find((i) => i.code === 'DISCONNECTED_GROUPS');
  assert.ok(w, 'warning expected');
  assert.equal(w.severity, 'warn');
  assert.match(w.message, /2 separate connected groups \(2, 1 segments\)/);
  assert.equal(r.summary.groupCount, 2);
  assert.equal(r.ok, true, 'a warning, not an error');
});

test('S-02: one connected run has no group warning', () => {
  const r = validateSketchTopology(nodes, [seg('s1', 'a', 'b'), seg('s2', 'b', 'c')]);
  assert.equal(r.issues.some((i) => i.code === 'DISCONNECTED_GROUPS'), false);
  assert.deepEqual(connectedGroups(nodes, [seg('s1', 'a', 'b'), seg('s2', 'b', 'c')]).map((g) => g.segmentIds), [['s1', 's2']]);
});

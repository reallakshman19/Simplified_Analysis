import assert from 'node:assert/strict';
import test from 'node:test';
import { supportGlyphParts } from '../src/3d-analysis/model/supportGlyphParts.js';
import { resolveRestraint } from '../src/3d-analysis/model/supportPresets.js';

const parts = (kind, raw = {}, pipeAxes = ['x'], verticalAxis = 'Z') =>
  supportGlyphParts({ kind, held: resolveRestraint(kind, raw, { verticalAxis, pipeAxes }), verticalAxis });

test('anchor draws one box', () => {
  assert.deepEqual(parts('anchor'), { box: true, arrows: [], rings: [] });
});

test('rest on a Z-up X pipe: one arrow up Z from below, nothing else', () => {
  const p = parts('rest');
  assert.equal(p.box, false);
  assert.deepEqual(p.arrows, [{ axis: 'z', both: false, below: true }]);
  assert.deepEqual(p.rings, []);
});

test('guide on an X pipe holds vertical and the lateral Y, both ways', () => {
  const p = parts('guide');
  assert.deepEqual(p.arrows.map((a) => a.axis).sort(), ['y', 'z']);
  assert.ok(p.arrows.every((a) => a.both));
});

test('a line stop flag set by hand adds the pipe axis arrow', () => {
  const p = parts('rest', { x: true });
  assert.deepEqual(p.arrows.map((a) => a.axis), ['x', 'z']);
});

test('Y-up model: a rest arrow is on Y', () => {
  const p = parts('rest', {}, ['x'], 'Y');
  assert.deepEqual(p.arrows, [{ axis: 'y', both: false, below: true }]);
});

test('no support, nothing drawn', () => {
  assert.deepEqual(supportGlyphParts({ kind: null, held: null }), { box: false, arrows: [], rings: [] });
});

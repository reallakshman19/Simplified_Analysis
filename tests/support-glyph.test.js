import {indexedInstanceRaycast,refreshInstanceIndex} from '../src/sketcher/viewport/instancePicking.js';
import * as THREE from 'three';
// Support symbols follow GraphicMappingProtocol.v1 and the directions the solver holds
// (src/core/graphics/supportRecords.js). Z up and an X pipe unless a test says otherwise.
import assert from 'node:assert/strict';
import test from 'node:test';
import { supportRecords, supportSymbol } from '../src/core/graphics/supportRecords.js';
import { resolveRestraint } from '../src/3d-analysis/model/supportPresets.js';

const families = (kind, raw = {}, { pipeAxes = ['x'], pipeAxis = [1, 0, 0], verticalAxis = 'Z', ...more } = {}) =>
  supportRecords({ kind, held: resolveRestraint(kind, raw, { verticalAxis, pipeAxes }), verticalAxis, pipeAxis, ...more }).records
    .map((r) => r.family + (r.axis ?? ''));
const OD = 168.3;
const symbol = (kind, raw = {}, { pipeAxes = ['x'], verticalAxis = 'Z', pipeAxis = [1, 0, 0], ...more } = {}) =>
  supportSymbol({ kind, held: resolveRestraint(kind, raw, { verticalAxis, pipeAxes }), verticalAxis, pipeAxis, od_mm: OD, ...more });
const arrows = (s) => s.items.flatMap((i) => i.primitives).filter((p) => p.kind === 'arrow');
const near = (a, b, tol = 0.01) => assert.ok(Math.abs(a - b) < tol, `${a} is not ${b}`);

test('each support type maps to its protocol families', () => {
  assert.deepEqual(families('anchor'), ['ANCHOR']);
  assert.deepEqual(families('rest'), ['REST']);
  assert.deepEqual(families('guide'), ['REST', 'GUIDE']); // load cases: a guide pushes up one way
  assert.deepEqual(families('spring'), ['SPRING_CAN']);
  assert.deepEqual(families('spring', {}, { hanger: true }), ['SPRING_HANGER']);
  assert.deepEqual(families('guide', {}, { pipeAxes: ['z'], pipeAxis: [0, 0, 1] }), ['GUIDE']);
  assert.deepEqual(families(null), []);
});

test('flags set by hand change the symbol', () => {
  assert.deepEqual(families('rest', { x: true }), ['REST', 'LINE_STOP']);
  assert.deepEqual(families('guide', { x: true }), ['REST', 'GUIDE', 'LINE_STOP']);
  assert.deepEqual(families('guide', { z: false }), ['GUIDE']);
  assert.deepEqual(families('rest', { z: false }), []);
  assert.deepEqual(families('rest', {}, { twoWayVertical: true }), ['HOLDDOWN']);
});

test('an anchor free to turn is not drawn as a full anchor', () => {
  assert.deepEqual(families('anchor', { rx: false, ry: false, rz: false }), ['HOLDDOWN', 'GUIDE', 'LINE_STOP']);
  const s = symbol('anchor', { rx: false, ry: false });
  assert.deepEqual(s.items.at(-1).primitives.map((p) => p.role), ['ROTATION_Z']);
});

test('a skew pipe shows the global axis that is held, not a direction square to the pipe', () => {
  assert.deepEqual(families('guide', {}, { pipeAxis: [Math.SQRT1_2, Math.SQRT1_2, 0] }), ['REST', 'AXIS_RESTRAINT+Y', 'AXIS_RESTRAINT-Y']);
  // One direction held on a riser is one pair of arrows, not the four of a full guide.
  assert.deepEqual(families('guide', { y: false }, { pipeAxes: ['z'], pipeAxis: [0, 0, 1] }), ['AXIS_RESTRAINT+X', 'AXIS_RESTRAINT-X']);
});

test('arrow tips touch the pipe wall, and the gap moves only the rest', () => {
  const [rest, ...guide] = arrows(symbol('guide', {}, { gap_mm: 5 }));
  near(rest.tipMm[2], -(OD / 2 + 5)); assert.deepEqual(rest.dir, [0, 0, 1]);
  assert.equal(guide.length, 2);
  for (const a of guide) near(Math.abs(a.tipMm[1]), OD / 2);
});

test('Y up puts the rest on Y', () => {
  const [a] = arrows(symbol('rest', {}, { verticalAxis: 'Y' }));
  near(a.tipMm[1], -OD / 2); assert.deepEqual(a.dir, [0, 1, 0]);
});

test('line stop arrows meet at the node and sit off the pipe, clear of the other arrows', () => {
  const all = arrows(symbol('guide', { x: true })), stop = all.filter((a) => a.role.startsWith('LINE_STOP')), rest = all.filter((a) => !a.role.startsWith('LINE_STOP'));
  assert.equal(stop.length, 2);
  for (const a of stop) {
    near(a.tipMm[0], 0);
    assert.ok(Math.hypot(a.tipMm[1], a.tipMm[2]) >= OD * 2 / 3 - 0.01);
    for (const b of rest) assert.ok(a.tipMm.reduce((s, v, i) => s + v * b.tipMm[i], 0) <= 0.01, 'own lane');
  }
});

test('size follows the pipe and the symbol scale; contact does not move with the scale', () => {
  const one = arrows(symbol('rest'))[0], two = arrows(symbol('rest', {}, { scale: 2 }))[0];
  near(two.lengthMm, 2 * one.lengthMm); assert.deepEqual(two.tipMm, one.tipMm);
  assert.deepEqual(supportSymbol({ kind: 'rest', held: { z: true }, pipeAxis: [1, 0, 0], od_mm: NaN }).items, []);
});

test('a spring without a rate is marked incomplete', () => {
  assert.equal(symbol('spring').items[0].resolutionState, 'WARNING_INCOMPLETE');
  assert.equal(symbol('spring', {}, { springRate: 40 }).items[0].resolutionState, 'RESOLVED');
});

test('a support ball in the Sketcher can be clicked beside its drawn edge, up to its click area',()=>{
  const g=new THREE.SphereGeometry(75,16,10);g.computeBoundingSphere();g.userData.pick=new THREE.SphereGeometry(120,16,10);g.userData.pick.computeBoundingSphere();
  const mesh=new THREE.InstancedMesh(g,new THREE.MeshBasicMaterial(),1);mesh.setMatrixAt(0,new THREE.Matrix4().makeTranslation(1000,0,0));mesh.computeBoundingSphere();mesh.updateMatrixWorld(true);refreshInstanceIndex(mesh,[],true);
  const hit=y=>{const out=[];indexedInstanceRaycast.call(mesh,new THREE.Raycaster(new THREE.Vector3(1000,y,5000),new THREE.Vector3(0,0,-1)),out);return out[0]?.instanceId??null;};
  assert.equal(hit(0),0);assert.equal(hit(100),0);assert.equal(hit(130),null);
});

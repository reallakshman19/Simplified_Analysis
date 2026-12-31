import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { resolveScreenPick, screenDistanceToSegment } from '../src/sketcher/viewport/screenPick.js';
import { routePipe } from '../src/sketcher/commands/routeTransaction.js';
import { fitPhysicalElbowAtNode } from '../src/sketcher/commands/quickElbowFit.js';
import { resolveNormalizedComponent } from '../src/sketcher/masterDb/normalizedComponentLookup.js';

function makeOrthoCamera() {
  const cam = new THREE.OrthographicCamera(-2000, 2000, 2000, -2000, 0.1, 100000);
  cam.position.set(0, 0, 10000);
  cam.up.set(0, 1, 0);
  cam.lookAt(0, 0, 0);
  cam.updateMatrixWorld(true);
  cam.updateProjectionMatrix();
  return cam;
}

test('screenDistanceToSegment measures perpendicular distance inside segment bounds', () => {
  const d = screenDistanceToSegment(50, 106, 0, 100, 100, 100);
  assert.equal(Math.round(d.dist), 6);
  assert.equal(d.t, 0.5);
});

test('resolveScreenPick selects thin pipe within 9px screen aperture and misses outside aperture', () => {
  const camera = makeOrthoCamera();
  const nodes = {
    N001: { pos: [0, 0, 0], type: 'free' },
    N002: { pos: [1000, 0, 0], type: 'free' },
  };
  const segments = [{ id: 'S001', startNode: 'N001', endNode: 'N002', type: 'PIPE' }];
  // width=1000, height=1000 -> world [-2000..2000] maps x=500 to px=625, y=0 to py=500
  const hit = resolveScreenPick({
    pointerPx: { x: 625, y: 505 },
    camera,
    size: { width: 1000, height: 1000 },
    nodes,
    segments,
  });
  assert.equal(hit?.kind, 'segment');
  assert.equal(hit?.id, 'S001');

  const miss = resolveScreenPick({
    pointerPx: { x: 625, y: 520 },
    camera,
    size: { width: 1000, height: 1000 },
    nodes,
    segments,
  });
  assert.equal(miss, null);
});

test('resolveScreenPick prioritizes node over pipe near endpoint even with overlapping component', () => {
  const camera = makeOrthoCamera();
  const nodes = {
    N001: { pos: [0, 0, 0], type: 'free' },
    N002: { pos: [200, 0, 0], type: 'free' },
  };
  const segments = [{ id: 'V001', startNode: 'N001', endNode: 'N002', type: 'VALVE' }];
  // N001 at (0,0,0) -> (500, 500); N002 at (200,0,0) -> (550, 500)
  const nearN001 = resolveScreenPick({
    pointerPx: { x: 506, y: 502 },
    camera,
    size: { width: 1000, height: 1000 },
    nodes,
    segments,
  });
  assert.equal(nearN001?.kind, 'node');
  assert.equal(nearN001?.id, 'N001');
});

test('resolveScreenPick respects isolated branch visibility scope', () => {
  const camera = makeOrthoCamera();
  const nodes = {
    N001: { pos: [0, 0, 0], type: 'free' },
    N002: { pos: [1000, 0, 0], type: 'free' },
    N003: { pos: [0, 800, 0], type: 'free' },
    N004: { pos: [1000, 800, 0], type: 'free' },
  };
  const segments = [
    { id: 'S001', startNode: 'N001', endNode: 'N002', type: 'PIPE', properties: { pipelineRef: 'L1' } },
    { id: 'S002', startNode: 'N003', endNode: 'N004', type: 'PIPE', properties: { pipelineRef: 'L2' } },
  ];
  // Isolate line:L1 so L2 at y=800 (py=300) is hidden and unpickable
  const hidden = resolveScreenPick({
    pointerPx: { x: 625, y: 300 },
    camera,
    size: { width: 1000, height: 1000 },
    nodes,
    segments,
    branchId: 'line:L1',
  });
  assert.equal(hidden, null);

  const visible = resolveScreenPick({
    pointerPx: { x: 625, y: 500 },
    camera,
    size: { width: 1000, height: 1000 },
    nodes,
    segments,
    branchId: 'line:L1',
  });
  assert.equal(visible?.kind, 'segment');
  assert.equal(visible?.id, 'S001');
});

test('routePipe attaches explicit B36.10M pipe spec when draftingSpec is set and stays unassumed otherwise', () => {
  const base = {
    nodes: { N001: { pos: [0, 0, 0], type: 'free' } },
    segments: [],
    draftingState: { isDrawing: true, startNodeId: 'N001', currentPos: { x: 0, y: 0, z: 0 } },
    defaultMaterial: 'CARBON STEEL',
    routeBore: 150,
    draftingSpec: null,
  };
  const manual = routePipe(base, [1000, 0, 0]);
  assert.equal(manual.segments[0].bore, 150);
  assert.equal(manual.segments[0].properties, undefined);

  const specState = {
    ...base,
    draftingSpec: { nps: 4, dn: 100, schedule: '40', od_mm: 114.3, wall_mm: 6.02 },
  };
  const withSpec = routePipe(specState, [1000, 0, 0]);
  assert.equal(withSpec.segments[0].bore, 100);
  assert.equal(withSpec.segments[0].properties.od_mm, 114.3);
  assert.equal(withSpec.segments[0].properties.wall_mm, 6.02);
  assert.equal(withSpec.segments[0].properties.pipe.schedule, '40');
});

test('fitPhysicalElbowAtNode converts an eligible 90-degree corner and refuses undersized legs', async () => {
  const elbow90Data = JSON.parse(readFileSync(new URL('../src/sketcher/masterDb/data/ELBOW_90.json', import.meta.url), 'utf8'));
  const lookupElbow = async (q) => resolveNormalizedComponent(q, elbow90Data);

  const longCornerState = {
    interactionMode: 'edit',
    nodes: {
      N001: { pos: [0, 0, 0], type: 'anchor' },
      N002: { pos: [2000, 0, 0], type: 'free' },
      N003: { pos: [2000, 2000, 0], type: 'free' },
    },
    segments: [
      { id: 'S001', startNode: 'N001', endNode: 'N002', properties: { type: 'PIPE', nps: 4, bore: 100, dn_mm: 100, schedule: '40', od_mm: 114.3, wall_mm: 6.02 } },
      { id: 'S002', startNode: 'N002', endNode: 'N003', properties: { type: 'PIPE', nps: 4, bore: 100, dn_mm: 100, schedule: '40', od_mm: 114.3, wall_mm: 6.02 } },
    ],
    routeBore: 100,
    history: { past: [], future: [] },
    historyLimit: null,
  };
  const ok = await fitPhysicalElbowAtNode(longCornerState, 'N002', { lookupElbow });
  assert.equal(ok.ok, true, ok.message);
  assert.ok(ok.patch.segments.length >= 3);

  const shortCornerState = {
    ...longCornerState,
    nodes: {
      N001: { pos: [0, 0, 0], type: 'anchor' },
      N002: { pos: [80, 0, 0], type: 'free' },
      N003: { pos: [80, 80, 0], type: 'free' },
    },
  };
  const rejected = await fitPhysicalElbowAtNode(shortCornerState, 'N002', { lookupElbow });
  assert.equal(rejected.ok, false);
});

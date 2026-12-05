import test from 'node:test';
import assert from 'node:assert/strict';
import { solvePipeRack } from './PipeRackSolver.js';
import { SixLineRack_GM } from '../mocks/rack-mock-data.js';
import { usePipeRackStore } from '../store/usePipeRackStore.js';
import { solveRackLayout } from '../../core/solvers/piperack/solveRackLayout.js';

function closeTo(actual, expected, tol = 1e-4, label = 'value') {
  assert.ok(Math.abs(actual - expected) <= tol, `${label}: expected ${expected} ± ${tol}, got ${actual}`);
}

test('PipeRackSolver orders 6-line loop hierarchy with corrected NPS 16 Sch 40 I=731.942 and SS B31.3 expansion', () => {
  // Supply explicit qualified vendorLoads for lines with hasVessel: true so MIST check runs cleanly
  const linesWithVendor = SixLineRack_GM.lines.map((line) =>
    line.hasVessel
      ? {
          ...line,
          vendorLoads: { radialForceN: 5000, momentNmm: 100000 },
          nozzleAllowables: { radialForceN: 20000, momentNmm: 500000 },
        }
      : line,
  );
  const results = solvePipeRack(linesWithVendor, SixLineRack_GM.globalSettings);
  const sortedLines = results.lines;

  assert.deepEqual(
    sortedLines.map((l) => l.id),
    ['L1', 'L2', 'L3', 'L4', 'L5', 'L6'],
  );

  // L1: 16" Sch 40 at 150 F -> delta = 0.61 in, I = 731.942 -> loopOrder = 446.48462
  closeTo(sortedLines[0].deltaIn, 0.61, 1e-4, 'L1 delta');
  assert.ok(sortedLines[0].loopOrder > 440, `Expected L1 loopOrder > 440, got ${sortedLines[0].loopOrder}`);

  // L3: 8" Sch 40 at 500 F -> delta = 3.62 in
  const L3 = sortedLines[2];
  closeTo(L3.deltaIn, 3.62, 1e-4, 'L3 delta');
  assert.ok(L3.dimensions.W_ft > 10);
  closeTo(L3.dimensions.L_req_ft, 29.8, 0.15, 'L3 L_req_ft');
  closeTo(L3.dimensions.G1_ft, 2.67, 0.05, 'L3 G1_ft');
  closeTo(L3.dimensions.G2_ft, 9.33, 0.05, 'L3 G2_ft');
  assert.equal(L3.mistResult.status, 'PASSED');
  closeTo(L3.mistResult.interactionRatio, 0.45, 1e-6, 'L3 MIST ratio');

  // L5: Austenitic SS 18Cr-8Ni at 500 F must use B31.3 C-1 (5.01 in/100ft, not stale 4.12)
  const L5 = sortedLines.find((l) => l.id === 'L5');
  closeTo(L5.deltaIn, 5.01, 1e-4, 'L5 SS 500F B31.3 expansion');
});

test('PipeRackSolver enforces B31.3 SS 2.61 at 300 F and supports 2/3 asymmetric span factor (F4)', () => {
  const ssLine = [{ id: 'SS8', sizeNps: 8, schedule: '40', material: 'Austenitic Stainless Steel 18 Cr 8 Ni', tOperate: 300 }];
  const resHalf = solvePipeRack(ssLine, { anchorDistanceFt: 200, allowableStressPsi: 20000, defaultSpacingFt: 2.5 });
  closeTo(resHalf.lines[0].deltaIn, 2.61, 1e-6, 'SS 300F delta (L/2)');
  closeTo(resHalf.lines[0].dimensions.L_req_ft, 25.1620529021, 1e-6, 'SS 300F L_req_ft');

  const resTwoThirds = solvePipeRack(ssLine, {
    anchorDistanceFt: 200,
    allowableStressPsi: 20000,
    defaultSpacingFt: 2.5,
    expansionLengthFactor: 2 / 3,
  });
  closeTo(resTwoThirds.lines[0].deltaIn, 3.48, 1e-6, 'SS 300F delta (2L/3)');
});

test('usePipeRackStore uses loop_order null default, unique IDs, and multiplicative Smart Tier Fix (F6)', () => {
  usePipeRackStore.getState().reset();
  const initial = usePipeRackStore.getState();
  assert.equal(initial.lines[0].loop_order, null);

  usePipeRackStore.getState().addLine();
  usePipeRackStore.getState().addLine();
  const afterRemove = usePipeRackStore.getState();
  usePipeRackStore.getState().removeLine(afterRemove.lines[0].id);
  usePipeRackStore.getState().addLine();
  const ids = usePipeRackStore.getState().lines.map((l) => l.id);
  assert.equal(new Set(ids).size, ids.length, `Duplicate IDs after remove+add: ${ids.join(',')}`);

  // Null loop_order allows layout sorting by true I * delta
  const layoutRes = solveRackLayout(usePipeRackStore.getState().lines, usePipeRackStore.getState().globalSettings);
  const pipeItems = layoutRes.layout.filter((item) => !item.isFutureSlot);
  assert.ok(pipeItems.length > 0 && pipeItems.every((item) => item.loopOrder > 0));

  usePipeRackStore.getState().applySmartTierFix();
  const fixedLine = usePipeRackStore.getState().lines[0];
  const expectedOrder = (fixedLine.sizeNps / 10) * (((fixedLine.tOperate - 32) * (5 / 9)) / 240);
  closeTo(fixedLine.loop_order, expectedOrder, 1e-6, 'Smart Tier Fix multiplication formula');
});

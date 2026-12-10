// Step S9b of docs/PLAN_3D_ONE_TAB_2026-12-10.md: Pipe Solver › 3D Solver is retired; its projects
// open in 3D Calc with the same lumped-route, MIST and Koves results.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { is3DSolverProject, openIn3DCalc } from '../src/calc-extended/project/openIn3DCalc.js';
import { useAppStore } from '../src/store/appStore.js';
import { useAnalysisStore } from '../src/3d-analysis/AnalysisStore.js';
import { runExtendedSolver } from '../src/calc-extended/solver/ExtendedSolver.js';

const pilotText = fs.readFileSync('benchmarks/pilot-samples/pilot-sample-03-3d-project.json', 'utf8');

test('only 3D Solver projects go to 3D Calc', () => {
  assert.equal(is3DSolverProject(pilotText), true);
  assert.equal(is3DSolverProject({ projectVariant: '2d' }), false);
  assert.equal(is3DSolverProject('{not json'), false);
});

test('the pilot 3D Solver project opens in 3D Calc with the 3D Solver axes and flange numbers', async () => {
  await openIn3DCalc(pilotText, 'pilot');
  assert.equal(useAppStore.getState().activeTab, '3d-analysis');
  assert.match(useAnalysisStore.getState().openNotice, /^Opened pilot in 3D Calc/);
  const r = useAppStore.getState().activeReportContext.result;
  const direct = runExtendedSolver({ ...JSON.parse(pilotText).extended, methodology: 'GUIDED_CANTILEVER' });
  assert.deepEqual(r.axes, direct.axes);
  const f = r.nozzleChecks[0].flange;
  assert.equal(f.equivalentLoad, direct.flange.equivalentLoad);
  assert.equal(f.allowableCapacity, direct.flange.allowableCapacity);
  // MIST runs with the lumped-route loads (the 3D Solver needed vendor loads): 0.4852 by hand.
  assert.ok(Math.abs(r.nozzleChecks[0].mist.interactionRatio - 0.48524) < 1e-5);
});

test('the retired sub-tab is gone from Pipe Solver and its view is removed', () => {
  const tab = fs.readFileSync('src/calc-extended/components/CalcExtendedTab.jsx', 'utf8');
  assert.equal(tab.includes("['3d', '3D Solver']"), false);
  assert.equal(fs.existsSync('src/calc-extended/components/DashboardView.jsx'), false);
});

import { test, expect } from '@playwright/test';
import { chooseCalcSample, openResultDetail } from './calc3d-viewport-helpers.js';
import { chooseMethod } from './helpers/solveMode.js';

// Step S9b of docs/PLAN_3D_ONE_TAB_2026-12-10.md: the Pipe Solver › 3D Solver sub-tab is retired.
// Its browser checks (from functional-workflows.spec.js) run here in 3D Calc, on the same fixtures.
// [SIMULATED] mock models.
const G_8_300 = 263.7 / 25.4 - Math.sqrt((263.7 - 233.4) / 4 / 25.4); // App 2, 8" class 300 spiral wound: 9.836 in
const G_8_600 = 263.7 / 25.4 - Math.sqrt((263.7 - 225.6) / 4 / 25.4); // class 600 winding from 225.6 mm: 9.770 in
const result = (page) => page.evaluate(() => window.useAppStore.getState().activeReportContext?.result);
const flange = async (page) => (await result(page))?.nozzleChecks?.[0]?.flange;

// The node table lists nodes on Per leg; the nozzle stays selected when the method changes back.
async function selectAnchor(page, id, method) {
  await chooseMethod(page, '3d-simplified-calc-method', 'PER_LEG');
  await openResultDetail(page, 'Nodal Stress Summary');
  await page.getByRole('region', { name: 'Nodal Stress Summary', exact: true }).locator('td', { hasText: new RegExp(`^${id}$`) }).first().click();
  await expect(page.getByTestId('3d-simplified-nozzle-flange-enabled')).toBeChecked();
  await chooseMethod(page, '3d-simplified-calc-method', method);
}

test('3D Solver flange screen in 3D Calc: rating, App 2 gasket, pressure over rating, class 600, missing pressure, 70 °F [SIMULATED]', async ({ page }) => {
  await page.goto('/Simplified_Analysis/');
  await page.getByTestId('nav-tab-3d-analysis').click();
  await chooseCalcSample(page, 'ps-3d-l');
  await expect.poll(async () => (await flange(page))?.status).toBe('WITHIN');
  let f = await flange(page);
  expect([f.rating_psi, f.pressure_psi, f.ratingClass]).toEqual([655, 435, 300]); // Group 1.1 class 300 at 300 °F
  expect(Math.abs(f.G_in - G_8_300)).toBeLessThan(1e-9);

  await selectAnchor(page, 'n1', 'LUMPED_GUIDED_CANTILEVER');
  await expect(page.getByTestId('3d-simplified-nozzle-flange-G')).toHaveText(G_8_300.toFixed(3));
  await expect(page.getByTestId('3d-simplified-nozzle-flange-rating')).toHaveText('655 / 435');

  // Design pressure over the rating fails the flange, the nozzle and the calculation.
  await page.getByTestId('3d-simplified-nozzle-flange-designPress_psi').fill('656');
  await expect.poll(async () => (await flange(page))?.status).toBe('EXCEEDS');
  const r = await result(page);
  expect(r.nozzleChecks[0].status).toBe('FAIL');
  expect(r.status).toBe('FAILED');
  expect(r.diagnostics.find((d) => d.code === 'NOZZLE_CHECK_FAIL').message).toContain('flange pressure 656 psi over its 655 psi rating');
  await page.getByTestId('nav-tab-reports').click();
  await expect(page.getByTestId('report-preview')).toContainText('FAILED');
  await page.getByTestId('nav-tab-3d-analysis').click();

  // Class 600: 1310 psi at 300 °F; its B16.20 winding starts at 225.6 mm, so G = 9.770 in.
  await page.getByTestId('3d-simplified-nozzle-flange-designPress_psi').fill('435');
  await page.getByTestId('3d-simplified-nozzle-flange-class').selectOption('600');
  await expect.poll(async () => (await flange(page))?.rating_psi).toBe(1310);
  f = await flange(page);
  expect(f.status).toBe('WITHIN');
  expect(Math.abs(f.G_in - G_8_600)).toBeLessThan(1e-9);
  await expect(page.getByTestId('3d-simplified-nozzle-flange-G')).toHaveText('9.770');

  // No typed design pressure and no load-case pressure: the flange needs input, not a pass.
  await page.getByTestId('3d-simplified-nozzle-flange-designPress_psi').fill('');
  await expect.poll(async () => (await flange(page))?.status).toBe('NEEDS_INPUT');
  await expect(page.getByTestId('3d-simplified-nozzle-flange-missing')).toBeVisible();
  expect((await result(page)).diagnostics.some((d) => d.code === 'NOZZLE_FLANGE_NEEDS_INPUT')).toBe(true);

  // 70 °F: B16.5 rates -20 to 100 °F at the 100 °F value (class 600: 1480 psi). The 3D Solver's
  // table started at 100 °F and said "not qualified" here; 3D Calc rates it (S9a).
  await page.getByTestId('3d-simplified-nozzle-flange-designPress_psi').fill('435');
  await page.getByTestId('3d-simplified-params-toggle').click();
  await page.getByTestId('3d-simplified-case-operating').fill('70');
  await expect.poll(async () => (await flange(page))?.rating_psi).toBe(1480);
});

test('3D Solver methods in 3D Calc: Guided Cantilever and 2D Bundle lumped routes, in the report [SIMULATED]', async ({ page }) => {
  await page.goto('/Simplified_Analysis/');
  await page.getByTestId('nav-tab-3d-analysis').click();
  await chooseCalcSample(page, 'ps-3d-l');
  await expect.poll(async () => (await result(page))?.methodId).toBe('GUIDED_CANTILEVER_MIST');
  await page.getByTestId('nav-tab-reports').click();
  await expect(page.getByTestId('report-preview')).toContainText('GUIDED_CANTILEVER_MIST');
  await page.getByTestId('nav-tab-3d-analysis').click();
  await chooseMethod(page, '3d-simplified-calc-method', 'LUMPED_2D_BUNDLE');
  await expect.poll(async () => (await result(page))?.methodId).toBe('2D_BUNDLE_GUIDED_CANTILEVER');
  await page.getByTestId('nav-tab-reports').click();
  await expect(page.getByTestId('report-preview')).toContainText('2D_BUNDLE_GUIDED_CANTILEVER');
});

test('Pipe Solver has no 3D Solver sub-tab; its projects open in 3D Calc [SIMULATED]', async ({ page }) => {
  await page.goto('/Simplified_Analysis/');
  await page.getByTestId('nav-tab-simpAnalysis').click();
  await expect(page.getByTestId('pipe-solver-subtab-2d')).toBeVisible();
  await expect(page.getByTestId('pipe-solver-subtab-3d')).toHaveCount(0);
  // A 3D Solver project saved with no design pressure, class 300, 100 °F (the old Phase 3 round trip).
  const project = {
    schemaVersion: 'pipe-solver-project-v1', projectVariant: '3d', methodology: 'GUIDED_CANTILEVER',
    extended: {
      inputs: { material: 'Carbon Steel', pipeSize: 8, schedule: '40', tInstall: 70, tOperate: 100, frictionFactor: 0.3 },
      vessel: { vesselOD: 48, vesselThk: 0.5, nozzleRad: 4.3125, designPress: null, flangeClass: 300, momentArm: 24 },
      constraints: { maxStress: 20000 }, boundaryMovement: { x: 0, y: 0, z: 0 },
      nodes: [{ id: 'a', x: 0, y: 0, z: 0 }, { id: 'b', x: 10, y: 0, z: 0 }, { id: 'c', x: 10, y: 20, z: 0 }],
      segments: [{ id: 's1', startNodeId: 'a', endNodeId: 'b' }, { id: 's2', startNodeId: 'b', endNodeId: 'c' }],
      anchors: { anchor1: 'a', anchor2: 'c' }, shortDropLimit_ft: 3,
    },
  };
  await page.getByTestId('pipe-solver-open-project-input').setInputFiles({ name: 'three-d-project.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(project)) });
  await expect(page.getByTestId('3d-simplified-project-message')).toContainText('Opened three-d-project.json in 3D Calc');
  await expect.poll(async () => (await flange(page))?.status).toBe('NEEDS_INPUT');
  const f = await flange(page);
  expect([f.ratingClass, f.rating_psi]).toEqual([300, 740]); // class 300 at 100 °F
  expect(f.missing.join(' ')).toMatch(/design pressure/i);
});

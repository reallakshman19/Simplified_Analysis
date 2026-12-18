import { test, expect } from '@playwright/test';
import { chooseCalcSample, openResultDetail } from './calc3d-viewport-helpers.js';
import { chooseMethod } from './helpers/solveMode.js';

// Flexibility (PCD), step S7 of docs/PLAN_3D_ONE_TAB_2026-12-10.md, on the BM-01 [SIMULATED] mock.
test('Flexibility (PCD): SUS support loads, case table, consistency with Load cases [SIMULATED]', async ({ page }) => {
  await page.goto('/Simplified_Analysis/');
  await page.getByTestId('nav-tab-3d-analysis').click();
  await chooseCalcSample(page, 'bm01');

  const method = page.getByTestId('3d-simplified-support-load-method');
  await expect(method.locator('optgroup[label="Solver"] option[value="FLEX_PCD"]')).toHaveCount(1);
  await chooseMethod(page, '3d-simplified-support-load-method', 'FLEX_PCD');
  await openResultDetail(page, 'Support Reactions');
  await expect(page.getByTestId('3d-simplified-support-load-running')).toHaveCount(0, { timeout: 20000 });
  const loads = await page.evaluate(() => window.useAppStore.getState().activeReportContext.result.supportLoads);
  expect(loads.methodId).toBe('SL-F-PCD-PHYSICAL-FLEXIBILITY');
  expect(loads.failed).toBeFalsy();
  expect(Math.abs(loads.summary.imbalance_N ?? loads.summary.knownSegmentWeight_N - loads.summary.knownReaction_N)).toBeLessThan(0.01);
  expect(loads.loadCases.notes[0]).toMatch(/no contact: rests and guides hold both ways/);

  await expect(page.getByTestId('3d-simplified-case-table')).toBeVisible();
  await expect(page.getByTestId('3d-simplified-flex-consistency')).toBeVisible();
  expect(loads.loadCases.consistency.maxDF_N).toBeLessThan(5);
  await page.getByTestId('3d-simplified-case-pick-OPE').click();
  const ope = loads.loadCases.cases.find((c) => c.id === 'OPE').rows[0];
  await expect(page.getByTestId(`3d-simplified-case-row-OPE-${ope.supportId}`)).toContainText(ope.F_N.X.toFixed(1));
});

test('Nozzle loads from Flexibility (PCD) OPE [SIMULATED]', async ({ page }) => {
  await page.goto('/Simplified_Analysis/');
  await page.getByTestId('nav-tab-3d-analysis').click();
  await chooseCalcSample(page, 'l-bend');
  await openResultDetail(page, 'Nodal Stress Summary');
  await page.getByRole('region', { name: 'Nodal Stress Summary', exact: true }).locator('td', { hasText: /^C$/ }).first().click();
  await page.getByTestId('3d-simplified-nozzle-enabled').check();
  await page.getByTestId('3d-simplified-nozzle-vesselOD_in').fill('96');
  await page.getByTestId('3d-simplified-nozzle-vesselThk_in').fill('0.75');
  const nozzle = page.getByTestId('3d-simplified-nozzle-result');
  await chooseMethod(page, '3d-simplified-nozzle-load-basis', 'FLEX_PCD');
  await expect(nozzle).toHaveAttribute('data-basis', 'FLEXIBILITY_PCD_OPE', { timeout: 15000 });
  await expect(nozzle).toContainText('OPE − SUS');
  const F = await page.evaluate(() => window.useAppStore.getState().activeReportContext.result.nozzleChecks[0].loads.signed.F_N);
  expect(Math.hypot(F.X, F.Y, F.Z)).toBeGreaterThan(1000);
});

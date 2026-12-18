import { test, expect } from '@playwright/test';
import { chooseCalcSample, openResultDetail } from './calc3d-viewport-helpers.js';
import { chooseMethod } from './helpers/solveMode.js';

// Step 4 of the 3D merge plan, nozzle only: an anchor marked as a vessel nozzle is checked with
// MIST and the vendor allowables, from the chosen method's loads. L-bend mock [SIMULATED].
test('3D Calc vessel nozzle check at an anchor, per leg and lumped [SIMULATED]', async ({ page }) => {
  await page.goto('/Simplified_Analysis/');
  await page.getByTestId('nav-tab-3d-analysis').click();
  await chooseCalcSample(page, 'l-bend');
  const result = async () => page.evaluate(() => window.useAppStore.getState().activeReportContext?.result);

  await openResultDetail(page, 'Nodal Stress Summary');
  await page.getByRole('region', { name: 'Nodal Stress Summary', exact: true }).locator('td', { hasText: /^C$/ }).first().click();
  await page.getByTestId('3d-simplified-nozzle-enabled').check();
  await page.getByTestId('3d-simplified-nozzle-vesselOD_in').fill('96');
  await page.getByTestId('3d-simplified-nozzle-vesselThk_in').fill('0.75');
  await expect(page.getByTestId('3d-simplified-nozzle-load-basis')).toHaveValue('LOAD_CASES_PCD');
  await chooseMethod(page, '3d-simplified-calc-method', 'PER_LEG');
  await chooseMethod(page, '3d-simplified-nozzle-load-basis', 'METHOD');
  await expect(page.getByTestId('3d-simplified-nozzle-result')).toBeVisible();
  await expect.poll(async () => (await result())?.nozzleChecks?.[0]?.loads?.basis).toBe('PER_LEG');
  const mist = (await result()).nozzleChecks[0].mist.interactionRatio;
  expect(mist).toBeGreaterThan(0);

  // A vendor moment limit below the piping load fails the nozzle and the calculation.
  const mc = (await result()).nozzleChecks[0].local.M_C;
  await page.getByTestId('3d-simplified-nozzle-allow-M_C').fill(String(Math.round(mc / 2)));
  await expect.poll(async () => (await result())?.status).toBe('FAILED');
  await expect(page.getByTestId('3d-simplified-nozzle-vendor-ratio')).not.toHaveText('not given');

  await chooseMethod(page, '3d-simplified-calc-method', 'LUMPED_GUIDED_CANTILEVER');
  await expect.poll(async () => (await result())?.nozzleChecks?.[0]?.loads?.basis).toBe('LUMPED_ROUTE');
});

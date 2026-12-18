import { test, expect } from '@playwright/test';
import { chooseCalcSample, openResultDetail } from './calc3d-viewport-helpers.js';
import { chooseMethod } from './helpers/solveMode.js';

// Step 3 of the 3D merge plan: an anchor carries an imposed movement, used by every method.
// L-bend mock [SIMULATED]: anchor C moving against the X growth adds to what leg C absorbs.
test('3D Calc anchor movement raises the per-leg and lumped results [SIMULATED]', async ({ page }) => {
  await page.goto('/Simplified_Analysis/');
  await page.getByTestId('nav-tab-3d-analysis').click();
  await chooseCalcSample(page, 'l-bend');
  const result = async () => page.evaluate(() => window.useAppStore.getState().activeReportContext?.result);
  const legC = async () => (await result())?.results?.legResults?.find((l) => l.legId === 'S2')?.Sb_psi;
  const before = await legC();

  await openResultDetail(page, 'Nodal Stress Summary');
  await page.getByRole('region', { name: 'Nodal Stress Summary', exact: true }).locator('td', { hasText: /^C$/ }).first().click();
  const x = page.getByTestId('3d-simplified-anchor-movement-x');
  await expect(x).toBeVisible();
  await x.fill('-0.5');
  await expect.poll(legC).toBeGreaterThan(before);

  await chooseMethod(page, '3d-simplified-calc-method', 'LUMPED_GUIDED_CANTILEVER');
  await expect.poll(async () => (await result())?.anchorMovement?.movement2_in?.X ?? (await result())?.anchorMovement?.movement1_in?.X).toBe(-0.5);
});

import { test, expect } from '@playwright/test';
import { chooseCalcSample, openResultDetail } from './calc3d-viewport-helpers.js';
import { chooseMethod } from './helpers/solveMode.js';

// Owner request 2026-12-11: the solver stress is a Stress method. Picking "B31.3 code stress
// (Load cases, PCD)" runs the load cases even with three-moment support loads, and its table sits in
// the Stress card. L-bend mock [SIMULATED].
test('Stress method B31.3 code stress (Load cases, PCD) [SIMULATED]', async ({ page }) => {
  await page.goto('/Simplified_Analysis/');
  await page.getByTestId('nav-tab-3d-analysis').click();
  await chooseCalcSample(page, 'l-bend');
  await chooseMethod(page, '3d-simplified-support-load-method', 'THREE_MOMENT');

  const stress = page.getByTestId('3d-simplified-calc-method');
  await expect(stress.locator('optgroup[label="Solver"] option[value="CODE_PCD"]')).toHaveCount(1);
  await expect(stress.locator('optgroup[label="Empirical"] option')).toHaveCount(3);
  await chooseMethod(page, '3d-simplified-calc-method', 'CODE_PCD');

  await openResultDetail(page, 'Nodal Stress Summary');
  const card = page.getByTestId('3d-simplified-code-stress-card');
  await expect(card.getByTestId('3d-simplified-code-table')).toBeVisible({ timeout: 30000 });
  await expect(card.getByTestId('3d-simplified-code-stress-no-source')).toBeVisible();
  // The support-load card does not show a second copy.
  await expect(page.getByTestId('3d-simplified-code-table')).toHaveCount(1);

  await page.getByRole('button', { name: 'Params' }).click();
  await page.getByTestId('3d-simplified-code-source').fill('Test basis [SIMULATED]');
  await expect(card.getByTestId('3d-simplified-code-stress-no-source')).toHaveCount(0, { timeout: 30000 });
  const table = async () => page.evaluate(() => window.useAppStore.getState().activeReportContext?.result?.report?.codeStressTable ?? []);
  await expect.poll(async () => { const t = await table(); return t.length > 0 && t.every((c) => Number.isFinite(c.maxRatio)); }, { timeout: 30000 }).toBe(true);
  await expect(card.getByTestId('3d-simplified-code-pick-EXP')).toBeVisible();

  // Back to an Empirical method: the code card goes away.
  await chooseMethod(page, '3d-simplified-calc-method', 'PER_LEG');
  await expect(page.getByTestId('3d-simplified-code-stress-card')).toHaveCount(0);
});

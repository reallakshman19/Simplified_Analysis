import { test, expect } from '@playwright/test';

// Step S3: Frame (PCD) runs in a real browser worker and its loads replace the running rows.
// The L-bend [SIMULATED] mock: the PCD frame equals Simplified's own frame (consistency check).
test('Frame (PCD) runs in the background and shows its support loads [SIMULATED]', async ({ page }) => {
  await page.goto('/Simplified_Analysis/');
  await page.getByTestId('nav-tab-3d-analysis').click();
  await page.getByTestId('3d-simplified-mock-l-bend').click();

  const method = page.getByTestId('3d-simplified-support-load-method');
  await method.selectOption('FRAME');
  const own = await page.evaluate(() => window.useAppStore.getState().activeReportContext.result.supportLoads.supportReactions.map((r) => r.reaction_N));
  expect(own.every(Number.isFinite)).toBe(true);

  await method.selectOption('FRAME_PCD');
  await expect(page.getByTestId('3d-simplified-support-load-running')).toHaveCount(0, { timeout: 15000 });
  const loads = await page.evaluate(() => window.useAppStore.getState().activeReportContext.result.supportLoads);
  expect(loads.methodId).toBe('SL-F-PCD-SPATIAL-FRAME-WEIGHT');
  expect(loads.failed).toBeFalsy();
  loads.supportReactions.forEach((row, i) => expect(Math.abs(row.reaction_N - own[i]), row.supportId).toBeLessThan(0.01));
  expect(loads.supportReactions[0].reactionComponents).toBeTruthy();
  await expect(page.getByTestId('3d-simplified-support-load-summary').locator('[title="SL-F-PCD-SPATIAL-FRAME-WEIGHT"]')).toHaveCount(1);
  await expect(method.locator('optgroup[label="Solver"] option[value="FRAME_PCD"]')).toHaveCount(1);
  await expect(method.locator('optgroup[label="Advanced"] option[value="FRAME"]')).toHaveCount(1);
});

import { test, expect } from '@playwright/test';

// The 3D Calc mock bar loads each [SIMULATED] test model in one click.
const MOCKS = ['l-bend', 'z-shape', 'u-loop', '3d-route', 'bm01'];

test('3D Calc mock test models load and run in one click [SIMULATED]', async ({ page }) => {
  await page.goto('/Simplified_Analysis/');
  await page.getByTestId('nav-tab-3d-analysis').click();
  await expect(page.getByTestId('3d-simplified-mock-bar')).toBeVisible();
  for (const id of MOCKS) {
    await page.getByTestId(`3d-simplified-mock-${id}`).click();
    const result = await page.evaluate(() => window.useAppStore.getState().activeReportContext?.result);
    expect(result?.results?.legResults?.length, id).toBeGreaterThan(0);
    expect(['PASSED', 'FAILED', 'MARGINAL'], `${id} ${result?.status}`).toContain(result?.status);
  }
});

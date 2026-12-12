import { test, expect } from '@playwright/test';
import { chooseCalcSample } from './calc3d-viewport-helpers.js';

// Modes (PCD), step S10 of docs/PLAN_3D_ONE_TAB_2026-12-10.md (Advanced), on the L-bend mock.
test('Modes (PCD): Run modes, low-frequency flag, modes in the report [SIMULATED]', async ({ page }) => {
  await page.goto('/Simplified_Analysis/');
  await page.getByTestId('nav-tab-3d-analysis').click();
  await chooseCalcSample(page, 'l-bend');
  await page.getByTestId('3d-simplified-results-drawer-toggle').click();
  await page.getByTestId('3d-simplified-results-tab-modes').click();

  const card = page.getByTestId('3d-simplified-modes-card');
  await card.locator('summary').click();
  await expect(page.getByTestId('3d-simplified-modes-limit')).toHaveValue('4');
  await page.getByTestId('3d-simplified-modes-count').fill('4');
  await page.getByTestId('3d-simplified-modes-count').press('Enter');
  await page.getByTestId('3d-simplified-modes-run').click();
  const table = page.getByTestId('3d-simplified-modes-table');
  await expect(table).toBeVisible({ timeout: 20000 });
  await expect(table.locator('tbody tr')).toHaveCount(4);
  const f1 = Number(await page.getByTestId('3d-simplified-mode-1').locator('td').nth(1).textContent());
  const f2 = Number(await page.getByTestId('3d-simplified-mode-2').locator('td').nth(1).textContent());
  expect(f1).toBeGreaterThan(0);
  expect(f2).toBeGreaterThanOrEqual(f1);

  // A limit above f1 flags mode 1 at the next run.
  await page.getByTestId('3d-simplified-modes-limit').fill(String(Math.ceil(f1 + 1)));
  await page.getByTestId('3d-simplified-modes-limit').press('Enter');
  await page.getByTestId('3d-simplified-modes-run').click();
  await expect(page.getByTestId('3d-simplified-modes-notes')).toContainText(`below ${Math.ceil(f1 + 1)} Hz`, { timeout: 20000 });

  const download = page.waitForEvent('download');
  await page.getByTestId('3d-simplified-report-download-md').click();
  const text = await (await download).createReadStream().then(async (stream) => {
    const chunks = [];
    for await (const chunk of stream) chunks.push(chunk);
    return Buffer.concat(chunks).toString('utf-8');
  });
  expect(text).toContain('## Modes (PCD, Advanced)');
  expect(text).toContain(`| 1 (low) | ${f1.toFixed(3)} |`);
});

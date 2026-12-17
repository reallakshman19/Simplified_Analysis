import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

test('a saved legacy Equipment Loads project can be previewed, reopened in its solver, and converted', async ({ page }) => {
  test.setTimeout(90_000);
  page.on('dialog', (dialog) => dialog.accept());
  await page.goto('/Simplified_Analysis/');
  await page.getByTestId('nav-tab-simpAnalysis').click();
  await page.getByTestId('pipe-solver-subtab-equipment').click();
  await page.getByRole('button', { name: 'Load BM-05 geometry and settings' }).click();
  const [saved] = await Promise.all([page.waitForEvent('download'), page.getByTestId('pipe-solver-save-project').click()]);
  const buffer = await readFile(await saved.path());
  const original = JSON.parse(buffer.toString());
  expect(original.projectVariant).toBe('equipment');

  await page.getByTestId('nav-tab-3d-analysis').click();
  await page.getByTestId('3d-simplified-open-project-input').setInputFiles({ name: 'equipment-legacy.json', mimeType: 'application/json', buffer });
  const compatibility = page.getByTestId('3d-simplified-legacy-compatibility');
  await expect(compatibility).toContainText('Legacy Pipe Solver geometry preview');
  await expect(page.getByTestId('3d-simplified-run')).toBeDisabled();

  const [exported] = await Promise.all([page.waitForEvent('download'), compatibility.getByRole('button', { name: 'Export original project' }).click()]);
  expect(JSON.parse(await readFile(await exported.path(), 'utf8'))).toEqual(original);
  await compatibility.getByRole('button', { name: 'Open legacy calculation' }).click();
  await expect(page.getByRole('button', { name: 'Calculate equipment loads' })).toBeVisible();

  await page.getByTestId('nav-tab-3d-analysis').click();
  await compatibility.getByRole('button', { name: 'Use geometry in 3D Calc' }).click();
  await expect(compatibility).toContainText('Converted Pipe Solver geometry');
  await expect(page.getByTestId('3d-simplified-run')).toBeEnabled();
  await expect(page.getByTestId('3d-simplified-beam-element-fea')).toHaveAttribute('aria-pressed', 'true');
});

// Loading a CAESAR II ACCDB and saving it as UXML, in both tabs (docs/ACCDB_TO_UXML.md).
// A real database is not in this repository: set SA_TEST_ACCDB to a file path to run that part.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const notDatabase = { name: 'broken.accdb', mimeType: 'application/octet-stream', buffer: Buffer.alloc(8192) };
const sample = process.env.SA_TEST_ACCDB;

test('3D Calc: the import takes an ACCDB, and a broken one is refused without changing the model', async ({ page }) => {
  await page.goto('/Simplified_Analysis/');
  await page.getByTestId('nav-tab-3d-analysis').click();
  const model = () => page.evaluate(() => JSON.stringify(window.useAppStore.getState().activeReportContext?.input?.model ?? null));
  const before = await model();
  await expect(page.getByTestId('3d-simplified-import-uxml-input')).toHaveAttribute('accept', /\.accdb/);
  await page.getByTestId('3d-simplified-import-uxml-input').setInputFiles(notDatabase);
  await expect(page.getByText(/Could not import broken\.accdb: This file could not be opened as an Access database/)).toBeVisible();
  await page.getByTestId('accdb-to-uxml-input').setInputFiles(notDatabase);
  await expect(page.getByText(/Could not convert broken\.accdb/)).toBeVisible();
  await expect(page.getByTestId('accdb-to-uxml')).toBeEnabled();
  expect(await model()).toBe(before);
});

test('a real ACCDB: saved as UXML without touching the model, then loaded in both tabs', async ({ page }, info) => {
  test.skip(!sample, 'SA_TEST_ACCDB is not set');
  await page.goto('/Simplified_Analysis/');
  await page.getByTestId('nav-tab-3d-analysis').click();
  const saved = page.waitForEvent('download');
  await page.getByTestId('accdb-to-uxml-input').setInputFiles(sample);
  const file = await saved;
  expect(file.suggestedFilename()).toMatch(/\.uxml$/);
  expect(readFileSync(await file.path(), 'utf8')).toContain('uxml-axes/1');
  await expect(page.getByText(/^Saved .*\.uxml: \d+ elements, .*The open model was not changed\./)).toBeVisible();
  await page.screenshot({ path: info.outputPath('saved.png') });
  await page.getByTestId('3d-simplified-import-uxml-input').setInputFiles(sample);
  await expect(page.getByText(/^Converted ACCDB to UXML: \d+ pieces/)).toBeVisible();
  await page.screenshot({ path: info.outputPath('calc.png') });
  await page.getByTestId('nav-tab-sketcher').click();
  await page.getByTestId('sketcher-source-import').setInputFiles(sample);
  await expect(page.getByTestId('sketcher-import-summary')).toContainText(/Converted ACCDB to UXML: \d+ spans/);
  await page.screenshot({ path: info.outputPath('sketcher.png') });
});

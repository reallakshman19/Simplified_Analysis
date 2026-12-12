import { test, expect } from '@playwright/test';
import { chooseCalcSample, openScreening } from './calc3d-viewport-helpers.js';

// Owner request 2026-12-11: methods in the toolbar, no pass/qualified labels, an editable
// geometry table, and "Edit in Sketcher". L-bend mock [SIMULATED].
test('3D Calc toolbar, geometry table and Edit in Sketcher [SIMULATED]', async ({ page }) => {
  await page.addInitScript(() => { window.__SIMPLIFIED_ANALYSIS_E2E__ = true; });
  await page.goto('/Simplified_Analysis/');
  await page.getByTestId('nav-tab-3d-analysis').click();
  await chooseCalcSample(page, 'l-bend');

  // Support-load method and vertical axis sit in the toolbar, not the right panel.
  const toolbar = page.getByTestId('3d-simplified-support-load-method').locator('xpath=ancestor::div[contains(@class,"flex")][1]');
  await expect(toolbar.getByTestId('3d-simplified-calc-method')).toHaveCount(1);
  await expect(page.getByTestId('3d-simplified-model-contract-panel').getByTestId('3d-simplified-support-load-method')).toHaveCount(0);
  await expect(page.getByTestId('3d-simplified-support-load-vertical-axis')).toHaveValue('Z');

  // No qualification words shown in 3D Calc; the status is kept, hidden, for the report.
  await expect(page.getByTestId('3d-simplified-analysis-tab').getByText(/NOT_QUALIFIED|PASSED_WITH_WARNINGS/)).toHaveCount(0);
  await expect(page.getByTestId('3d-simplified-model-validation-status')).toBeHidden();

  // Geometry table: move the last node 1 m along X; the last piece gets 1 m longer.
  await openScreening(page);
  await page.getByTestId('3d-simplified-geometry-table').locator('summary').click();
  const xCells = page.locator('[data-testid^="3d-simplified-geometry-node-"][data-testid$="-x"]');
  const nodeCount = await xCells.count();
  expect(nodeCount).toBeGreaterThan(2);
  await page.getByTestId('3d-simplified-geometry-view-pieces').click();
  const lastLength = async () => Number(await page.locator('[data-testid^="3d-simplified-geometry-piece-"]:not([data-testid*="-od"]):not([data-testid*="-wall"]):not([data-testid*="-material"])').last().locator('td').nth(4).textContent());
  const lengthBefore = await lastLength();
  await page.getByTestId('3d-simplified-geometry-view-nodes').click();
  const x = xCells.last();
  const before = Number(await x.inputValue());
  await x.fill(String(before + 1000));
  await x.press('Enter');
  await expect(xCells.last()).toHaveValue((before + 1000).toFixed(1));
  await page.getByTestId('3d-simplified-geometry-view-pieces').click();
  expect(Math.abs((await lastLength()) - lengthBefore)).toBeGreaterThan(0.1);

  // Edit in Sketcher: the Sketcher draws the model, with the edited coordinate.
  page.once('dialog', (d) => d.accept());
  await page.getByTestId('3d-simplified-edit-in-sketcher').click();
  await page.waitForFunction(() => Boolean(window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__));
  const xs = await page.evaluate(() => Object.values(window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__.getState().nodes).map((n) => n.pos[0]));
  expect(xs).toHaveLength(nodeCount);
  expect(xs).toContain(before + 1000);
});

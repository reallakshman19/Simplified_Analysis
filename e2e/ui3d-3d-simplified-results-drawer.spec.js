import {test,expect} from '@playwright/test';import {readFile} from 'node:fs/promises';import {openModel,openResultDetail} from './calc3d-viewport-helpers.js';
import { chooseMethod } from './helpers/solveMode.js';
test('H1 current SUS support rows match dock and CSV', async ({ page }) => {
  await openModel(page);
  await chooseMethod(page, '3d-simplified-support-load-method', 'LOAD_CASES_PCD');
  const cases = page.getByTestId('3d-simplified-result-case');
  await expect(cases).toBeVisible({ timeout: 60000 });
  await cases.selectOption('SUS');
  await openResultDetail(page, 'Support Reactions');
  await page.getByTestId('3d-simplified-case-pick-SUS').click();
  const drawer = page.getByTestId('3d-simplified-results-drawer');
  const rows = drawer.getByTestId('3d-simplified-drawer-row');
  await expect(rows).toHaveCount(2);
  const table = drawer.getByTestId('3d-simplified-engineering-result-table');
  const headers = await table.getByRole('columnheader').allTextContents();
  const firstForce = headers.indexOf('FX N');
  const fixedDofs = headers.indexOf('Fixed DOFs');
  expect(firstForce).toBeGreaterThan(0);
  expect(fixedDofs).toBeGreaterThan(0);
  for (const row of await rows.all()) {
    const cells = await row.locator('td').allTextContents();
    const dock = page.getByTestId('3d-simplified-case-table').locator(`tr[data-node-id="${cells[1]}"]`);
    const values = await dock.locator('td').allTextContents();
    expect(cells[fixedDofs]).toBe(values.at(-1));
    for (let i = 0; i < 6; i++) expect(Math.abs(Number(cells[firstForce + i]) - Number(values[2 + i]))).toBeLessThanOrEqual(.051);
  }
  await drawer.getByRole('button', { name: 'FZ N', exact: true }).click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('3d-simplified-results-csv').click()]);
  const lines = (await readFile(await download.path(), 'utf8')).trim().split(/\r?\n/);
  expect(lines).toHaveLength(3);
  expect(lines[0].split(',')).toEqual(headers);
  await rows.first().click();
  await expect(page.getByTestId('3d-simplified-properties-panel')).toContainText('Node Properties');
});

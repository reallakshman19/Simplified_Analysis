import { test, expect } from '@playwright/test';
import { closeScreening, openModel, openResultDetail, openScreening } from './calc3d-viewport-helpers.js';
import { chooseMethod } from './helpers/solveMode.js';

test('spring design aid reports when support case results become available', async ({ page }) => {
  await openModel(page);
  const method = page.getByTestId('3d-simplified-support-load-method');
  await chooseMethod(page, '3d-simplified-support-load-method', 'THREE_MOMENT');
  const screening = await openScreening(page);
  await screening.getByTestId('3d-simplified-geometry-table').locator('summary').click();
  await screening.getByTestId('3d-simplified-geometry-node-B-support').selectOption('spring');
  await closeScreening(page);
  await openResultDetail(page, 'Support Reactions');
  const aid = page.getByTestId('3d-simplified-spring-aid');
  await expect(aid).toContainText('Current positive OPE vertical load');
  await chooseMethod(page, '3d-simplified-support-load-method', 'LOAD_CASES_PCD');
  await expect(aid).toContainText(/Hot [0-9.]+ N/, { timeout: 20000 });
});

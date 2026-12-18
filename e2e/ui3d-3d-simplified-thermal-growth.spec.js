import { test, expect } from '@playwright/test';
import { openModel, openToolGroup } from './calc3d-viewport-helpers.js';
import { chooseMethod } from './helpers/solveMode.js';

test('animation requires a solved OPE case from stress or support loads', async ({ page }) => {
  await openModel(page);
  await openToolGroup(page, 'results');
  const animation = page.getByTestId('3d-simplified-thermal-animate');
  const supportMethod = page.getByTestId('3d-simplified-support-load-method');
  await chooseMethod(page, '3d-simplified-support-load-method', 'THREE_MOMENT');
  await expect(animation).toBeEnabled();

  await chooseMethod(page, '3d-simplified-calc-method', 'PER_LEG');
  await expect(animation).toBeDisabled();
  await chooseMethod(page, '3d-simplified-support-load-method', 'LOAD_CASES_PCD');
  await expect(animation).toBeEnabled({ timeout: 30000 });
  await animation.click();
  await expect(animation).toHaveAttribute('aria-pressed', 'true');
  await animation.click();
  await expect(animation).toHaveAttribute('aria-pressed', 'false');
});

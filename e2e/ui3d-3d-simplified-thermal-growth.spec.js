import { test, expect } from '@playwright/test';
import { openModel, openToolGroup } from './calc3d-viewport-helpers.js';

test('animation requires a solved OPE case from stress or support loads', async ({ page }) => {
  await openModel(page);
  await openToolGroup(page, 'results');
  const animation = page.getByTestId('3d-simplified-thermal-animate');
  const supportMethod = page.getByTestId('3d-simplified-support-load-method');
  await supportMethod.selectOption('THREE_MOMENT');
  await expect(animation).toBeEnabled();

  await page.getByTestId('3d-simplified-calc-method').selectOption('PER_LEG');
  await expect(animation).toBeDisabled();
  await supportMethod.selectOption('LOAD_CASES_PCD');
  await expect(animation).toBeEnabled({ timeout: 30000 });
  await animation.click();
  await expect(animation).toHaveAttribute('aria-pressed', 'true');
  await animation.click();
  await expect(animation).toHaveAttribute('aria-pressed', 'false');
});

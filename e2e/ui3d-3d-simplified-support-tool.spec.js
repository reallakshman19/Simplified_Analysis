import { test, expect } from '@playwright/test';
import { openModel, canvas, settle, openToolGroup } from './calc3d-viewport-helpers.js';

function canvasPoint(page, from, toward = from) {
  return canvas(page).evaluate((element, [from, toward]) => {
    const { x, y } = element.getBoundingClientRect();
    const points = window.__SIMPLIFIED_ANALYSIS_VIEW__.project();
    return [x + (points[from][0] + points[toward][0]) / 2, y + (points[from][1] + points[toward][1]) / 2];
  }, [from, toward]);
}

test('place a support on the centreline and change its preset from the context menu', async ({ page }) => {
  await openModel(page);
  await openToolGroup(page, 'edit');
  await page.getByTestId('3d-simplified-tool-support-kind').selectOption('rest');
  await page.getByTestId('3d-simplified-tool-support').click();
  await page.mouse.click(...await canvasPoint(page, 'A', 'B'));
  const supports = page.getByTestId('3d-simplified-browser-section-supports');
  await expect(supports).toContainText('Supports (3)');

  await settle(page);
  await page.mouse.click(...await canvasPoint(page, 'B'), { button: 'right' });
  await expect(page.getByTestId('3d-simplified-context-menu')).toBeVisible();
  await page.getByTestId('3d-simplified-ctx-support-spring-hanger').click();
  await expect(supports).toContainText('SH-B · Spring hanger');
  await expect(page.getByTestId('3d-simplified-support-type')).toHaveValue('spring-hanger');
});

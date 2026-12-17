import { test, expect } from '@playwright/test';
import { openModel, canvas } from './calc3d-viewport-helpers.js';

test('BM01 glyphs and selection', async ({ page }) => {
  await openModel(page, 'bm01');
  await expect(page.getByTestId('3d-simplified-status-bar')).toContainText('run finished', { timeout: 20000 });
  const supports = await page.evaluate(() => window.__SIMPLIFIED_ANALYSIS_VIEW__.supports());
  expect(supports.length).toBeGreaterThan(0);
  expect(supports.every(s => s.parts.length > 0)).toBeTruthy();

  // Wait for the toolbar layout and camera to settle. Read both positions in the same frame.
  let target;
  await expect.poll(async () => {
    const next = await canvas(page).evaluate(surface => {
      const bounds = surface.getBoundingClientRect();
      for (const support of window.__SIMPLIFIED_ANALYSIS_VIEW__.supports()) {
        if (support.kind !== 'rest' || !support.parts.some(part => part.type === 'plate')) continue;
        const [x, y] = support.screen;
        const point = { node: support.node, x: bounds.left + x, y: bounds.top + y };
        if (document.elementFromPoint(point.x, point.y) === surface) return point;
      }
      return null;
    });
    const stable = next && target?.node === next.node && Math.hypot(next.x - target.x, next.y - target.y) < 0.5;
    target = next;
    return Boolean(stable);
  }).toBe(true);
  await page.mouse.click(target.x, target.y);
  await expect(page.getByTestId('3d-simplified-properties-panel')).toContainText('Node Properties');
});

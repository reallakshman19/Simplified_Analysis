import { test, expect } from '@playwright/test';
import { chooseCalcSample, openResultDetail } from './calc3d-viewport-helpers.js';

// BM-01 [SIMULATED] has flanges without a typed weight, so their weights come from the PCD catalog.
test('Add bolt weights: off at first, adds the PCD bolt sets to the support loads, and comes off again', async ({ page }) => {
  await page.goto('/Simplified_Analysis/');
  await page.getByTestId('nav-tab-3d-analysis').click();
  await chooseCalcSample(page, 'bm01');
  const read = () => page.evaluate(() => {
    const s = window.useAppStore.getState().activeReportContext?.result?.supportLoads;
    return s && { weight: s.summary.knownSegmentWeight_N, reaction: s.summary.knownReaction_N, bolts: (s.defaultsUsed ?? []).filter((d) => d.field === 'Bolt weight') };
  });
  await expect.poll(async () => (await read())?.reaction ?? 0).toBeGreaterThan(0);
  const settled = async (count) => { const r = await read(); return Boolean(r?.reaction > 0 && (count ? r.bolts.length > 0 : r.bolts.length === 0)); }; // the solver runs in a worker
  const before = await read();
  expect(before.bolts).toEqual([]);

  await page.getByTestId('3d-simplified-params-toggle').click();
  const box = page.getByTestId('3d-simplified-weight-defaults-bolts');
  await expect(box).not.toBeChecked();
  await box.check();
  await expect.poll(() => settled(true)).toBe(true);
  const after = await read();
  const added_N = after.bolts.reduce((sum, d) => sum + d.value, 0) * 9.80665;
  expect(Math.abs(after.weight - before.weight - added_N)).toBeLessThan(0.1);
  expect(Math.abs(after.reaction - before.reaction - added_N)).toBeLessThan(0.1);

  await page.getByRole('button', { name: 'Close parameters' }).click();
  await openResultDetail(page, 'Support Reactions');
  await page.getByRole('button', { name: /default values used/ }).click();
  await expect(page.getByTestId('3d-simplified-weight-defaults-used')).toContainText('Bolt weight');
  await page.getByTestId('3d-simplified-params-toggle').click();
  await box.uncheck();
  await expect.poll(() => settled(false)).toBe(true);
  expect((await read()).weight).toBeCloseTo(before.weight, 3);
});

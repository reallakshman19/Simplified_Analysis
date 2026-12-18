import { test, expect } from '@playwright/test';
import { chooseCalcSample, openResultDetail } from './calc3d-viewport-helpers.js';
import { chooseMethod } from './helpers/solveMode.js';

// Step S9a: the Koves flange screen of the former Pipe Solver › 3D Solver at 3D Calc nozzles, and
// the vendor combine rule and signed limits from Equipment Loads. [SIMULATED] mock models.
const G_8_300 = 263.7 / 25.4 - Math.sqrt((263.7 - 233.4) / 4 / 25.4); // App 2, 8" class 300 spiral wound
const G_6_300 = 209.6 / 25.4 - Math.sqrt((209.6 - 182.6) / 4 / 25.4); // 6" class 300 winding 182.6-209.6 mm
const close = (a, b, tol = 1e-6) => expect(Math.abs(a - b)).toBeLessThanOrEqual(tol * Math.max(1, Math.abs(b)));
const result = (page) => page.evaluate(() => window.useAppStore.getState().activeReportContext?.result);

test('old 3D Solver projects open with their flange screen and the 3D Solver numbers [SIMULATED]', async ({ page }) => {
  await page.goto('/Simplified_Analysis/');
  await page.getByTestId('nav-tab-3d-analysis').click();
  await chooseCalcSample(page, 'ps-3d-l');
  await expect.poll(async () => (await result(page))?.nozzleChecks?.[0]?.flange?.status).toBe('WITHIN');
  const c = (await result(page)).nozzleChecks[0];
  expect(c.loads.basis).toBe('LUMPED_ROUTE');
  expect(c.flange.loads).toBe('ARM');
  // Shear x arm 24 in, by hand from the nozzle's local loads (radial X, vessel Z).
  const M = Math.hypot(c.local.V_C * 24, c.local.V_L * 24);
  close(c.flange.equivalentLoad, 16 * M + 4 * c.local.F_r * G_8_300);
  close(c.flange.equivalentLoad, 141218.0764835205); // the 3D Solver's own value for this fixture
  close(c.flange.allowableCapacity, Math.PI * G_8_300 ** 3 * (2 * 655 - 435));

  await chooseCalcSample(page, 'ps-3d-ten-leg');
  // S9b: its vendor nozzle loads are the nozzle's typed loads; the flange takes the nozzle check loads.
  await expect.poll(async () => (await result(page))?.nozzleChecks?.[0]?.loads?.basis).toBe('TYPED');
  expect((await result(page)).nozzleChecks[0].flange.loads).toBe('METHOD');
  close((await result(page)).nozzleChecks[0].flange.equivalentLoad, 16 * Math.hypot(2000, 3000) + 4 * 1000 * G_8_300);
});

test('nozzle flange in the panel: class, gasket, typed loads; combine rule and negative limits [SIMULATED]', async ({ page }) => {
  await page.goto('/Simplified_Analysis/');
  await page.getByTestId('nav-tab-3d-analysis').click();
  await chooseCalcSample(page, 'l-bend');
  await openResultDetail(page, 'Nodal Stress Summary');
  await page.getByRole('region', { name: 'Nodal Stress Summary', exact: true }).locator('td', { hasText: /^C$/ }).first().click();
  await page.getByTestId('3d-simplified-nozzle-enabled').check();
  await chooseMethod(page, '3d-simplified-nozzle-load-basis', 'METHOD');
  await page.getByTestId('3d-simplified-nozzle-flange-enabled').check();
  await page.getByTestId('3d-simplified-nozzle-flange-class').selectOption('300');
  await page.getByTestId('3d-simplified-nozzle-flange-designPress_psi').fill('200');
  await expect(page.getByTestId('3d-simplified-nozzle-flange-result')).toBeVisible();
  await expect.poll(async () => (await result(page))?.nozzleChecks?.[0]?.flange?.pressure_psi).toBe(200);
  let f = (await result(page)).nozzleChecks[0].flange;
  const local = (await result(page)).nozzleChecks[0].local;
  close(f.G_in, G_6_300);
  close(f.equivalentLoad, 16 * Math.hypot(local.M_L, local.M_C) + 4 * local.F_r * G_6_300);
  close(f.allowableCapacity, Math.PI * G_6_300 ** 3 * (2 * f.rating_psi - 200));
  await expect(page.getByTestId('3d-simplified-nozzle-flange-ratio')).toHaveText(f.ratio.toFixed(3));
  await expect(page.getByTestId('3d-simplified-nozzle-flange-G')).toHaveText(G_6_300.toFixed(3));

  // Typed loads F_r 1000 lbf, M_L 2000, M_C 3000 in-lbf.
  await page.getByTestId('3d-simplified-nozzle-flange-loads').selectOption('TYPED');
  await expect(page.getByTestId('3d-simplified-nozzle-flange-missing')).toContainText('typed loads');
  await page.getByTestId('3d-simplified-nozzle-flange-typed-F_r').fill('1000');
  await page.getByTestId('3d-simplified-nozzle-flange-typed-M_L').fill('2000');
  await page.getByTestId('3d-simplified-nozzle-flange-typed-M_C').fill('3000');
  await expect.poll(async () => (await result(page))?.nozzleChecks?.[0]?.flange?.status).toBe('WITHIN');
  f = (await result(page)).nozzleChecks[0].flange;
  close(f.equivalentLoad, 16 * Math.hypot(2000, 3000) + 4 * 1000 * G_6_300);
  // A typed G of 5 in wins.
  await page.getByTestId('3d-simplified-nozzle-flange-G_in').fill('5');
  await expect.poll(async () => (await result(page))?.nozzleChecks?.[0]?.flange?.G_in).toBe(5);
  await expect(page.getByTestId('3d-simplified-nozzle-flange-G')).toHaveText('5.000 typed');

  // Vendor: two limits, sum of ratios, then a negative limit (Per leg loads have no sign: smaller limit).
  const r = (await result(page)).nozzleChecks[0].local;
  await page.getByTestId('3d-simplified-nozzle-allow-F_r').fill(String(Math.round(r.F_r * 4)));
  await page.getByTestId('3d-simplified-nozzle-allow-M_C').fill(String(Math.round(r.M_C * 4)));
  await page.getByTestId('3d-simplified-nozzle-interaction').selectOption('linear');
  await expect.poll(async () => (await result(page))?.nozzleChecks?.[0]?.vendor?.method).toBe('linear');
  const v = (await result(page)).nozzleChecks[0].vendor;
  close(v.ratio, r.F_r / Math.round(r.F_r * 4) + r.M_C / Math.round(r.M_C * 4));
  await page.getByTestId('3d-simplified-nozzle-signed').check();
  await page.getByTestId('3d-simplified-nozzle-allow-neg-F_r').fill(String(Math.round(r.F_r * 2)));
  await expect.poll(async () => (await result(page))?.nozzleChecks?.[0]?.vendor?.smallerLimitUsed?.[0]).toBe('F_r');
  close((await result(page)).nozzleChecks[0].vendor.ratios.F_r, r.F_r / Math.round(r.F_r * 2));
  await page.getByTestId('3d-simplified-nozzle-signed').uncheck();
  await expect.poll(async () => (await result(page))?.nozzleChecks?.[0]?.vendor?.smallerLimitUsed).toBe(undefined);
});

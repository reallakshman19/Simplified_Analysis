import { test, expect } from '@playwright/test';
import { chooseCalcSample } from './calc3d-viewport-helpers.js';
import { chooseMethod } from './helpers/solveMode.js';

// Step 2 of the 3D merge plan: 3D Calc runs the lumped-route methods (former Pipe Solver ›
// 3D Solver) side by side with per leg, on the [SIMULATED] Z-shape mock.
test('3D Calc opens on Beam-element FEA; lumped route and 3EI/12EI still work [SIMULATED]', async ({ page }) => {
  await page.goto('/Simplified_Analysis/');
  await page.getByTestId('nav-tab-3d-analysis').click();
  await chooseCalcSample(page, 'z-shape');
  const method = page.getByTestId('3d-simplified-calc-method');
  await expect(method).toHaveValue('CODE_PCD');
  await expect(page.getByTestId('3d-simplified-support-load-method')).toHaveValue('LOAD_CASES_PCD');
  await expect(page.getByTestId('3d-simplified-solve-mode')).toHaveValue('FULL');
  await expect(page.getByTestId('3d-simplified-lumped-result')).toHaveCount(0);

  await chooseMethod(page, '3d-simplified-calc-method', 'LUMPED_GUIDED_CANTILEVER');
  const panel = page.getByTestId('3d-simplified-lumped-result');
  await expect(panel).toContainText('PASSED');
  // Net 32 ft along X is taken by the 20 ft Y leg; net 20 ft along Y by the 32 ft of X legs.
  await expect(page.getByTestId('3d-simplified-lumped-axis-X')).toContainText('32.00');
  await expect(page.getByTestId('3d-simplified-lumped-axis-X')).toContainText('20.00');
  const force = async () => page.evaluate(() => window.useAppStore.getState().activeReportContext?.result?.axes?.X?.force);
  const guided = await force();

  await page.getByTestId('3d-simplified-params-toggle').click();
  await page.getByTestId('gc3d-config-force-convention').selectOption('3EI');
  await expect.poll(force).toBeCloseTo(guided / 4, 6);

  await chooseCalcSample(page, 'bm01');
  await expect(panel).toContainText('NOT_QUALIFIED');
});

// Step S4b: the load cases. The OPE temperature is the temperature change every method uses;
// values keep the unit they were typed in; OCC is optional.
test('3D Calc load cases: OPE temperature drives the stress, units kept, OCC optional [SIMULATED]', async ({ page }) => {
  await page.goto('/Simplified_Analysis/');
  await page.getByTestId('nav-tab-3d-analysis').click();
  await chooseCalcSample(page, 'l-bend');
  await page.getByTestId('3d-simplified-params-toggle').click();
  const delta = async () => page.evaluate(() => window.useAppStore.getState().activeReportContext?.input?.params?.deltaT_F ?? null);
  await expect(page.getByTestId('3d-simplified-case-row-EXP')).toBeVisible();
  await expect(page.getByTestId('3d-simplified-case-row-OCC')).toHaveCount(0);

  await page.getByTestId('3d-simplified-case-install-unit').selectOption('C');
  await page.getByTestId('3d-simplified-case-operating-unit').selectOption('C');
  await page.getByTestId('3d-simplified-case-install').fill('20');
  await page.getByTestId('3d-simplified-case-operating').fill('220');
  await expect(page.getByTestId('3d-simplified-case-operating')).toHaveValue('220');
  await expect(page.getByTestId('3d-simplified-case-exp-delta')).toContainText('200 °C');
  await expect.poll(delta).toBeCloseTo(360, 9); // 200 °C = 360 °F, the change every method reads

  await page.getByTestId('3d-simplified-case-pressure-unit').selectOption('barg');
  await page.getByTestId('3d-simplified-case-pressure').fill('10');
  await page.getByTestId('3d-simplified-case-occ-enabled').check();
  await expect(page.getByTestId('3d-simplified-case-row-OCC')).toBeVisible();
  await expect.poll(delta).toBeCloseTo(360, 9); // pressure and OCC move no number yet
});

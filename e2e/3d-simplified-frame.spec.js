import { test, expect } from '@playwright/test';
import { chooseCalcSample, openToolGroup, openResultDetail } from './calc3d-viewport-helpers.js';
import { chooseMethod } from './helpers/solveMode.js';

// Step S3: Frame (PCD) runs in a real browser worker and its loads replace the running rows.
// The L-bend [SIMULATED] mock: the PCD frame equals Simplified's own frame (consistency check).
test('Frame (PCD) runs in the background and shows its support loads [SIMULATED]', async ({ page }) => {
  await page.goto('/Simplified_Analysis/');
  await page.getByTestId('nav-tab-3d-analysis').click();
  await chooseCalcSample(page, 'l-bend');

  const method = page.getByTestId('3d-simplified-support-load-method');
  await chooseMethod(page, '3d-simplified-support-load-method', 'FRAME');
  const own = await page.evaluate(() => window.useAppStore.getState().activeReportContext.result.supportLoads.supportReactions.map((r) => r.reaction_N));
  expect(own.every(Number.isFinite)).toBe(true);

  await chooseMethod(page, '3d-simplified-support-load-method', 'FRAME_PCD');
  await openResultDetail(page, 'Support Reactions');
  await expect(page.getByTestId('3d-simplified-support-load-running')).toHaveCount(0, { timeout: 15000 });
  const loads = await page.evaluate(() => window.useAppStore.getState().activeReportContext.result.supportLoads);
  expect(loads.methodId).toBe('SL-F-PCD-SPATIAL-FRAME-WEIGHT');
  expect(loads.failed).toBeFalsy();
  loads.supportReactions.forEach((row, i) => expect(Math.abs(row.reaction_N - own[i]), row.supportId).toBeLessThan(0.01));
  expect(loads.supportReactions[0].reactionComponents).toBeTruthy();
  await expect(page.getByTestId('3d-simplified-support-load-summary').locator('[title="SL-F-PCD-SPATIAL-FRAME-WEIGHT"]')).toHaveCount(1);
  await expect(method.locator('optgroup[label="Solver"] option[value="FRAME_PCD"]')).toHaveCount(1);
  await expect(method.locator('optgroup[label="Advanced"] option[value="FRAME"]')).toHaveCount(1);
});

// Step S3b: the six reaction parts, the node inspector and the deflected shape from the frame.
test('Frame (PCD) shows six reaction parts, node movement and the deflected shape [SIMULATED]', async ({ page }) => {
  await page.goto('/Simplified_Analysis/');
  await page.getByTestId('nav-tab-3d-analysis').click();
  await chooseCalcSample(page, 'l-bend');
  await chooseMethod(page, '3d-simplified-calc-method', 'PER_LEG');
  await chooseMethod(page, '3d-simplified-support-load-method', 'THREE_MOMENT');
  await openToolGroup(page, 'results');
  const toggle = page.getByTestId('3d-simplified-deflected-toggle');
  await expect(toggle).toBeDisabled();

  await chooseMethod(page, '3d-simplified-support-load-method', 'FRAME_PCD');
  await openResultDetail(page, 'Support Reactions');
  await expect(page.getByTestId('3d-simplified-support-load-running')).toHaveCount(0, { timeout: 15000 });
  await openResultDetail(page, 'Support Reactions');
  await expect(page.getByTestId('3d-simplified-support-part-my_Nm')).toHaveCount(1);
  const loads = await page.evaluate(() => window.useAppStore.getState().activeReportContext.result.supportLoads);
  const anchor = loads.supportReactions.find((r) => r.type === 'anchor');
  const row = page.getByTestId(`3d-simplified-support-reaction-${anchor.supportId}`);
  await expect(row.locator('td')).toHaveCount(10);
  await expect(row.locator('td').nth(9 - 3)).toHaveText(anchor.reactionComponents.fz_N.toFixed(1));

  await expect(toggle).toBeEnabled();
  expect(Number(await toggle.getAttribute('data-scale'))).toBeGreaterThanOrEqual(1);
  await toggle.click();
  await expect(toggle).toHaveClass(/ws-btn-success/);

  // The inspector of a free node shows its movement; the sag is downward.
  const free = Object.keys(loads.frame.nodeDisplacements).find((id) => !loads.supportReactions.some((r) => r.nodeId === id));
  expect(free).toBe('B');
  await openResultDetail(page, 'Nodal Stress Summary');
  await page.getByRole('region', { name: 'Nodal Stress Summary', exact: true }).locator('td', { hasText: /^B$/ }).first().click();
  const z = page.getByTestId('3d-simplified-node-move-z');
  await expect(z).toContainText(loads.frame.nodeDisplacements[free].dz_mm.toFixed(3));
  expect(loads.frame.nodeDisplacements[free].dz_mm).toBeLessThan(0);
});

// Step S3b, nozzle part: select PCD frame weight + heat for signed loads, then check Per-leg fallback.
test('Nozzle loads from Frame (PCD): weight + heat, signed [SIMULATED]', async ({ page }) => {
  await page.goto('/Simplified_Analysis/');
  await page.getByTestId('nav-tab-3d-analysis').click();
  await chooseCalcSample(page, 'l-bend');
  await chooseMethod(page, '3d-simplified-calc-method', 'PER_LEG');
  const result = async () => page.evaluate(() => window.useAppStore.getState().activeReportContext?.result);

  await openResultDetail(page, 'Nodal Stress Summary');
  await page.getByRole('region', { name: 'Nodal Stress Summary', exact: true }).locator('td', { hasText: /^C$/ }).first().click();
  await page.getByTestId('3d-simplified-nozzle-enabled').check();
  await page.getByTestId('3d-simplified-nozzle-vesselOD_in').fill('96');
  await page.getByTestId('3d-simplified-nozzle-vesselThk_in').fill('0.75');
  const basis = page.getByTestId('3d-simplified-nozzle-load-basis');
  await chooseMethod(page, '3d-simplified-nozzle-load-basis', 'FRAME_PCD');
  await expect(page.getByTestId('3d-simplified-nozzle-result')).toHaveAttribute('data-basis', 'FRAME_PCD_OPERATING', { timeout: 15000 });
  await expect(page.getByTestId('3d-simplified-nozzle-running')).toHaveCount(0);
  const check = (await result()).nozzleChecks[0];
  expect(check.loads.basis).toBe('FRAME_PCD_OPERATING');
  // L-bend C, heat in plane: the pipe pushes the nozzle in +X (checked by hand against the unit-load method).
  expect(check.loads.signed.F_N.X).toBeGreaterThan(0);
  await expect(page.getByTestId('3d-simplified-nozzle-signed-FX')).toHaveText(check.loads.signed.F_lbf.X.toFixed(0));

  await chooseMethod(page, '3d-simplified-nozzle-load-basis', 'METHOD');
  await expect(page.getByTestId('3d-simplified-nozzle-result')).toHaveAttribute('data-basis', 'PER_LEG');
});

// Step S4a: the support editor. A guide set on the L-bend's elbow becomes a third support; a box
// ticked beyond the preset is kept and warned about; "Use the guide preset" clears it.
test('Support editor: guide preset, extra hold warning, back to preset [SIMULATED]', async ({ page }) => {
  await page.goto('/Simplified_Analysis/');
  await page.getByTestId('nav-tab-3d-analysis').click();
  await chooseCalcSample(page, 'l-bend');
  await openResultDetail(page, 'Nodal Stress Summary');
  await page.getByRole('region', { name: 'Nodal Stress Summary', exact: true }).locator('td', { hasText: /^B$/ }).first().click();

  await page.getByTestId('3d-simplified-support-type').selectOption('guide');
  await openResultDetail(page, 'Support Reactions');
  await expect(page.getByTestId('3d-simplified-support-reaction-SUP-B')).toHaveCount(1);
  const model = () => page.evaluate(() => window.useAppStore.getState().activeReportContext.input.model.supports.find((s) => s.nodeId === 'B'));
  // X and Y pipes meet at B, so the guide holds vertical (Z) only.
  expect((await model()).restraint).toEqual({ x: false, y: false, z: true, rx: false, ry: false, rz: false });
  await expect(page.getByTestId('3d-simplified-support-extra-held')).toHaveCount(0);

  await page.getByTestId('3d-simplified-support-flag-x').check();
  await expect(page.getByTestId('3d-simplified-support-extra-held')).toContainText('also holds X');
  expect((await model()).restraint.x).toBe(true);

  await page.getByTestId('3d-simplified-support-preset').click();
  await expect(page.getByTestId('3d-simplified-support-extra-held')).toHaveCount(0);
  expect((await model()).restraint.x).toBe(false);
});

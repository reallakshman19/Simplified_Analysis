import { test, expect } from '@playwright/test';

// Step S6a: Load cases (PCD) with contact and friction runs in a real browser worker.
// BM-01 [SIMULATED] has rests and guides and none lifts off, so SUS equals the weight.
test('Load cases (PCD): SUS support loads, case table, OPE states [SIMULATED]', async ({ page }) => {
  await page.goto('/Simplified_Analysis/');
  await page.getByTestId('nav-tab-3d-analysis').click();
  await page.getByTestId('3d-simplified-mock-bm01').click();

  const method = page.getByTestId('3d-simplified-support-load-method');
  await expect(method.locator('optgroup[label="Solver"] option[value="LOAD_CASES_PCD"]')).toHaveCount(1);
  await method.selectOption('LOAD_CASES_PCD');
  await expect(page.getByTestId('3d-simplified-support-load-running')).toHaveCount(0, { timeout: 20000 });
  const loads = await page.evaluate(() => window.useAppStore.getState().activeReportContext.result.supportLoads);
  expect(loads.methodId).toBe('SL-F-PCD-PIPING-LOAD-CASES');
  expect(loads.failed).toBeFalsy();
  expect(loads.loadCases.status).toBe('CALCULATED');
  expect(Math.abs(loads.summary.imbalance_N ?? loads.summary.knownSegmentWeight_N - loads.summary.knownReaction_N)).toBeLessThan(0.01);

  const table = page.getByTestId('3d-simplified-case-table');
  await expect(table).toBeVisible();
  const rest = loads.loadCases.cases[0].rows.find((r) => r.state);
  await expect(page.getByTestId(`3d-simplified-case-state-SUS-${rest.supportId}`)).toHaveText(rest.state);
  await page.getByTestId('3d-simplified-case-pick-OPE').click();
  const ope = loads.loadCases.cases.find((c) => c.id === 'OPE').rows.find((r) => r.supportId === rest.supportId);
  await expect(page.getByTestId(`3d-simplified-case-state-OPE-${rest.supportId}`)).toHaveText(ope.state);
});

// The L-bend [SIMULATED] has anchors only (no contact), so the OPE case gives the same nozzle
// loads as the Frame (PCD) basis: a consistency check of the wiring, not an independent one.
test('Nozzle loads from Load cases (PCD) OPE match Frame (PCD) on an anchors-only model [SIMULATED]', async ({ page }) => {
  await page.goto('/Simplified_Analysis/');
  await page.getByTestId('nav-tab-3d-analysis').click();
  await page.getByTestId('3d-simplified-mock-l-bend').click();
  const result = async () => page.evaluate(() => window.useAppStore.getState().activeReportContext?.result);

  await page.locator('section', { hasText: 'Nodal Stress Summary' }).locator('td', { hasText: /^C$/ }).first().click();
  await page.getByTestId('3d-simplified-nozzle-enabled').check();
  await page.getByTestId('3d-simplified-nozzle-vesselOD_in').fill('96');
  await page.getByTestId('3d-simplified-nozzle-vesselThk_in').fill('0.75');
  const nozzle = page.getByTestId('3d-simplified-nozzle-result');
  await expect(nozzle).toHaveAttribute('data-basis', 'FRAME_PCD_OPERATING', { timeout: 15000 });
  const frame = (await result()).nozzleChecks[0].loads.signed.F_N;
  // Frame (PCD) draws corners sharp, so Load cases (PCD) is compared with Sharp corners (S6c).
  await page.getByRole('button', { name: 'Params' }).click();
  await page.getByTestId('3d-simplified-case-elbows').selectOption('CHORDS');

  await page.getByTestId('3d-simplified-nozzle-load-basis').selectOption('LOAD_CASES_PCD');
  await expect(nozzle).toHaveAttribute('data-basis', 'LOAD_CASES_PCD_OPE', { timeout: 15000 });
  const cases = (await result()).nozzleChecks[0].loads.signed.F_N;
  for (const a of ['X', 'Y', 'Z']) expect(Math.abs(cases[a] - frame[a]), a).toBeLessThan(0.01);
  await expect(nozzle).toContainText('OPE − SUS');
});

// Step S6b: B31.3 code stress. No ratio until the allowables have a source; then ratio = stress / allowable.
test('Code stress: ratios appear once the allowables have a source [SIMULATED]', async ({ page }) => {
  await page.goto('/Simplified_Analysis/');
  await page.getByTestId('nav-tab-3d-analysis').click();
  await page.getByTestId('3d-simplified-mock-bm01').click();
  await page.getByTestId('3d-simplified-support-load-method').selectOption('LOAD_CASES_PCD');
  await expect(page.getByTestId('3d-simplified-code-table')).toBeVisible({ timeout: 20000 });
  // While a run is going the rows show as running, with no cases yet.
  const code = async () => page.evaluate(() => window.useAppStore.getState().activeReportContext?.result?.supportLoads?.loadCases?.code ?? []);
  await expect.poll(async () => (await code()).length, { timeout: 20000 }).toBe(2);
  const held = await code();
  expect(held.map((c) => c.id)).toEqual(['SUS', 'EXP']);
  expect(held.every((c) => c.rows.every((r) => r.ratio === null && r.stress_MPa > 0))).toBe(true);

  await page.getByRole('button', { name: 'Params' }).click();
  await expect(page.getByTestId('3d-simplified-code-status')).toContainText('needs a source');
  await page.getByTestId('3d-simplified-code-source').fill('Test basis [SIMULATED]');
  await expect(page.getByTestId('3d-simplified-code-status')).toContainText('Code ratios are on');
  await expect.poll(async () => { const c = await code(); return c.length > 0 && c.every((x) => Number.isFinite(x.maxRatio)); }, { timeout: 20000 }).toBe(true);
  const exp = (await code()).find((c) => c.id === 'EXP');
  const top = exp.rows.reduce((a, b) => (b.ratio > a.ratio ? b : a));
  expect(Math.abs(top.ratio - top.stress_MPa / top.allowable_MPa)).toBeLessThan(1e-9);
  expect(top.note).toMatch(/assumed (LR elbow|tee)|model row/);

  // S6c: corners are LR elbow arcs; Sharp corners brings back the S6b bend zones and a higher EXP ratio.
  expect(exp.rows.some((r) => r.zone === 'elbow' && /LR elbow R 229 mm/.test(r.note))).toBe(true);
  await page.getByTestId('3d-simplified-case-elbows').selectOption('CHORDS');
  const sharp = async () => { const c = (await code()).find((x) => x.id === 'EXP'); return c && Number.isFinite(c.maxRatio) && c.rows.every((r) => r.zone !== 'elbow') ? c.maxRatio : 0; };
  await expect.poll(sharp, { timeout: 20000 }).toBeGreaterThan(exp.maxRatio);
});

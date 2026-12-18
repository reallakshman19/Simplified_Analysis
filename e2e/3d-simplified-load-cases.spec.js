import { test, expect } from '@playwright/test';
import { chooseCalcSample, openResultDetail } from './calc3d-viewport-helpers.js';
import { chooseMethod, chooseSolveMode } from './helpers/solveMode.js';

// Step S6a: Load cases (PCD) with contact and friction runs in a real browser worker.
// BM-01 [SIMULATED] has rests and guides and none lifts off, so SUS equals the weight.
test('Load cases (PCD): SUS support loads, case table, OPE states [SIMULATED]', async ({ page }) => {
  await page.goto('/Simplified_Analysis/');
  await page.getByTestId('nav-tab-3d-analysis').click();
  await chooseCalcSample(page, 'bm01');

  const method = page.getByTestId('3d-simplified-support-load-method');
  await expect(method.locator('optgroup[label="Solver"] option[value="LOAD_CASES_PCD"]')).toHaveCount(1);
  await chooseMethod(page, '3d-simplified-support-load-method', 'LOAD_CASES_PCD');
  await openResultDetail(page, 'Support Reactions');
  await expect(page.getByTestId('3d-simplified-support-load-running')).toHaveCount(0, { timeout: 20000 });
  const loads = await page.evaluate(() => window.useAppStore.getState().activeReportContext.result.supportLoads);
  expect(loads.methodId).toBe('SL-F-PCD-PIPING-LOAD-CASES');
  expect(loads.failed).toBeFalsy();
  expect(loads.loadCases.status).toBe('CALCULATED');
  expect(Math.abs(loads.summary.imbalance_N ?? loads.summary.knownSegmentWeight_N - loads.summary.knownReaction_N)).toBeLessThan(0.01);

  const table = page.getByTestId('3d-simplified-case-table');
  await expect(table).toBeVisible();
  await page.getByTestId('3d-simplified-case-pick-SUS').click();
  const rest = loads.loadCases.cases[0].rows.find((r) => r.state);
  await expect(page.getByTestId(`3d-simplified-case-state-SUS-${rest.supportId}`)).toHaveText(`${rest.state} (Z contact)`);
  await page.getByTestId('3d-simplified-case-pick-OPE').click();
  const ope = loads.loadCases.cases.find((c) => c.id === 'OPE').rows.find((r) => r.supportId === rest.supportId);
  await expect(page.getByTestId(`3d-simplified-case-state-OPE-${rest.supportId}`)).toHaveText(`${ope.state} (Z contact)`);
});

test('Beam-element FEA replaces the displayed case results when a restraint changes the reaction', async ({ page }) => {
  await page.goto('/Simplified_Analysis/');
  await page.getByTestId('nav-tab-3d-analysis').click();
  await chooseCalcSample(page, 'l-bend');
  await chooseSolveMode(page, 'FULL');
  await page.getByTestId('3d-simplified-browser-row-node-B').click();
  await page.getByTestId('3d-simplified-support-type').selectOption('rest');
  const toggle = page.getByTestId('3d-simplified-results-drawer-toggle');
  if (await toggle.getAttribute('aria-expanded') === 'false') await toggle.click();
  await page.getByTestId('3d-simplified-results-tab-supports').click();
  await page.getByTestId('3d-simplified-result-case').selectOption('OPE', { timeout: 20000 });
  const drawer = page.getByTestId('3d-simplified-results-drawer');
  const row = drawer.getByTestId('3d-simplified-drawer-row').filter({ has: page.getByRole('button', { name: 'Locate SUP-B', exact: true }) });
  const held = row.locator('td').nth(3);
  const fx = row.locator('td').nth(4);
  await expect(held).toHaveText('Z');
  await expect(fx).toHaveText('0');

  await page.getByTestId('3d-simplified-support-flag-x').check();
  await expect(held).toHaveText('X, Z');
  await expect.poll(async () => Math.abs(Number(await fx.textContent()))).toBeGreaterThan(100);

  await page.getByTestId('3d-simplified-support-preset').click();
  await expect(held).toHaveText('Z');
  await expect(fx).toHaveText('0');
});

test('the friction toggle reruns Beam-element FEA and saves its setting without editing the support', async ({ page }) => {
  await page.goto('/Simplified_Analysis/');
  await page.getByTestId('nav-tab-3d-analysis').click();
  const project = {
    schemaVersion: '3d-calc-project-v1',
    model: {
      nodes: {
        A: { pos: [0, 0, 0], type: 'anchor' },
        B: { pos: [2000, 0, 0], type: 'guide', restraint: { y: true, z: true }, gap_mm: 0.05, frictionFactor: 0.35 },
      },
      segments: [{ id: 'AB', startNode: 'A', endNode: 'B', compType: 'PIPE', length_mm: 2000, length_in: 2000 / 25.4,
        od_mm: 114.3, wall_mm: 6, od_in: 114.3 / 25.4, wt_in: 6 / 25.4, material: 'A106-B',
        materialDensity_kg_m3: 7850, fluidDensity_kg_m3: 0, insulationThickness_mm: 0 }],
    },
    params: { E_psi: 29.5e6, alpha_in_in_F: 6.5e-6, deltaT_F: 100 },
    settings: { calcMethod: 'CODE_PCD', supportLoadMethod: 'LOAD_CASES_PCD', nozzleLoadBasis: 'LOAD_CASES_PCD', verticalAxis: 'Z' },
  };
  const open = page.getByTestId('3d-simplified-open-project-input');
  await open.setInputFiles({ name: 'contact-test.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(project)) });
  const toggle = page.getByRole('button', { name: 'Include friction' });
  const guide = () => page.evaluate(() => window.useAppStore.getState().activeReportContext?.result.supportLoads?.loadCases?.cases
    .find(item => item.id === 'OPE')?.rows.find(row => row.nodeId === 'B'));
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(async () => (await guide())?.F_N.X).toBeLessThan(-30);
  const baseline = await guide();
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await expect.poll(async () => Math.abs((await guide())?.F_N.X ?? Infinity)).toBeLessThan(0.001);
  const off = await guide();
  expect(off.F_N.Z).toBeCloseTo(baseline.F_N.Z, 3);
  expect(off.gap_mm).toBe(0.05);
  expect(off.fixedDofs).toEqual(['y', 'z']);

  const download = page.waitForEvent('download');
  await page.getByTestId('3d-simplified-save-project').click();
  const saved = await (await download).path();
  await toggle.click();
  await expect.poll(async () => (await guide())?.F_N.X).toBeLessThan(-30);
  await open.setInputFiles(saved);
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await expect.poll(async () => Math.abs((await guide())?.F_N.X ?? Infinity)).toBeLessThan(0.001);
  expect(await page.evaluate(() => window.useAppStore.getState().activeReportContext.input.model.supports.find(s => s.nodeId === 'B').frictionFactor)).toBe(0.35);
});

// The L-bend [SIMULATED] has anchors only (no contact), so the OPE case gives the same nozzle
// loads as the Frame (PCD) basis: a consistency check of the wiring, not an independent one.
test('Nozzle loads from Load cases (PCD) OPE match Frame (PCD) on an anchors-only model [SIMULATED]', async ({ page }) => {
  await page.goto('/Simplified_Analysis/');
  await page.getByTestId('nav-tab-3d-analysis').click();
  await chooseCalcSample(page, 'l-bend');
  const result = async () => page.evaluate(() => window.useAppStore.getState().activeReportContext?.result);

  await openResultDetail(page, 'Nodal Stress Summary');
  await page.getByRole('region', { name: 'Nodal Stress Summary', exact: true }).locator('td', { hasText: /^C$/ }).first().click();
  await page.getByTestId('3d-simplified-nozzle-enabled').check();
  await page.getByTestId('3d-simplified-nozzle-vesselOD_in').fill('96');
  await page.getByTestId('3d-simplified-nozzle-vesselThk_in').fill('0.75');
  const nozzle = page.getByTestId('3d-simplified-nozzle-result');
  await chooseMethod(page, '3d-simplified-nozzle-load-basis', 'FRAME_PCD');
  await expect(nozzle).toHaveAttribute('data-basis', 'FRAME_PCD_OPERATING', { timeout: 15000 });
  const frame = (await result()).nozzleChecks[0].loads.signed.F_N;
  // Frame (PCD) draws corners sharp, so Load cases (PCD) is compared with Sharp corners (S6c).
  await page.getByRole('button', { name: 'Params' }).click();
  await page.getByTestId('3d-simplified-case-elbows').selectOption('CHORDS');

  await chooseMethod(page, '3d-simplified-nozzle-load-basis', 'LOAD_CASES_PCD');
  await expect(nozzle).toHaveAttribute('data-basis', 'LOAD_CASES_PCD_OPE', { timeout: 15000 });
  const cases = (await result()).nozzleChecks[0].loads.signed.F_N;
  for (const a of ['X', 'Y', 'Z']) expect(Math.abs(cases[a] - frame[a]), a).toBeLessThan(0.01);
  await expect(nozzle).toContainText('OPE − SUS');
});

// Step S6b: B31.3 code stress. No ratio until the allowables have a source; then ratio = stress / allowable.
test('Code stress: ratios appear once the allowables have a source [SIMULATED]', async ({ page }) => {
  await page.goto('/Simplified_Analysis/');
  await page.getByTestId('nav-tab-3d-analysis').click();
  await chooseCalcSample(page, 'bm01');
  await chooseMethod(page, '3d-simplified-support-load-method', 'LOAD_CASES_PCD');
  await openResultDetail(page, 'Nodal Stress Summary');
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

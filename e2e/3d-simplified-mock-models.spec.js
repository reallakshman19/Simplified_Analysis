import { test, expect } from '@playwright/test';
import { chooseCalcSample, openResultDetail, openResults, openToolGroup } from './calc3d-viewport-helpers.js';

// The 3D Calc mock bar loads each [SIMULATED] test model in one click.
const MOCKS = ['l-bend', 'z-shape', 'u-loop', '3d-route', 'bm01'];

test('3D Calc sample picker loads and runs the selected test model [SIMULATED]', async ({ page }) => {
  await page.goto('/Simplified_Analysis/');
  await page.getByTestId('nav-tab-3d-analysis').click();
  await expect(page.getByTestId('3d-simplified-mock-bar')).toBeVisible();
  for (const id of MOCKS) {
    await chooseCalcSample(page, id);
    const result = await page.evaluate(() => window.useAppStore.getState().activeReportContext?.result);
    expect(result?.results?.legResults?.length, id).toBeGreaterThan(0);
    expect(['PASSED', 'FAILED', 'MARGINAL'], `${id} ${result?.status}`).toContain(result?.status);
  }
});

test('S302 shows operating lift-off and can run sustained condition 3', async ({ page }) => {
  await page.goto('/Simplified_Analysis/');
  await page.getByTestId('nav-tab-3d-analysis').click();
  await chooseCalcSample(page, 's302');
  const verticalAxis = page.getByTestId('3d-simplified-support-load-vertical-axis');
  await expect(verticalAxis).toHaveValue('Y');
  await openResultDetail(page, 'Support Reactions');
  const supportState = (id) => page.getByTestId(`3d-simplified-case-state-${id}-SUP-50`);
  // The case table opens on OPE (pickCase); pick SUS first.
  await page.getByTestId('3d-simplified-case-pick-SUS').click({ timeout: 20000 });
  await expect(supportState('SUS')).toHaveText('holding (Y contact)', { timeout: 20000 });
  await page.getByTestId('3d-simplified-case-pick-OPE').click();
  await expect(supportState('OPE')).toHaveText('lifted off (Y contact)');

  await chooseCalcSample(page, 's302-condition-3');
  await expect.poll(() => page.evaluate(() => {
    const loadCases = window.useAppStore.getState().activeReportContext?.result?.supportLoads?.loadCases;
    const sus = loadCases?.cases?.find(({ id }) => id === 'SUS');
    const stress = loadCases?.code?.find(({ id }) => id === 'SUS')?.rows.find(({ segmentId }) => segmentId === '45-50');
    return Boolean(sus && !sus.rows.some(({ nodeId }) => nodeId === '50') && stress?.ratio > 1);
  }), { timeout: 20000 }).toBe(true);

  await chooseCalcSample(page, 'ps-3d-ten-leg');
  await expect(verticalAxis).toHaveValue('Z');
});

test('restraint edits update canvas tags and current case directions even when the reactions are near zero', async ({ page }) => {
  await page.goto('/Simplified_Analysis/');
  await page.getByTestId('nav-tab-3d-analysis').click();
  await chooseCalcSample(page, 's302');
  const picker = page.getByTestId('3d-simplified-result-case');
  await picker.selectOption('OPE', { timeout: 20000 });
  const toggle = page.getByTestId('3d-simplified-results-drawer-toggle');
  if (await toggle.getAttribute('aria-expanded') === 'false') await toggle.click();
  await page.getByTestId('3d-simplified-results-tab-supports').click();
  const drawer = page.getByTestId('3d-simplified-results-drawer');
  const row = drawer.getByTestId('3d-simplified-drawer-row').filter({ has: page.getByRole('button', { name: 'Locate SUP-50', exact: true }) });
  const held = row.locator('td').nth(3);
  const supportTag = page.getByTestId('3d-simplified-support-tag-50');
  await expect(row).toContainText('lifted off (Y contact)');
  await expect(held).toHaveText('None');

  await page.getByTestId('3d-simplified-browser-row-node-50').click();
  await page.getByTestId('3d-simplified-support-flag-z').check();
  await expect(supportTag).toContainText('Y, Z');
  await expect(held).toHaveText('Z');

  await page.getByTestId('3d-simplified-support-flag-x').check();
  await expect(supportTag).toContainText('X, Y, Z');
  await page.getByTestId('3d-simplified-run').click();
  await expect(held).toHaveText('X, Z');
  await expect(row).toContainText('lifted off (Y contact)');
  await expect(picker).toHaveValue('OPE');
  const operating = await page.evaluate(() => window.useAppStore.getState().activeReportContext.result.supportLoads.loadCases.cases
    .find(c => c.id === 'OPE').rows.find(r => r.nodeId === '50'));
  expect(operating.move_mm.Y).toBeCloseTo(22.524, 2);
  expect(Math.hypot(...Object.values(operating.F_N))).toBeLessThan(0.01);

  await picker.selectOption('SUS');
  await expect(held).toHaveText('X, Y, Z');
  await expect(row).toContainText('holding (Y contact)');
});

test('S301 opens on the canvas and its standalone benchmark preserves the current model', async ({ page }) => {
  await page.goto('/Simplified_Analysis/');
  await page.getByTestId('nav-tab-3d-analysis').click();
  await chooseCalcSample(page, 's301');
  const activeReport = () => page.evaluate(() => {
    const report = window.useAppStore.getState().activeReportContext?.result;
    const rows = report?.supportLoads?.loadCases?.cases?.find(({ id }) => id === 'OPE')?.rows;
    return { segments: report?.results?.legResults?.length ?? 0, supports: rows?.map(({ nodeId }) => nodeId) ?? [] };
  });
  const model = { segments: 6, supports: ['10', '20', '50'] };
  await expect.poll(activeReport, { timeout: 20000 }).toEqual(model);

  await page.getByTestId('3d-simplified-mock-bar').click();
  await page.getByRole('button', { name: 'S301 benchmark', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'S301 benchmark' });
  await expect(dialog).toContainText('ASME B31.3-2022 Appendix S · Example 1');
  const comparison = dialog.getByTestId('s301-comparison-table');
  await expect(comparison.locator('tbody tr')).toHaveCount(47, { timeout: 20000 });
  await expect(comparison.getByRole('row', { name: /EXP 40 mid/ })).toContainText('186.83');
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect.poll(activeReport).toEqual(model);
});

test('CAESAR II Tutorial A compares contact, reactions and stress in an independent results dialog', async ({ page }) => {
  await page.goto('/Simplified_Analysis/');
  await page.getByTestId('nav-tab-3d-analysis').click();
  await chooseCalcSample(page, 's302');
  const activeCase = page.getByTestId('3d-simplified-result-case');
  await activeCase.selectOption('SUS');

  await page.getByTestId('3d-simplified-mock-bar').click();
  await page.getByTestId('3d-simplified-caesar-tutorial-a-benchmark').click();
  const dialog = page.getByRole('dialog', { name: 'CAESAR II Tutorial A' });
  await expect(dialog.getByTestId('tutorial-a-contact')).toContainText('3D Calc lifted off');
  for (const [label, id, row] of [
    ['Movements', 'movement', 'OPE 28 DY'],
    ['Support reactions', 'support', 'SUS 35 FY'],
    ['Pump discharge nozzle', 'nozzle', 'OPE 5 MZ'],
    ['SUS code stress', 'sus', 'SUS 10 · 5-10'],
    ['EXP code stress', 'exp', 'EXP node 10 · header max'],
  ]) {
    await dialog.getByText(new RegExp('^' + label + ' \\(')).click();
    await expect(dialog.getByTestId('tutorial-a-' + id).getByRole('row', { name: new RegExp(row) })).toBeVisible();
  }
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(activeCase).toHaveValue('SUS');
  await expect(page.getByTestId('3d-simplified-browser-row-node-50')).toBeVisible();
});

test('CAESAR II Tutorial A loads on the canvas with its hanger and lift-off results', async ({ page }) => {
  await page.goto('/Simplified_Analysis/');
  await page.getByTestId('nav-tab-3d-analysis').click();
  await chooseCalcSample(page, 'caesar-tutorial-a');
  await expect(page.getByTestId('3d-simplified-browser-row-node-35')).toBeVisible();
  await openResultDetail(page, 'Support Reactions');
  await page.getByTestId('3d-simplified-case-pick-SUS').click({ timeout: 20000 });
  await expect(page.getByTestId('3d-simplified-case-state-SUS-SUP-35')).toHaveText('holding (Y contact)', { timeout: 20000 });
  await page.getByTestId('3d-simplified-case-pick-OPE').click();
  await expect(page.getByTestId('3d-simplified-case-state-OPE-SUP-35')).toHaveText('lifted off (Y contact)');
  const drawer = page.getByTestId('3d-simplified-results-drawer');
  await expect(drawer.getByRole('button', { name: 'Locate PUMP-5', exact: true })).toBeVisible();
  await page.getByTestId('3d-simplified-browser-row-node-28').click();
  await expect(page.getByTestId('3d-simplified-support-spring-preload')).not.toBeEmpty();
  await drawer.getByRole('button', { name: 'Equipment Loads', exact: true }).click();
  await expect(drawer.getByTestId('3d-simplified-equipment-loads')).toContainText('Pump discharge');
});

test('Tutorial B loads both stages on the canvas and compares them with Tutorial A', async ({ page }) => {
  test.setTimeout(60000);
  await page.goto('/Simplified_Analysis/');
  await page.getByTestId('nav-tab-3d-analysis').click();
  await chooseCalcSample(page, 'caesar-tutorial-b2');
  await openResultDetail(page, 'Support Reactions');
  await page.getByTestId('3d-simplified-case-pick-OPE').click();
  await expect(page.getByTestId('3d-simplified-case-state-OPE-SUP-35')).toHaveText('holding (Y contact)');

  await chooseCalcSample(page, 'caesar-tutorial-b3');
  await expect(page.getByTestId('3d-simplified-browser-row-node-140')).toBeVisible();
  const drawer = await openResults(page);
  await page.getByTestId('3d-simplified-result-case').selectOption('OPE');
  const pump = page.getByRole('button', { name: 'Open pump loads for Pump discharge' });
  await pump.press('Enter');
  const mx = drawer.getByTestId('3d-simplified-pump-benchmark-OPE').getByRole('row', { name: /^MX /u });
  await expect(mx).toContainText('-2755.00');
  await expect(mx).toContainText('-2703.62');
  await page.getByTestId('3d-simplified-browser-row-node-40').click();
  const rate = page.getByTestId('3d-simplified-support-anchor-spring-z');
  const originalRate = await rate.inputValue();
  const editedRate = String(Math.round(Number(originalRate) / 2));
  await rate.fill(editedRate);
  await page.getByTestId('3d-simplified-run').click();
  await pump.press('Enter');
  await expect(mx).not.toContainText('-2703.62');
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('3d-simplified-save-project').click()]);
  await page.getByTestId('3d-simplified-open-project-input').setInputFiles(await download.path());
  await page.getByTestId('3d-simplified-browser-row-node-40').click();
  await expect(rate).toHaveValue(editedRate);

  await page.getByTestId('3d-simplified-mock-bar').click();
  await page.getByTestId('3d-simplified-caesar-tutorial-b-benchmark').click();
  const comparison = page.getByRole('dialog', { name: 'CAESAR II Tutorial B' });
  const contact = comparison.getByTestId('tutorial-b-contact').getByRole('row', { name: /OPE node 35/u });
  await expect(contact).toContainText('lifted off', { timeout: 30000 });
  await expect(contact).toContainText('holding');
  await expect(contact).toContainText('no rest');
  await expect(comparison.getByTestId('tutorial-b-pump').getByRole('row', { name: /^OPE MX/u })).toContainText('7,418.6');
  await comparison.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(rate).toHaveValue(editedRate);
});

test('CAEPIPE Problem 2 loads the branched model and keeps it open during comparison', async ({ page }) => {
  test.setTimeout(60000);
  await page.goto('/Simplified_Analysis/');
  await page.getByTestId('nav-tab-3d-analysis').click();
  await chooseCalcSample(page, 'caepipe-problem-2');
  await page.getByTestId('3d-simplified-browser-row-pipe-40-45').click();
  const properties = page.getByTestId('3d-simplified-properties-panel');
  await expect(properties).toContainText('219.07');
  await page.getByTestId('3d-simplified-browser-row-pipe-105-110A').click();
  await expect(properties).toContainText('260');
  await expect(page.getByRole('button', { name: 'Open hanger SH-20B' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Open hanger SH-115B' })).toBeVisible();
  await page.getByTestId('3d-simplified-result-case').selectOption('OPE');
  await page.getByRole('button', { name: 'Open pump loads for Pump suction' }).press('Enter');
  const drawer = page.getByTestId('3d-simplified-results-drawer');
  await expect(drawer.getByTestId('3d-simplified-equipment-load-results')).toContainText('-5299.53');
  await page.getByTestId('3d-simplified-mock-bar').click();
  await page.getByTestId('3d-simplified-caepipe-problem-2-benchmark').click();
  const benchmark = page.getByRole('dialog', { name: 'CAEPIPE Problem 2' });
  const mz = benchmark.getByTestId('caepipe-problem-2-pump').getByRole('row', { name: /^OPE 50 MZ/u });
  await expect(mz).toContainText('-1652.0');
  await expect(mz).toContainText('-1584.6');
  await benchmark.getByText('Movements', { exact: true }).click();
  await expect(benchmark.getByTestId('caepipe-problem-2-movements').locator('tbody tr')).toHaveCount(162);
  await benchmark.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(page.getByTestId('3d-simplified-browser-row-node-115B')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Open pump loads for Pump suction' })).toBeVisible();
});

test('the sustained SIF multiplier updates Tutorial A canvas stress and survives Save/Open', async ({ page }) => {
  await page.goto('/Simplified_Analysis/');
  await page.getByTestId('nav-tab-3d-analysis').click();
  await chooseCalcSample(page, 'caesar-tutorial-a');

  const drawer = await openResults(page);
  await drawer.getByTestId('3d-simplified-results-tab-stress').click();
  const category = drawer.getByRole('combobox', { name: 'Code category' });
  await category.selectOption('SUS');
  const stress = drawer.getByTestId('3d-simplified-drawer-row')
    .filter({ has: page.getByRole('button', { name: 'Locate 5-10', exact: true }) })
    .getByRole('cell').nth(2);
  await expect(stress).toHaveText(/^5\.6590/u);

  const openParams = page.getByTestId('3d-simplified-params-toggle');
  const closeParams = page.getByRole('button', { name: 'Close parameters' });
  const multiplier = page.getByRole('combobox', { name: /^Sustained SIF multiplier/u });
  await openParams.click();
  await expect(multiplier).toHaveValue('0.75');
  await multiplier.selectOption('1');
  await closeParams.click();
  await expect(stress).toHaveText(/^7\.2422/u);

  const downloadPromise = page.waitForEvent('download');
  await page.getByTestId('3d-simplified-save-project').click();
  const path = await (await downloadPromise).path();
  await openParams.click();
  await multiplier.selectOption('0.75');
  await closeParams.click();
  await expect(stress).toHaveText(/^5\.6590/u);

  await page.getByTestId('3d-simplified-open-project-input').setInputFiles(path);
  await expect(page.getByTestId('3d-simplified-project-message')).toContainText('Opened');
  // Open resets the view choices, so the drawer falls back to its default category.
  await category.selectOption('SUS');
  await expect(stress).toHaveText(/^7\.2422/u);
  await openParams.click();
  await expect(multiplier).toHaveValue('1');
});

test('Tutorial A hanger and pump markers open live results with published comparisons', async ({ page }) => {
  test.setTimeout(60000);
  await page.goto('/Simplified_Analysis/');
  await page.getByTestId('nav-tab-3d-analysis').click();
  await chooseCalcSample(page, 'caesar-tutorial-a');

  const hanger = page.getByRole('button', { name: 'Open hanger SH-28' });
  await expect(hanger).toBeVisible();
  await hanger.press('Enter');
  await expect(page.getByTestId('3d-simplified-support-type')).toHaveValue('spring-hanger');
  await expect(page.getByLabel('Hanger tag')).toHaveValue('SH-28');

  const casePicker = page.getByTestId('3d-simplified-result-case');
  await casePicker.selectOption('OPE');
  await openToolGroup(page, 'results');
  await page.getByTestId('3d-simplified-show-loads').check();
  const loadMarker = page.getByRole('button', { name: 'Open OPE load for SH-28' });
  await expect(loadMarker).toBeVisible();
  await loadMarker.press('Enter');
  const hangerComparison = page.getByTestId('3d-simplified-hanger-benchmark');
  const hot = hangerComparison.getByRole('row', { name: /OPE hanger load/u });
  await expect(hot).toContainText('1208.96');
  await expect(hangerComparison.getByRole('row', { name: /SUS to OPE Y travel/u })).toContainText('0.7499');

  const pump = page.getByRole('button', { name: 'Open pump loads for Pump discharge' });
  await expect(pump).toBeVisible();
  await pump.press('Enter');
  const pumpComparison = page.getByTestId('3d-simplified-pump-benchmark-OPE');
  const moment = pumpComparison.getByRole('row', { name: /^MX /u });
  await expect(moment).toContainText('-9879.79');
  await expect(pumpComparison.locator('tbody tr')).toHaveCount(6);
  const axes = page.getByLabel('Load axes');
  await axes.selectOption('local');
  await expect(page.getByRole('row', { name: /Local radial/u }).first()).toBeVisible();
  await casePicker.selectOption('SUS');
  const sus = page.getByTestId('3d-simplified-pump-benchmark-SUS');
  await expect(sus.getByRole('row', { name: /^MX /u })).toContainText('-78.68');

  await hanger.press('Enter');
  const preload = page.getByTestId('3d-simplified-support-spring-preload');
  const input = String(Number(await preload.inputValue()) + 100);
  await preload.fill(input);
  await page.getByTestId('3d-simplified-run').click();
  await casePicker.selectOption('OPE');
  await loadMarker.press('Enter');
  await expect.poll(async () => Number(await hot.getByRole('cell').nth(2).textContent())).toBeGreaterThan(1210);
  await pump.press('Enter');
  await expect(pumpComparison.locator('tbody tr')).toHaveCount(6);
  await expect(moment.getByRole('cell').nth(2)).not.toHaveText('-9879.79');

  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('3d-simplified-save-project').click()]);
  await chooseCalcSample(page, 's301');
  await expect(pump).toHaveCount(0);
  await page.getByTestId('3d-simplified-open-project-input').setInputFiles(await download.path());
  await expect(hanger).toBeVisible();
  await hanger.press('Enter');
  await expect(preload).toHaveValue(input);
  await expect(pump).toBeVisible();
});

import { test, expect } from '@playwright/test';
import { canvas, chooseCalcSample, openResults, openToolGroup, probe, settle } from './calc3d-viewport-helpers.js';
import { chooseMethod, chooseSolveMode } from './helpers/solveMode.js';

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => { window.__SIMPLIFIED_ANALYSIS_E2E__ = true; });
  await page.goto('/Simplified_Analysis/');
  await page.getByTestId('nav-tab-3d-analysis').click();
});

test('the two toolbar rows retain samples and open the intake guide on demand', async ({ page }) => {
  const analysis = page.getByTestId('3d-simplified-analysis-toolbar');
  const project = page.getByTestId('3d-simplified-project-toolbar');
  const guide = page.getByRole('dialog', { name: 'Model Intake Guide' });
  const guideIcon = page.getByRole('button', { name: 'Model Intake Guide', exact: true });
  const samples = page.getByRole('dialog', { name: 'Samples and benchmarks' });
  await expect(guide).toBeHidden();
  await expect(samples).toBeHidden();
  await guideIcon.click();
  await expect(guide.getByRole('button', { name: 'Home / Viewer', exact: true })).toBeVisible();
  await expect(guide.getByRole('button', { name: 'Sketcher', exact: true })).toBeVisible();
  await expect(guide.getByRole('button', { name: 'PCF Table', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(guide).toBeHidden();
  await expect(guideIcon).toBeFocused();

  await chooseCalcSample(page, 's302');
  await expect(samples).toBeHidden();
  await expect(page.getByTestId('3d-simplified-result-case')).toBeVisible();
  const heights = [await analysis.boundingBox(), await project.boundingBox()];
  expect(heights[1].y).toBeCloseTo(heights[0].y + heights[0].height, 0);
  expect(heights[0].height + heights[1].height).toBeLessThan(88);
  await page.setViewportSize({ width: 960, height: 780 });
  expect((await analysis.boundingBox()).height + (await project.boundingBox()).height).toBeLessThan(96);
  await page.getByRole('button', { name: 'Clear saved layout' }).click();
  await expect(project.getByRole('status')).toContainText('Saved layout cleared');

  await guideIcon.click();
  await guide.getByRole('button', { name: 'Sketcher', exact: true }).click();
  await expect(page.getByTestId('3d-simplified-analysis-tab')).toBeHidden();
});

test('viewport groups share one row and disclose only their own controls', async ({ page }) => {
  await chooseCalcSample(page, 'l-bend');
  const group = page.getByRole('group', { name: 'Viewport tool groups' });
  const camera = group.getByRole('button', { name: 'Camera', exact: true });
  const edit = group.getByRole('button', { name: 'Edit', exact: true });
  const display = group.getByRole('button', { name: 'Display', exact: true });
  const overlays = group.getByRole('button', { name: 'Overlays', exact: true });
  const fit = page.getByTestId('3d-simplified-view-fit');
  const support = page.getByTestId('3d-simplified-tool-support');
  const units = page.getByTestId('3d-simplified-hud-units');
  const deflected = page.getByTestId('3d-simplified-deflected-toggle');
  const positions = await Promise.all([camera, edit, display, overlays].map(icon => icon.boundingBox()));
  expect(new Set(positions.map(p => Math.round(p.y))).size).toBe(1);
  await expect(fit).toBeHidden();
  await expect(support).toBeHidden();
  await expect(units).toBeHidden();
  await expect(deflected).toBeHidden();
  await camera.click();
  await expect(fit).toBeVisible();
  await fit.click();
  await edit.click();
  await expect(fit).toBeHidden();
  await expect(support).toBeVisible();
  await display.click();
  await expect(support).toBeHidden();
  await expect(units).toBeVisible();
  await overlays.click();
  await expect(units).toBeHidden();
  await expect(deflected).toBeVisible();
  await overlays.click();
  await expect(deflected).toBeHidden();
});

test('floating parameters move and resize, keep their bounds, and jump to load cases', async ({ page }) => {
  const params = page.getByTestId('3d-simplified-params-toggle');
  const panel = page.getByRole('dialog', { name: '3D Solver Process and Material Parameters' });
  const move = panel.getByRole('button', { name: 'Move 3D Solver Parameters' });
  const resize = panel.getByRole('button', { name: 'Resize 3D Solver Parameters' });
  await params.click();
  await expect(move).toBeFocused();
  const initial = await panel.boundingBox();
  await dragHandle(page, move, -260, 30);
  const moved = await panel.boundingBox();
  expect(moved.x).toBeCloseTo(initial.x - 260, 0);
  expect(moved.y).toBeCloseTo(initial.y + 30, 0);
  await dragHandle(page, resize, 120, -95);
  const resized = await panel.boundingBox();
  expect(resized.width).toBeCloseTo(initial.width + 120, 0);
  expect(resized.height).toBeCloseTo(initial.height - 95, 0);
  await resize.press('ArrowLeft');
  expect((await panel.boundingBox()).width).toBeCloseTo(resized.width - 8, 0);

  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await expect(params).toBeFocused();
  await page.getByRole('button', { name: 'Load cases', exact: true }).click();
  expect((await panel.boundingBox()).x).toBeCloseTo(moved.x, 0);
  await expect(panel.getByTestId('3d-simplified-load-cases')).toBeInViewport();
  await expect(panel.getByTestId('3d-simplified-case-install')).toBeInViewport();
  await panel.getByRole('button', { name: 'Close parameters' }).click();
  await expect(panel).toBeHidden();
  await expect(page.getByRole('button', { name: 'Load cases', exact: true })).toBeFocused();
});

test('Model and Inputs floats while reactions and stress are accessed from Results', async ({ page }) => {
  await chooseCalcSample(page, 's302');
  const dock = page.getByTestId('3d-simplified-results-panel');
  const drawer = page.getByTestId('3d-simplified-results-drawer');
  const launch = page.getByTestId('3d-simplified-project-toolbar').getByRole('button', { name: 'Model and Inputs', exact: true });
  const screening = page.getByRole('dialog', { name: 'Model and Inputs', exact: true });
  await expect(screening).toBeHidden();
  await launch.click();
  await expect(screening.getByTestId('3d-simplified-imported-model-summary')).toContainText('Nodes: 13');
  const bounds = await screening.boundingBox();
  await dragHandle(page, screening.getByRole('button', { name: 'Move Model and Inputs' }), -150, 24);
  expect((await screening.boundingBox()).x).toBeCloseTo(bounds.x - 150, 0);
  await screening.getByRole('button', { name: 'Resize Model and Inputs' }).press('ArrowRight');
  expect((await screening.boundingBox()).width).toBeCloseTo(bounds.width + 8, 0);
  await screening.getByRole('button', { name: 'Close Model and Inputs' }).click();
  await expect(launch).toBeFocused();
  await expect(dock.getByRole('button', { name: 'Supports', exact: true })).toHaveCount(0);
  await expect(dock.getByRole('button', { name: 'Stress', exact: true })).toHaveCount(0);

  await openResults(page);
  await drawer.getByTestId('3d-simplified-results-tab-supports').click();
  await drawer.getByRole('button', { name: 'Support Reactions', exact: true }).click();
  await expect(drawer.getByTestId('3d-simplified-results-tab-supports')).toHaveAttribute('aria-pressed', 'true');
  const reactions = drawer.getByRole('region', { name: 'Support Reactions' });
  await expect(reactions.getByTestId('3d-simplified-support-load-summary')).toContainText('Total reaction N');
  await expect(dock.getByRole('region', { name: 'Support Reactions' })).toHaveCount(0);

  await drawer.getByTestId('3d-simplified-results-tab-stress').click();
  await drawer.getByRole('button', { name: 'Nodal Stress Summary', exact: true }).click();
  await expect(drawer.getByTestId('3d-simplified-results-tab-stress')).toHaveAttribute('aria-pressed', 'true');
  const stress = drawer.getByRole('region', { name: 'Nodal Stress Summary' });
  await expect(stress.getByTestId('3d-simplified-stress-summary-row').first()).toBeVisible();
  await drawer.getByTestId('3d-simplified-results-tab-movements').click();
  await expect(drawer.getByTestId('3d-simplified-engineering-result-table').getByRole('columnheader', { name: 'dx mm' })).toBeVisible();
  await expect(stress).toBeVisible();
});

test('Results pops out, moves and resizes, and docks with the current table state', async ({ page }) => {
  await chooseCalcSample(page, 's302');
  const drawer = await openResults(page);
  const supports = drawer.getByTestId('3d-simplified-results-tab-supports');
  await supports.click();
  await drawer.getByLabel('Result filter').selectOption('lifted');
  await drawer.getByLabel('Results rows per page').selectOption('250');
  const popOut = drawer.getByRole('button', { name: 'Pop out results' });
  await popOut.click();
  const window = page.getByRole('dialog', { name: 'Results', exact: true });
  const handle = window.getByRole('button', { name: 'Move Results' });
  await expect(handle).toBeFocused();
  await expect(window.getByTestId('3d-simplified-results-tab-supports')).toHaveAttribute('aria-pressed', 'true');
  await expect(window.getByLabel('Result filter')).toHaveValue('lifted');
  await expect(window.getByLabel('Results rows per page')).toHaveValue('250');
  const bounds = await window.boundingBox();
  await dragHandle(page, handle, -110, 24);
  expect((await window.boundingBox()).x).toBeCloseTo(bounds.x - 110, 0);
  await window.getByRole('button', { name: 'Resize Results' }).press('ArrowRight');
  expect((await window.boundingBox()).width).toBeCloseTo(bounds.width + 8, 0);
  await window.getByRole('button', { name: 'Dock results', exact: true }).click();
  await expect(window).toBeHidden();
  await expect(popOut).toBeFocused();
  await expect(drawer.getByLabel('Results rows per page')).toHaveValue('250');
  await expect(drawer.getByLabel('Result filter')).toHaveValue('lifted');
});

test('floating Model and Inputs covers canvas load markers and exposes them again when closed', async ({ page }) => {
  await chooseCalcSample(page, 'l-bend');
  await openToolGroup(page, 'results');
  await page.getByTestId('3d-simplified-show-loads').check();
  const marker = page.getByTestId('3d-simplified-load-marker-C');
  await expect(marker).toBeVisible();
  await page.getByRole('button', { name: 'Model and Inputs', exact: true }).click();
  const window = page.getByRole('dialog', { name: 'Model and Inputs', exact: true });
  const bounds = await window.boundingBox();
  const point = await marker.boundingBox();
  const x = point.x + point.width / 2, y = point.y + point.height / 2;
  await dragHandle(page, window.getByRole('button', { name: 'Move Model and Inputs' }),
    x - bounds.x - bounds.width / 2, y - bounds.y - bounds.height / 2);
  await expect.poll(() => marker.evaluate(element => {
    const rect = element.getBoundingClientRect();
    return document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)?.closest('[role="dialog"]')?.id;
  })).toBe('calc3d-screening');
  await window.getByRole('button', { name: 'Close Model and Inputs' }).click();
  await marker.click();
  await expect(page.getByTestId('3d-simplified-results-tab-supports')).toHaveAttribute('aria-pressed', 'true');
});

test('the canvas context menu inserts a catalog valve and preserves it through history and Save/Open', async ({ page }) => {
  await chooseCalcSample(page, 'l-bend');
  await page.waitForFunction(() => window.__SIMPLIFIED_ANALYSIS_VIEW__?.project()?.A);
  await settle(page);
  const { points: { A, B } } = await probe(page);
  const box = await canvas(page).boundingBox();
  await page.mouse.click(box.x + (A[0] + B[0]) / 2, box.y + (A[1] + B[1]) / 2, { button: 'right' });
  await page.getByTestId('3d-simplified-ctx-rigid').click();
  const catalog = page.getByRole('dialog', { name: 'Add rigid component', exact: true });
  const parts = catalog.getByLabel('Valve or flange');
  const gate = parts.locator('option').filter({ hasText: /Flanged Gate Valve/i }).first();
  await expect(gate).toHaveCount(1);
  await parts.selectOption(await gate.getAttribute('value'));
  await expect(catalog).toContainText('LOADCALC component-weight master');
  await catalog.getByRole('button', { name: 'Insert rigid', exact: true }).click();
  const rigids = page.getByRole('region', { name: 'Rigid members' });
  await expect(rigids.getByRole('button', { name: 'Clear rigid S1~rigid' })).toBeVisible();
  await expect(page.getByTestId('3d-simplified-legend')).toContainText('RIGID');
  const saved = page.waitForEvent('download');
  await page.getByTestId('3d-simplified-save-project').click();
  const file = await (await saved).path();
  await openToolGroup(page, 'edit');
  await page.getByTestId('3d-simplified-undo').click();
  await expect(rigids).toContainText('Right-click a straight pipe');
  await page.getByTestId('3d-simplified-redo').click();
  await expect(rigids.getByRole('button', { name: 'Clear rigid S1~rigid' })).toBeVisible();
  await rigids.getByRole('button', { name: 'Clear rigid S1~rigid' }).click();
  await expect(rigids).toContainText('Right-click a straight pipe');
  await page.getByTestId('3d-simplified-open-project-input').setInputFiles(file);
  await expect(rigids.getByRole('button', { name: 'Clear rigid S1~rigid' })).toBeVisible();
});

test('Tutorial B shows stress MPa with a partial-pressure basis and makes mixed solvers explicit', async ({ page }) => {
  await chooseCalcSample(page, 'caesar-tutorial-b2');
  await chooseMethod(page, '3d-simplified-support-load-method', 'FRAME');
  await expect(page.getByTestId('3d-simplified-solve-mode')).toHaveValue('CUSTOM');
  const drawer = await openResults(page);
  await drawer.getByTestId('3d-simplified-results-tab-supports').click();
  await expect(drawer).toContainText('Weight-only support loads');
  await page.getByTestId('3d-simplified-result-case').selectOption('OPE');
  await drawer.getByTestId('3d-simplified-results-tab-stress').click();
  await expect(drawer.getByLabel('Code category')).toHaveValue('EXP');
  await drawer.getByRole('button', { name: 'Nodal Stress Summary', exact: true }).click();
  await expect(drawer).toContainText('Highest calculated EXP stresses');
  await expect(drawer.getByTestId('3d-simplified-code-ratio-basis')).toContainText('membrane-only pressure');
  await expect(drawer.getByTestId('3d-simplified-code-pick-EXP')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('3d-simplified-result-case').selectOption('SUS');
  await expect(drawer.getByLabel('Code category')).toHaveValue('SUS');
  await expect(drawer.getByTestId('3d-simplified-code-pick-SUS')).toHaveAttribute('aria-pressed', 'true');
  await chooseSolveMode(page, 'FULL');
  await expect(page.getByTestId('3d-simplified-support-load-method')).toHaveValue('LOAD_CASES_PCD');
  await expect(page.getByTestId('3d-simplified-solve-mode')).toHaveValue('FULL');
  await expect(page.getByTestId('3d-simplified-custom-methods')).toBeHidden();
});

test('the console shortcut opens a readable trace with independent actions', async ({ page }) => {
  await chooseCalcSample(page, 'l-bend');
  const dock = page.getByTestId('3d-simplified-results-panel');
  await dock.getByRole('button', { name: 'Console', exact: true }).click();
  const console = dock.getByTestId('3d-simplified-debug-console');
  const toggle = console.getByRole('button', { name: /Engine Debug Console/ });
  const trace = console.getByLabel('Solver trace');
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(trace.getByRole('listitem').first()).toBeVisible();
  expect(await trace.evaluate(element => element.scrollTop)).toBe(0);
  expect(await trace.evaluate(element => element.scrollWidth)).toBe(await trace.evaluate(element => element.clientWidth));
  await expect(console.getByRole('button', { name: 'Copy', exact: true })).toBeVisible();
  await console.getByRole('button', { name: 'Clear', exact: true }).click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(trace).toContainText('Run the model to generate a solver trace');
});

async function dragHandle(page, handle, dx, dy) {
  const rect = await handle.boundingBox();
  const x = rect.x + rect.width / 2;
  const y = rect.y + rect.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 6 });
  await page.mouse.up();
}

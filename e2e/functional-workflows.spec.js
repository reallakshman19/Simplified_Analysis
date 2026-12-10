import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

test('PCF Stage 2 previews the loaded geometry and Debug downloads its session log', async ({ page }) => {
  await page.goto('/Simplified_Analysis/');
  await page.getByTestId('nav-tab-pcf').click();
  const stage2 = page.getByRole('button', { name: /Stage 2/ });
  await stage2.click();
  await expect(page.getByText(/Load pipe geometry/)).toBeVisible();
  await page.getByTestId('nav-tab-home').click();
  await page.locator('input[type=file]').setInputFiles('benchmarks/fixtures/pcf/test2.pcf');
  await page.getByRole('button', { name: /Generate 3D/ }).click();
  await page.getByTestId('nav-tab-pcf').click();
  await stage2.click();
  await expect(page.getByText('Target Plane: XY')).toBeVisible();
  await expect(page.getByRole('row').nth(1)).toContainText('[0.00, 50.00]');
  await expect(page.getByRole('row').nth(2)).toContainText('[50.00, 50.00]');
  await page.getByTestId('nav-tab-diagnostics').click();
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download Log' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^spl2-log-.*\.md$/);
  expect(readFileSync(await download.path(), 'utf8')).toContain('PCF parsed from text');
});

test('inch PCF route reaches 2D and Reports with normalized dimensions [SIMULATED]', async ({page}) => {
  const errors=[];
  page.on('pageerror', err=>errors.push(err.message));
  await page.goto('/Simplified_Analysis/');
  await page.locator('textarea').first().fill([
    'UNITS-CO-ORDS INCH', 'UNITS-BORE INCH',
    'PIPE','    END-POINT    0 0 0 4','    END-POINT    120 0 0 4','    ITEM-CODE    TEST-A',
    'PIPE','    END-POINT    120 0 0 4','    END-POINT    120 240 0 4','    ITEM-CODE    TEST-B',
  ].join('\n'));
  await page.getByRole('button',{name:/Generate 3D/i}).click();
  await expect(page.getByText(/2 components rendered/i)).toBeVisible();
  await page.getByRole('button',{name:/Edit in 2D Sketcher/i}).click();
  await page.getByTitle('Send Sketcher graph to Simplified 2D').click();
  await expect(page.getByTestId('imported-2d-model')).toContainText('3 nodes · 2 segments');
  const a=page.getByTestId('imported-2d-anchor-1');
  const b=page.getByTestId('imported-2d-anchor-2');
  await a.selectOption({index:1}); await b.selectOption({index:2});
  await page.getByTestId('imported-2d-confirm-spec').check();
  await page.getByTestId('run-2d-calculation').click();
  await expect(page.getByTestId('2d-calculation-results')).toBeVisible();
  await page.getByTestId('imported-2d-confirm-spec').uncheck();
  await expect(page.getByTestId('2d-calculation-results')).toHaveCount(0);
  await expect(page.getByTestId('run-2d-calculation')).toBeDisabled();
  await page.getByTestId('nav-tab-reports').click();
  await expect(page.getByText('STALE — Recalculate before issue.', { exact: true }).first()).toBeVisible();
  await expect(page.getByTestId('report-preview')).toContainText('2D Simplified Calculation');
  await expect(page.getByTestId('report-preview')).toContainText('SIMPLIFIED_2D_L_SHAPE');
  const report = await page.evaluate(() => window.useAppStore.getState().activeReportContext);
  expect(report.input.nodes).toHaveLength(3);
  expect(report.input.segments.map(({ diameter }) => diameter)).toEqual([100, 100]);
  expect(report.result.axes.X.netDiff).toBeCloseTo(10,7);
  expect(report.result.axes.Y.netDiff).toBeCloseTo(20,7);
  expect(errors).toEqual([]);
});

test('a rejected PCF replacement clears the previous Viewer model [SIMULATED]', async ({ page }) => {
  await page.goto('/Simplified_Analysis/');
  const text = page.locator('textarea').first();
  const generate = page.getByRole('button', { name: /Generate 3D/i });
  const pipe = 'PIPE\nEND-POINT 0 0 0 100\nEND-POINT 3048 0 0 100';
  await text.fill(pipe);
  await generate.click();
  await expect(page.getByText(/1 components rendered/i)).toBeVisible();
  await text.fill('UNITS-CO-ORDS FT\n' + pipe);
  const dialog = page.waitForEvent('dialog');
  const click = generate.click();
  const warning = await dialog;
  await warning.accept();
  await click;
  expect(warning.message()).toContain('invalid, conflicting, or misplaced UNITS-CO-ORDS');
  await expect(page.getByText(/0 components rendered/i)).toBeVisible();
  await expect(page.getByRole('button', { name: /Edit in 2D Sketcher/i })).toBeDisabled();
  await expect(page.getByRole('button', { name: /Send to GC 3D/i })).toBeDisabled();
});

test('Viewer sends its own selected pipe and guide after an independent Sketcher push [SIMULATED]', async ({ page }) => {
  const pipe = readFileSync('benchmarks/fixtures/pcf/test1.pcf', 'utf8');
  const guide = readFileSync('benchmarks/fixtures/pcf/test3.pcf', 'utf8');
  await page.goto('/Simplified_Analysis/');
  await page.locator('textarea').first().fill(`${pipe}\n${guide}`);
  await page.getByRole('button', { name: /Generate 3D/ }).click();
  await expect(page.getByText(/2 components rendered/i)).toBeVisible();

  await page.getByTestId('nav-tab-sketcher').click();
  const pcfxInput = page.getByTestId('sketcher-import-pcfx-input');
  await pcfxInput.setInputFiles('benchmarks/fixtures/pcfx-roundtrip/bend.pcfx.json');
  await expect(page.getByTestId('topology-diagnostics-summary')).toContainText('IMPORT_PCFX —');
  await pcfxInput.setInputFiles({ name: 'unrelated.json', mimeType: 'application/json', buffer: Buffer.from('{"other":1}') });
  await expect(page.getByTestId('topology-diagnostics-summary')).toContainText('IMPORT_PCFX_FAILED');
  await page.getByTestId('sketcher-push-to-3d-simplified').click();
  const summary = page.getByTestId('3d-simplified-imported-model-summary');
  await expect(summary).toContainText('Segments: 2');

  await page.getByTestId('nav-tab-home').click();
  await page.evaluate(() => {
    const viewer = window.useAppStore.getState();
    viewer.toggleSelection(viewer.components.find(component => component.type === 'PIPE').id);
  });
  await page.getByRole('button', { name: 'Send to GC 3D' }).click();
  await expect(summary).toContainText('Segments: 1');
  await expect(summary).toContainText('Supports: 1');
  const supports = await page.evaluate(() => window.useAppStore.getState().activeReportContext.input.model.supports);
  expect(supports.map(support => support.type.toLowerCase())).toEqual(['guide']);
});

test('PCF table keeps the previous value on a blank edit and shows committed coordinates in Stage 1 [SIMULATED]', async ({ page }) => {
  await page.goto('/Simplified_Analysis/');
  await page.locator('input[type=file]').setInputFiles('benchmarks/fixtures/pcf/test1.pcf');
  await page.getByRole('button', { name: /Generate 3D/ }).click();
  await page.evaluate(() => {
    const viewer = window.useAppStore.getState();
    viewer.toggleSelection(viewer.components[0].id);
  });
  await page.getByTestId('nav-tab-pcf').click();
  const x = page.getByRole('spinbutton', { name: /P2 X$/ });
  const y = page.getByRole('spinbutton', { name: /P2 Y$/ });
  await x.clear();
  await x.press('Tab');
  await expect(x).toHaveValue('100');
  await expect(page.getByRole('status').filter({ hasText: 'The previous value was kept.' })).toBeVisible();

  await y.fill('20');
  await y.press('Enter');
  await x.fill('0');
  await x.press('Enter');
  await page.getByRole('button', { name: /Stage 1/ }).click();
  await expect(page.getByRole('row').nth(1)).toContainText('"x":0,"y":20,"z":0');
});

test('the GC3D workspace and Reports show the same qualification verdict', async ({ page }) => {
  const pcf = readFileSync('benchmarks/fixtures/pcf/test2.pcf', 'utf8');
  await page.goto('/Simplified_Analysis/');
  await page.locator('textarea').first().fill(pcf);
  await page.getByRole('button', { name: /Generate 3D/i }).click();
  await page.getByRole('button', { name: /Edit in 2D Sketcher/i }).click();
  await page.getByTestId('sketcher-push-to-3d-simplified').click();
  await expect(page.getByTestId('3d-simplified-model-validation-status')).toHaveText('PASSED_WITH_WARNINGS');
  await expect(page.getByTestId('3d-simplified-gc3d-status')).toHaveText('GC3D: NOT_QUALIFIED');
  const workspaceReport = JSON.parse(await page.getByTestId('3d-simplified-report-json').textContent());
  expect(workspaceReport.gc3dStatus).toBe('NOT_QUALIFIED');
  await page.getByTestId('nav-tab-reports').click();
  await expect(page.getByTestId('report-preview')).toContainText('NOT_QUALIFIED');
  const result = await page.evaluate(() => window.useAppStore.getState().activeReportContext.result);
  expect(result.status).toBe(workspaceReport.gc3dStatus);
  expect(result.results.overallResult).toBe(result.status);
});

test('GC3D blocks a nominal-bore-only PCF until actual dimensions are entered [SIMULATED]', async ({ page }) => {
  await page.goto('/Simplified_Analysis/');
  await page.locator('input[type=file]').setInputFiles('benchmarks/fixtures/pcf/test1.pcf');
  await page.getByRole('button', { name: /Generate 3D/ }).click();
  await page.getByRole('button', { name: 'Send to GC 3D' }).click();
  const context = () => page.evaluate(() => window.useAppStore.getState().activeReportContext);
  const before = await context();
  expect(before.input.segments[0]).toMatchObject({ dn_mm: 100, od_in: null, wt_in: null });
  expect(before.result.results.legResults).toEqual([]);
  await expect(page.getByRole('alert').filter({ hasText: 'Pipe dimensions are missing' })).toBeVisible();

  const od = page.getByRole('spinbutton', { name: 'Outside Diameter (in)' });
  const wall = page.getByRole('spinbutton', { name: 'Wall Thickness (in)' });
  await page.getByRole('button', { name: /Edit dimensions for/ }).click();
  await od.fill('4.5');
  expect((await context()).result.results.legResults).toEqual([]);
  await wall.fill('0.237');
  const after = await context();
  expect(after.input.model.segments[0].pipe.od_mm).toBeCloseTo(114.3);
  expect(after.input.model.segments[0].pipe.wall_mm).toBeCloseTo(0.237 * 25.4);
  expect(after.input.model.segments[0].provenance.pipeSectionSource).toBe('manual-3d-segment-properties');
  expect(after.result.results.legResults).toHaveLength(1);
  await wall.clear();
  expect((await context()).result.results.legResults).toEqual([]);
});

test('the rack designer applies the persisted project spacing margin [SIMULATED]', async ({ page }) => {
  await page.goto('/Simplified_Analysis/');
  await page.getByTestId('nav-tab-settings').click();
  await page.getByTestId('settings-field-rackSpacingMargin').fill('125');
  await page.reload();
  await page.getByTestId('nav-tab-simpAnalysis').click();
  await page.getByTestId('pipe-solver-subtab-piperack').click();
  await page.getByRole('button', { name: '+ Add' }).click();
  await page.getByRole('button', { name: /Design Pipe Rack Section/i }).click();
  await expect(page.getByRole('spinbutton', { name: 'Base Gap (mm)' })).toHaveValue('125');
  await expect(page.getByText(/StdGap\(150\)/)).toBeVisible();
});

test('manual U-loop centers its width inside the anchor span', async ({ page }) => {
  await page.goto('/Simplified_Analysis/');
  await page.getByTestId('nav-tab-simpAnalysis').click();
  await page.getByTestId('pipe-solver-subtab-2d').click();
  await page.locator('select').filter({ has: page.getByRole('option', { name: 'U-Loop' }) }).selectOption('U-Loop');
  const run = page.getByTestId('run-2d-calculation');
  await run.click();
  await expect(page.getByTestId('2d-calculation-results')).toBeVisible();
  const report = await page.evaluate(() => window.useAppStore.getState().activeReportContext);
  expect(report.input.nodes.map(({ x }) => x)).toEqual([0, 45, 45, 55, 55, 100]);
  expect(report.result.axes.X.netDiff).toBe(100);
  await page.getByText('Loop Width (W):', { exact: true }).locator('..').locator('input').fill('100');
  await run.click();
  await expect(page.getByRole('alert')).toHaveText('Loop width must be smaller than the anchor distance.');
  await expect(page.getByTestId('2d-calculation-results')).toHaveCount(0);
});

test('Pipe Rack benchmark opens correct workspace and executes the fixture', async ({page}) => {
  await page.goto('/Simplified_Analysis/');
  await page.getByTestId('nav-tab-benchmarks').click();
  await page.getByTestId('load-benchmark-PR-LOOP-001').click();
  await expect(page.getByTestId('tab-panel-simpAnalysis')).toBeVisible();
  await expect(page.getByTestId('live-benchmark-fixture')).toContainText('PR-LOOP-001');
  await expect(page.getByTestId('live-benchmark-verdict')).toContainText('PASSED');
  await expect(page.getByTestId('live-benchmark-fixture')).toContainText('L10');
  await page.getByRole('button',{name:'View fixture report in Reports'}).click();
  await expect(page.getByTestId('report-preview')).toContainText('Benchmark fixture');
});

test('editable Pipe Rack blocks invalid spacing and recovers after correction [SIMULATED]', async ({ page }) => {
  await page.goto('/Simplified_Analysis/');
  await page.getByTestId('nav-tab-simpAnalysis').click();
  await page.getByTestId('pipe-solver-subtab-piperack').click();
  const spacing = page.getByText(/^Spacing Step \(/).locator('..').locator('input');
  const run = page.getByRole('button', { name: /Run Loop Nesting/i });
  await spacing.fill('-2.5');
  await run.click();
  await expect(page.getByTestId('pipe-rack-result-status')).toHaveText('NOT_QUALIFIED');
  await expect(page.getByRole('alert')).toContainText('Spacing step must be finite and greater than zero.');
  await expect(page.getByRole('columnheader', { name: /Loop Width/i })).toHaveCount(0);
  await page.getByTestId('nav-tab-reports').click();
  const report = await page.evaluate(() => window.useAppStore.getState().activeReportContext.result);
  expect(report.status).toBe('NOT_QUALIFIED');
  expect(report.lines).toEqual([]);
  await page.getByTestId('nav-tab-simpAnalysis').click();
  await spacing.fill('2.5');
  await run.click();
  await expect(page.getByRole('columnheader', { name: /Loop Width/i })).toBeVisible();
});

test('Extended 3D reports a failed flange screening when pressure exceeds the rating and nozzle loads are absent [SIMULATED]', async ({ page }) => {
  await page.goto('/Simplified_Analysis/');
  await page.getByTestId('nav-tab-simpAnalysis').click();
  await page.getByText('3D Solver', { exact: true }).click();
  await page.getByTestId('pipe-solver-load-mock').click();
  await page.getByTestId('pipe-solver-mock-3d-l').click();
  const calculate = page.getByRole('button', { name: /Run Calculation/i });
  await expect(calculate).toBeEnabled();
  await page.getByText(/^Design Prs \(/).locator('..').locator('input').fill('656');
  await calculate.click();
  await expect(page.getByTestId('extended-result-status')).toHaveText('[FAILED]');
  await page.getByTestId('nav-tab-reports').click();
  await expect(page.getByTestId('report-preview')).toContainText('FAILED');
  await expect(page.getByTestId('report-preview')).toContainText('FLANGE_DESIGN_PRESSURE_EXCEEDS_RATING');
  const result = await page.evaluate(() => window.useAppStore.getState().activeReportContext.result);
  expect(result.status).toBe('FAILED');
  expect(result.flange.status).toBe('FAIL');
  expect(result.mist.status).toBe('NOT_QUALIFIED');
});

for (const [subtab, sizeLabel, resultTestId] of [
  ['2d', 'Size (in - Nominal):', '2d-calculation-results'],
  ['3d', 'Size (in):', 'extended-result-status'],
]) {
  test(`Pipe Solver ${subtab.toUpperCase()} rejects an unsupported pipe size in the result and report [SIMULATED]`, async ({ page }) => {
    await page.goto('/Simplified_Analysis/');
    await page.getByTestId('nav-tab-simpAnalysis').click();
    await page.getByTestId(`pipe-solver-subtab-${subtab}`).click();
    await page.getByTestId('pipe-solver-load-mock').click();
    await page.getByTestId(`pipe-solver-mock-${subtab}-l`).click();
    await page.getByText(sizeLabel, { exact: true }).locator('..').locator('input').fill('999');
    await page.getByTestId(`run-${subtab}-calculation`).click();
    await expect(page.getByTestId(resultTestId)).toContainText('NOT_QUALIFIED');
    await expect(page.getByRole('alert')).toContainText('NPS 999, schedule 40 is unsupported.');

    await page.getByTestId('nav-tab-reports').click();
    const result = await page.evaluate(() => window.useAppStore.getState().activeReportContext.result);
    expect(result.status).toBe('NOT_QUALIFIED');
    expect(result.diagnostics).toEqual([expect.objectContaining({ code: 'EXT_PIPE_SECTION_UNSUPPORTED' })]);
    expect(result.axes.X.force).toBeNull();
  });
}

test('Pipe Solver identifies GUIDED_CANTILEVER and 2D_BUNDLE methodologies and screening wording in UI and Reports across 2D, 3D, and Pipe Rack', async ({ page }) => {
  await page.goto('/Simplified_Analysis/');
  await page.getByTestId('nav-tab-simpAnalysis').click();

  // 1. Manual 2D (GUIDED_CANTILEVER then 2D_BUNDLE)
  await page.getByTestId('pipe-solver-subtab-2d').click();
  await page.getByTestId('pipe-solver-methodology').selectOption('GUIDED_CANTILEVER');
  await page.getByTestId('run-2d-calculation').click();
  await expect(page.getByTestId('2d-calculation-results')).toContainText('Screening Evaluation Results');
  await expect(page.getByTestId('2d-calculation-results')).toContainText('Guided Cantilever — Simplified 2D L-Shape');
  await page.getByTestId('nav-tab-reports').click();
  await expect(page.getByTestId('report-preview')).toContainText('2D Simplified Calculation (Screening)');
  await expect(page.getByTestId('report-preview')).toContainText('SIMPLIFIED_2D_L_SHAPE');
  await expect(page.getByTestId('report-preview')).toContainText('Guided Cantilever — Simplified 2D L-Shape');
  await expect(page.getByTestId('report-preview')).toContainText('Simplified screening/design-aid calculation');

  await page.getByTestId('nav-tab-simpAnalysis').click();
  await page.getByTestId('pipe-solver-methodology').selectOption('2D_BUNDLE');
  await page.getByTestId('run-2d-calculation').click();
  await expect(page.getByTestId('2d-calculation-results')).toContainText('Simp. 2D Bundle Equations — Simplified 2D L-Shape (+ Friction)');
  await page.getByTestId('nav-tab-reports').click();
  await expect(page.getByTestId('report-preview')).toContainText('Simp. 2D Bundle Equations — Simplified 2D L-Shape (+ Friction)');

  // 2. 3D Solver (GUIDED_CANTILEVER then 2D_BUNDLE)
  await page.getByTestId('nav-tab-simpAnalysis').click();
  await page.getByTestId('pipe-solver-subtab-3d').click();
  await page.getByTestId('pipe-solver-load-mock').click();
  await page.getByTestId('pipe-solver-mock-3d-l').click();
  await page.getByTestId('pipe-solver-methodology').selectOption('GUIDED_CANTILEVER');
  await page.getByTestId('run-3d-calculation').click();
  await expect(page.getByText('3D Screening Results (Guided Cantilever + MIST + Koves)')).toBeVisible();
  await expect(page.getByText('1. PIPING STRESS SCREENING (Global Reactions)')).toBeVisible();
  await expect(page.getByText('2. VESSEL SHELL SCREENING (MIST)')).toBeVisible();
  await expect(page.getByText('3. FLANGE LEAKAGE SCREENING (Koves)')).toBeVisible();
  await expect(page.getByText(/Kellogg/i)).toHaveCount(0);
  await expect(page.getByText('Guided Cantilever + MIST + Koves (GUIDED_CANTILEVER_MIST)')).toBeVisible();
  await page.getByTestId('nav-tab-reports').click();
  await expect(page.getByTestId('report-preview')).toContainText('3D Pipe Solver Screening Calculation Sheet');
  await expect(page.getByTestId('report-preview')).toContainText('GUIDED_CANTILEVER_MIST');
  await expect(page.getByTestId('report-preview')).toContainText('Guided Cantilever + MIST + Koves');

  await page.getByTestId('nav-tab-simpAnalysis').click();
  await page.getByTestId('pipe-solver-methodology').selectOption('2D_BUNDLE');
  await page.getByTestId('run-3d-calculation').click();
  await expect(page.getByText('Simp. 2D Bundle Equations (3EI/L³ + Friction) + MIST + Koves (2D_BUNDLE_GUIDED_CANTILEVER)')).toBeVisible();
  await expect(page.getByText(/SIMPLIFIED_3D_METHOD/)).toHaveCount(0);
  await page.getByTestId('nav-tab-reports').click();
  await expect(page.getByTestId('report-preview')).toContainText('2D_BUNDLE_GUIDED_CANTILEVER');
  await expect(page.getByTestId('report-preview')).toContainText('Simp. 2D Bundle Equations (3EI/L³ + Friction) + MIST + Koves');

  // 3. Standalone Pipe Rack (GUIDED_CANTILEVER) & Nested Pipe Rack (2D_BUNDLE + HTML Export)
  await page.getByTestId('nav-tab-simpAnalysis').click();
  await page.getByTestId('pipe-solver-subtab-piperack').click();
  await page.getByTestId('pipe-solver-load-mock').click();
  await page.getByTestId('pipe-solver-mock-rack-solo').click();
  await page.getByTestId('pipe-solver-methodology').selectOption('GUIDED_CANTILEVER');
  await page.getByTestId('run-pipe-rack-calculation').click();
  await expect(page.getByText('Pipe Rack Screening Analysis Data')).toBeVisible();
  await expect(page.getByText(/Guided Cantilever Pipe Rack Loop Screening/)).toBeVisible();
  await expect(page.getByText('Standalone (1)')).toBeVisible();
  await expect(page.getByText(/KELLOGG_MIST/)).toHaveCount(0);
  await page.getByTestId('nav-tab-reports').click();
  await expect(page.getByTestId('report-preview')).toContainText('Pipe Rack Screening Calculation Report');
  await expect(page.getByTestId('report-preview')).toContainText('PIPERACK_LOOP_ORDER');
  await expect(page.getByTestId('report-preview')).toContainText('Guided Cantilever Pipe Rack Loop Screening');

  await page.getByTestId('nav-tab-simpAnalysis').click();
  await page.getByTestId('pipe-solver-load-mock').click();
  await page.getByTestId('pipe-solver-mock-rack-nested').click();
  await page.getByTestId('pipe-solver-methodology').selectOption('2D_BUNDLE');
  await page.getByTestId('run-pipe-rack-calculation').click();
  await expect(page.getByText(/Simp\. 2D Bundle Equations \(Pipe Rack Loop \+ Friction\)/)).toBeVisible();
  await expect(page.getByText('Outermost (1)')).toBeVisible();
  await expect(page.getByText(/SIMPLIFIED_RACK_METHOD/)).toHaveCount(0);
  await page.getByTestId('nav-tab-reports').click();
  await expect(page.getByTestId('report-preview')).toContainText('Pipe Rack Screening Calculation Report');
  await expect(page.getByTestId('report-preview')).toContainText('Simp. 2D Bundle Equations (Pipe Rack Loop + Friction)');

  const htmlDownload = page.waitForEvent('download');
  await page.getByTestId('report-export-html').click();
  const downloaded = await htmlDownload;
  const htmlText = readFileSync(await downloaded.path(), 'utf8');
  expect(htmlText).toContain('Pipe Rack Screening Calculation Report');
  expect(htmlText).toContain('Simp. 2D Bundle Equations (Pipe Rack Loop + Friction)');
  expect(htmlText).toContain('Simplified screening/design-aid calculation');
});

test('Pipe Solver blocks unsupported geometry in Manual 2D, Imported 2D, 3D, and Pipe Rack with no usable result', async ({ page }) => {
  await page.goto('/Simplified_Analysis/');
  await page.getByTestId('nav-tab-simpAnalysis').click();

  // 1. Manual 2D invalid U-Loop (W >= L)
  await page.getByTestId('pipe-solver-subtab-2d').click();
  await page.getByTestId('pipe-solver-profile-shape').selectOption('U-Loop');
  await page.getByTestId('pipe-solver-profile-W').fill('120');
  await page.getByTestId('run-2d-calculation').click();
  await expect(page.getByRole('alert')).toContainText('Loop width must be smaller than the anchor distance.');
  await expect(page.getByTestId('2d-calculation-results')).toHaveCount(0);

  // 2. Branched PCF -> Sketcher -> Imported 2D & 3D Solver both block unsupported branch topology
  await page.getByTestId('nav-tab-home').click();
  await page.locator('textarea').first().fill([
    'UNITS-CO-ORDS INCH', 'UNITS-BORE INCH',
    'PIPE', '    END-POINT    0 0 0 4', '    END-POINT    120 0 0 4', '    ITEM-CODE    RUN-1',
    'TEE', '    END-POINT    120 0 0 4', '    END-POINT    240 0 0 4', '    CENTRE-POINT    180 0 0', '    BRANCH1-POINT    180 120 0 4', '    ITEM-CODE    TEE-1',
    'PIPE', '    END-POINT    240 0 0 4', '    END-POINT    360 0 0 4', '    ITEM-CODE    RUN-2',
    'PIPE', '    END-POINT    180 120 0 4', '    END-POINT    180 240 0 4', '    ITEM-CODE    BR-1',
  ].join('\n'));
  await page.getByRole('button', { name: /Generate 3D/i }).click();
  await page.getByRole('button', { name: /Edit in 2D Sketcher/i }).click();
  await page.getByTitle('Send Sketcher graph to Simplified 2D').click();
  await expect(page.getByTestId('imported-2d-unsupported')).toContainText('Unsupported 2D Route');
  await expect(page.getByRole('alert')).toContainText(/Branch|Branched/);
  await expect(page.getByTestId('run-2d-calculation')).toBeDisabled();
  await expect(page.getByTestId('2d-calculation-results')).toHaveCount(0);

  await page.getByTestId('pipe-solver-subtab-3d').click();
  await expect(page.getByTestId('extended-result-status')).toHaveText('[UNSUPPORTED_GEOMETRY]');
  await expect(page.getByTestId('3d-geometry-alert')).toContainText(/Branch|Branched/);
  await expect(page.getByTestId('run-3d-calculation')).toBeDisabled();
  await expect(page.getByTestId('run-3d-calculation')).toHaveText('UNSUPPORTED GEOMETRY');
  await expect(page.getByText('1. PIPING STRESS SCREENING (Global Reactions)')).toHaveCount(0);

  // 3. Pipe Rack loop wider than anchor distance
  await page.getByTestId('pipe-solver-subtab-piperack').click();
  await page.getByText(/^Spacing Step \(/).locator('..').locator('input').fill('250');
  await page.getByTestId('run-pipe-rack-calculation').click();
  await expect(page.getByTestId('pipe-rack-result-status')).toHaveText('NOT_QUALIFIED');
  await expect(page.getByRole('alert')).toContainText('outermost loop must be narrower than the anchor distance');
  await expect(page.locator('[data-testid="tab-panel-simpAnalysis"] table')).toHaveCount(0);
});

test('Phase 2: 3D Solver validates flange rating, gasket, and temperature basis into Reports while keeping 2D pipe-only screening [SIMULATED]', async ({ page }) => {
  await page.goto('/Simplified_Analysis/');
  await page.getByTestId('nav-tab-simpAnalysis').click();
  await page.getByTestId('pipe-solver-subtab-3d').click();
  await page.getByTestId('pipe-solver-load-mock').click();
  await page.getByTestId('pipe-solver-mock-3d-l').click();

  // 1. Carbon Steel baseline shows basis (655 psi, App 2 spiral-wound G 9.836 in, PASS)
  await page.getByTestId('run-3d-calculation').click();
  await expect(page.getByText(/Rating:\s*655 psi/i)).toBeVisible();
  await expect(page.getByText(/Gasket G:\s*9\.836 in/)).toBeVisible();
  await expect(page.getByText(/Carbon Steel \(Group 1\.1\)/)).toBeVisible();

  const designPressure = page.getByText(/^Design Prs \(/).locator('..').locator('input');
  await designPressure.fill('');
  await expect(designPressure).toHaveValue('');
  await page.getByTestId('run-3d-calculation').click();
  await expect(page.getByTestId('extended-result-status')).toHaveText('[NOT_QUALIFIED]');
  await page.getByTestId('nav-tab-reports').click();
  await expect(page.getByTestId('report-preview')).toContainText('FLANGE_DESIGN_PRESSURE_INVALID');

  await page.getByTestId('nav-tab-simpAnalysis').click();
  await designPressure.fill('0');
  await expect(designPressure).toHaveValue('0');
  await page.getByTestId('run-3d-calculation').click();
  await expect(page.getByTestId('extended-result-status')).not.toHaveText('[NOT_QUALIFIED]');
  await page.getByTestId('nav-tab-reports').click();
  await expect(page.getByTestId('report-preview')).not.toContainText('FLANGE_DESIGN_PRESSURE_INVALID');
  await page.getByTestId('nav-tab-simpAnalysis').click();

  // 2. Unsupported Stainless Steel (Group 2.1) -> NOT_QUALIFIED + absent Rating/Capacity in UI & Reports
  await page.getByText('Material:', { exact: true }).locator('..').locator('select').selectOption('Austenitic Stainless Steel 18 Cr 8 Ni');
  await page.getByTestId('run-3d-calculation').click();
  await expect(page.getByTestId('extended-result-status')).toHaveText('[NOT_QUALIFIED]');
  await expect(page.getByRole('alert').first()).toContainText('Group 2.1');
  await expect(page.getByText(/Rating:\s*-/)).toBeVisible();
  await expect(page.getByText(/Capacity:\s*-/)).toBeVisible();
  await page.getByTestId('nav-tab-reports').click();
  await expect(page.getByTestId('report-preview')).toContainText('NOT_QUALIFIED');
  await expect(page.getByTestId('report-preview')).toContainText('FLANGE_MATERIAL_GROUP_UNSUPPORTED');

  // 3. Class 600 on Carbon Steel: the App 2 gasket table now has a G (1310 psi at 300 °F). The class 600
  //    B16.20 winding starts at 225.6 mm (class 300: 233.4), b0 = 0.375 in, so G = 9.770 in, not 9.836.
  //    The missing-gasket path is covered in tests/functional-workflows.test.js.
  await page.getByTestId('nav-tab-simpAnalysis').click();
  await page.getByText('Material:', { exact: true }).locator('..').locator('select').selectOption('Carbon Steel');
  await page.getByText('Flange Cls (#):', { exact: true }).locator('..').locator('select').selectOption('600');
  await page.getByTestId('run-3d-calculation').click();
  await expect(page.getByTestId('extended-result-status')).not.toHaveText('[NOT_QUALIFIED]');
  await expect(page.getByText(/Rating:\s*1310 psi/i)).toBeVisible();
  await expect(page.getByText(/Gasket G:\s*9\.770 in/)).toBeVisible();

  // 4. Out-of-range temperature (70 °F) for Class 300 on Carbon Steel -> NOT_QUALIFIED + pipe axes stay finite
  await page.getByText('Flange Cls (#):', { exact: true }).locator('..').locator('select').selectOption('300');
  await page.getByText(/^T_Operate \(/).locator('..').locator('input').fill('70');
  await page.getByTestId('run-3d-calculation').click();
  await expect(page.getByTestId('extended-result-status')).toHaveText('[NOT_QUALIFIED]');
  await expect(page.getByRole('alert').first()).toContainText('100 °F–700 °F');
  await page.getByTestId('nav-tab-reports').click();
  await expect(page.getByTestId('report-preview')).toContainText('FLANGE_TEMPERATURE_OUT_OF_RANGE');

  // 5. 2D Solver with Stainless Steel skips placeholder vessel flange check cleanly
  await page.getByTestId('nav-tab-simpAnalysis').click();
  await page.getByTestId('pipe-solver-subtab-2d').click();
  await page.getByText('Material:', { exact: true }).locator('..').locator('select').selectOption('Austenitic Stainless Steel 18 Cr 8 Ni');
  await page.getByTestId('run-2d-calculation').click();
  await expect(page.getByTestId('2d-calculation-results')).toContainText('SCREENING_ONLY');
  await page.getByTestId('nav-tab-reports').click();
  await expect(page.getByTestId('report-preview')).toContainText('SCREENING_ONLY');
});

async function downloadSavedProject(page, targetPath) {
  const downloadPromise = page.waitForEvent('download');
  await page.getByTestId('pipe-solver-save-project').click();
  const download = await downloadPromise;
  await download.saveAs(targetPath);
  return {
    filename: download.suggestedFilename(),
    json: JSON.parse(readFileSync(targetPath, 'utf8')),
  };
}

test('Phase 3: Save Project enforces Return to project, rejects invalid imports atomically, reopens in clean browser with report history, and marks stale on edit', async ({ page, browser }, testInfo) => {
  await page.goto('/Simplified_Analysis/');
  await page.getByTestId('nav-tab-simpAnalysis').click();

  // Configure non-default Metric settings and 2D_BUNDLE Z-Shape project inputs
  await page.getByTestId('pipe-solver-subtab-config').click();
  await page.getByTestId('pipe-solver-config-unit').selectOption('Metric');
  await page.getByTestId('pipe-solver-subtab-2d').click();
  await page.getByTestId('pipe-solver-methodology').selectOption('2D_BUNDLE');
  await page.getByTestId('pipe-solver-profile-shape').selectOption('Z-Shape');
  await page.getByTestId('pipe-solver-profile-Vx1').fill('6');
  await page.getByTestId('run-2d-calculation').click();
  await expect(page.getByTestId('2d-calculation-results')).toContainText('SCREENING_ONLY');

  // Save a checked/draft report revision before loading mock
  await page.getByTestId('nav-tab-reports').click();
  await page.getByTestId('report-prepared-by').fill('Alice Engineer');
  await page.getByTestId('report-save-revision').click();
  const savedRevision = await page.evaluate(() => window.useAppStore.getState().reportHistory[0]);
  expect(savedRevision?.revisionId).toBeTruthy();
  expect(savedRevision?.runId).toBeTruthy();
  await expect(page.getByTestId('report-history')).toContainText(savedRevision.revisionId);

  // Loading a mock disables Save Project until Return to project restores project basis
  await page.getByTestId('nav-tab-simpAnalysis').click();
  await page.getByTestId('pipe-solver-load-mock').click();
  await page.getByTestId('pipe-solver-mock-2d-l').click();
  await expect(page.getByTestId('pipe-solver-save-project')).toBeDisabled();
  await page.getByTestId('pipe-solver-return').click();
  await expect(page.getByTestId('pipe-solver-save-project')).toBeEnabled();

  const savedPath = testInfo.outputPath('manual-2d-project.json');
  const { filename, json } = await downloadSavedProject(page, savedPath);
  expect(filename).toBe('pipe-solver-manual-2d-2d_bundle-pipe-solver-project-v1.json');
  expect(json.schemaVersion).toBe('pipe-solver-project-v1');
  expect(json.projectVariant).toBe('manual-2d');
  expect(json.methodology).toBe('2D_BUNDLE');
  expect(json.settings.projectUnitSystem).toBe('metric');
  expect(json.extended.manual2DProfile.shape).toBe('Z-Shape');
  expect(json.reportEvidence.reportHistory).toHaveLength(1);
  expect(json.reportEvidence.reportHistory[0].revisionId).toBe(savedRevision.revisionId);

  // Reopen in a fresh clean browser context
  const cleanContext = await browser.newContext();
  const page2 = await cleanContext.newPage();
  try {
    await page2.goto('/Simplified_Analysis/');
    await page2.getByTestId('nav-tab-simpAnalysis').click();

    // Load a mock in page2 and confirm malformed / unknown-version imports fail closed cleanly
    await page2.getByTestId('pipe-solver-subtab-2d').click();
    await page2.getByTestId('pipe-solver-load-mock').click();
    await page2.getByTestId('pipe-solver-mock-2d-l').click();
    await expect(page2.getByTestId('pipe-solver-active-mock')).toBeVisible();

    await page2.getByTestId('pipe-solver-open-project-input').setInputFiles({
      name: 'malformed.json',
      mimeType: 'application/json',
      buffer: Buffer.from('{not valid json'),
    });
    await expect(page2.getByTestId('pipe-solver-project-error')).toContainText(/Invalid project JSON/i);
    await expect(page2.getByTestId('pipe-solver-active-mock')).toBeVisible();

    await page2.getByTestId('pipe-solver-return').click();
    await page2.getByTestId('pipe-solver-open-project-input').setInputFiles({
      name: 'unknown-version.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ ...json, schemaVersion: 'pipe-solver-project-v99' })),
    });
    await expect(page2.getByTestId('pipe-solver-project-error')).toContainText(/schemaVersion/i);
    await expect(page2.getByTestId('pipe-solver-methodology')).toHaveValue('GUIDED_CANTILEVER');

    // Open valid project file from a different active subtab and confirm subtab & inputs restore cleanly
    await page2.getByTestId('pipe-solver-subtab-3d').click();
    await page2.getByTestId('pipe-solver-open-project-input').setInputFiles(savedPath);
    await expect(page2.getByTestId('pipe-solver-project-status')).toContainText(/Opened/);
    await expect(page2.getByTestId('pipe-solver-project-error')).toHaveCount(0);
    await expect(page2.getByTestId('pipe-solver-methodology')).toHaveValue('2D_BUNDLE');
    await expect(page2.getByTestId('pipe-solver-profile-shape')).toHaveValue('Z-Shape');
    expect(Number(await page2.getByTestId('pipe-solver-profile-Vx1').inputValue())).toBeCloseTo(6, 5);
    await expect(page2.getByTestId('2d-calculation-results')).toHaveCount(0);

    // Restored report is shown as history, requiring an explicit Run before new review/issue
    await page2.getByTestId('nav-tab-reports').click();
    await expect(page2.getByTestId('no-active-report')).toBeVisible();
    await expect(page2.getByTestId('report-save-revision')).toHaveCount(0);
    await expect(page2.getByTestId('report-history')).toContainText(savedRevision.revisionId);
    await expect(page2.getByTestId('report-history')).toContainText(savedRevision.runId);
    await page2.getByTestId(`report-history-view-${savedRevision.revisionId}`).click();
    await expect(page2.getByTestId('historical-report-preview')).toContainText('2D Simplified Calculation');

    // Explicit Run creates a fresh active calculation context without losing saved history
    await page2.getByTestId('nav-tab-simpAnalysis').click();
    await page2.getByTestId('run-2d-calculation').click();
    await expect(page2.getByTestId('2d-calculation-results')).toContainText('SCREENING_ONLY');
    await page2.getByTestId('nav-tab-reports').click();
    await expect(page2.getByTestId('no-active-report')).toHaveCount(0);
    await expect(page2.getByTestId('report-preview')).toContainText('Simp. 2D Bundle Equations');
    await expect(page2.getByTestId('report-history')).toContainText(savedRevision.revisionId);

    // Changing one governing input marks the fresh result stale while preserving saved revision
    await page2.getByTestId('nav-tab-simpAnalysis').click();
    await page2.getByTestId('pipe-solver-profile-Vx1').fill('8');
    await expect(page2.getByTestId('2d-calculation-results')).toHaveCount(0);
    await page2.getByTestId('nav-tab-reports').click();
    await expect(page2.getByText('STALE — Recalculate before issue.', { exact: true }).first()).toBeVisible();
    await expect(page2.getByTestId('report-history')).toContainText(savedRevision.revisionId);
  } finally {
    await cleanContext.close();
  }
});

async function openSingleLinePipeRackSubtab(page) {
  await page.goto('/Simplified_Analysis/');
  await page.getByTestId('nav-tab-simpAnalysis').click();
  await page.getByTestId('pipe-solver-subtab-piperack').click();
  while (await page.locator('[data-testid="tab-panel-simpAnalysis"] button[title^="Remove Line "]').count() > 1) {
    await page.locator('[data-testid="tab-panel-simpAnalysis"] button[title^="Remove Line "]').last().click();
  }
  await expect(page.getByText('Piping Lines (1)')).toBeVisible();
}

async function verifyOpenedProjectInCleanContext(browser, filePath, verify) {
  const ctx = await browser.newContext();
  const cleanPage = await ctx.newPage();
  try {
    await cleanPage.goto('/Simplified_Analysis/');
    await cleanPage.getByTestId('nav-tab-simpAnalysis').click();
    await cleanPage.getByTestId('pipe-solver-open-project-input').setInputFiles(filePath);
    await expect(cleanPage.getByTestId('pipe-solver-project-status')).toContainText(/Opened/);
    await verify(cleanPage);
  } finally {
    await ctx.close();
  }
}

const phase3ProjectRoundTripCases = [
  {
    variant: 'imported-2d',
    filename: 'imported-2d-project.json',
    setup: async (page, state) => {
      await page.goto('/Simplified_Analysis/');
      await page.locator('textarea').first().fill([
        'UNITS-CO-ORDS INCH',
        'UNITS-BORE INCH',
        'PIPE', '    END-POINT    0 0 0 4', '    END-POINT    120 0 0 4', '    ITEM-CODE    P1',
        'PIPE', '    END-POINT    120 0 0 4', '    END-POINT    120 240 0 4', '    ITEM-CODE    P2',
      ].join('\n'));
      await page.getByRole('button', { name: /Generate 3D/i }).click();
      await page.getByRole('button', { name: /Edit in 2D Sketcher/i }).click();
      await page.getByTitle('Send Sketcher graph to Simplified 2D').click();
      await page.getByTestId('imported-2d-anchor-1').selectOption({ index: 1 });
      await page.getByTestId('imported-2d-anchor-2').selectOption({ index: 2 });
      await page.getByTestId('imported-2d-confirm-spec').check();
      await page.getByTestId('run-2d-calculation').click();
      const importedResult = page.getByTestId('2d-calculation-results');
      await expect(importedResult).toContainText('Screening Evaluation Results');
      state.importedResultBeforeSave = await importedResult.innerText();
    },
    verifyOpen: async (p, state) => {
      await expect(p.getByTestId('imported-2d-model')).toContainText('3 nodes · 2 segments');
      await expect(p.getByTestId('imported-2d-confirm-spec')).toBeChecked();
      await expect(p.getByTestId('2d-calculation-results')).toHaveCount(0);
      await p.getByTestId('run-2d-calculation').click();
      await expect(p.getByTestId('2d-calculation-results')).toHaveText(state.importedResultBeforeSave, { useInnerText: true });
    },
  },
  {
    variant: '3d',
    filename: 'three-d-project.json',
    setup: async (page) => {
      await page.goto('/Simplified_Analysis/');
      await page.locator('textarea').first().fill([
        'UNITS-CO-ORDS INCH',
        'UNITS-BORE INCH',
        'PIPE', '    END-POINT    0 0 0 8', '    END-POINT    120 0 0 8', '    ITEM-CODE    SEG-1',
        'PIPE', '    END-POINT    120 0 0 8', '    END-POINT    120 240 0 8', '    ITEM-CODE    SEG-2',
        'SUPPORT', '    CO-ORDS    0 0 0 8', '    SKEY    ANCH', '    ITEM-CODE    ANC-1',
        'SUPPORT', '    CO-ORDS    120 240 0 8', '    SKEY    ANCH', '    ITEM-CODE    ANC-2',
      ].join('\n'));
      await page.getByRole('button', { name: /Generate 3D/i }).click();
      await page.getByTestId('nav-tab-simpAnalysis').click();
      await page.getByTestId('pipe-solver-subtab-3d').click();
      await expect(page.getByTestId('run-3d-calculation')).toBeEnabled();
      await page.getByText(/^T_Operate \(/).locator('..').locator('input').fill('100');
      await page.getByText(/^Design Prs \(/).locator('..').locator('input').fill('');
      await page.getByText('Flange Cls (#):', { exact: true }).locator('..').locator('select').selectOption('300');
    },
    assertSaved: (saved) => {
      expect(saved.json.extended.vessel.designPress).toBeNull();
    },
    verifyOpen: async (p) => {
      await expect(p.getByTestId('extended-result-status')).toHaveText('[READY]');
      await expect(p.getByText(/^Design Prs \(/).locator('..').locator('input')).toHaveValue('');
      await expect(p.getByText('Flange Cls (#):', { exact: true }).locator('..').locator('select')).toHaveValue('300');
      await expect(p.getByText('1. PIPING STRESS SCREENING (Global Reactions)')).toHaveCount(0);
      await p.getByTestId('run-3d-calculation').click();
      await expect(p.getByTestId('extended-result-status')).toHaveText('[NOT_QUALIFIED]');
      await expect(p.getByText('1. PIPING STRESS SCREENING (Global Reactions)')).toBeVisible();
      await p.getByTestId('nav-tab-reports').click();
      await expect(p.getByTestId('report-preview')).toContainText('FLANGE_DESIGN_PRESSURE_INVALID');
    },
  },
  {
    variant: 'standalone-rack',
    filename: 'standalone-rack-project.json',
    setup: openSingleLinePipeRackSubtab,
    verifyOpen: async (p) => {
      await expect(p.getByText('Piping Lines (1)')).toBeVisible();
      await expect(p.getByTestId('pipe-rack-result-status')).toHaveCount(0);
      await p.getByTestId('run-pipe-rack-calculation').click();
      await expect(p.getByTestId('pipe-rack-result-status')).toBeVisible();
      await expect(p.getByText('Standalone (1)')).toBeVisible();
    },
  },
  {
    variant: 'nested-rack',
    filename: 'nested-rack-project.json',
    setup: async (page) => {
      await openSingleLinePipeRackSubtab(page);
      await page.getByRole('button', { name: '+ Add' }).click();
      await expect(page.getByText('Piping Lines (2)')).toBeVisible();
      await page.getByRole('button', { name: /DESIGN PIPE RACK SECTION/i }).click();
      await page.getByText('No. of Tiers:').locator('..').locator('input').fill('4');
      await page.getByRole('button', { name: 'Close Designer' }).first().click();
    },
    assertSaved: (saved) => {
      expect(saved.json.pipeRack.structuralSettings.numTiers).toBe(4);
    },
    verifyOpen: async (p) => {
      await expect(p.getByText('Piping Lines (2)')).toBeVisible();
      await expect(p.getByTestId('pipe-rack-result-status')).toHaveCount(0);
      await p.getByTestId('run-pipe-rack-calculation').click();
      await expect(p.getByTestId('pipe-rack-result-status')).toBeVisible();
      await expect(p.getByText('Outermost (1)')).toBeVisible();
    },
  },
];

for (const entry of phase3ProjectRoundTripCases) {
  test(`Phase 3: UI Save Project and clean-context Open Project round-trips ${entry.variant} variant`, async ({ page, browser }, testInfo) => {
    const state = {};
    await entry.setup(page, state);
    const savedPath = testInfo.outputPath(entry.filename);
    const saved = await downloadSavedProject(page, savedPath);
    expect(saved.json.projectVariant).toBe(entry.variant);
    if (entry.assertSaved) entry.assertSaved(saved);
    await verifyOpenedProjectInCleanContext(browser, savedPath, (p) => entry.verifyOpen(p, state));
  });
}

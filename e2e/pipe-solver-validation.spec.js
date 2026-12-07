/** Validate every Pipe Solver configuration under both methodologies from the browser. */
import { test, expect } from '@playwright/test';
import { PIPE_SOLVER_METHODS, getPipeSolverMock } from '../src/calc-extended/mocks/pipeSolverMocks.js';
import {
  attachEvidence, diagnosticMessages, downloadJson, expectAxisGrid, expectEvidence,
  expectMockReportProvenance, expectRackGrid, loadMock, openPipeSolver, openReport,
  openSubtab, selectMethodology,
} from './helpers/pipeSolverValidation.js';

const extendedIds = {
  '2d': ['2d-l', '2d-z', '2d-u', '2d-u-overstress'],
  '3d': ['3d-l', '3d-z', '3d-u', '3d-ten-leg'],
};
const rackIds = ['rack-solo', 'rack-nested', 'rack-too-wide', 'rack-nozzle-missing', 'rack-nozzle-overlimit'];
const extendedGeometryCounts = {
  '2d-l': [3, 2], '2d-z': [4, 3], '2d-u': [6, 5], '2d-u-overstress': [6, 5],
  '3d-l': [3, 2], '3d-z': [4, 3], '3d-u': [6, 5], '3d-ten-leg': [11, 10],
};
const profileFields = {
  'L-Shape': { Vx: 'Leg X (Vx):', Vy: 'Leg Y (Vy):' },
  'Z-Shape': { Vx1: 'Leg X1 (Vx1):', Vx2: 'Leg X2 (Vx2):', Vy: 'Offset Leg (Vy):' },
  'U-Loop': { L: 'Anchor Dist (L):', W: 'Loop Width (W):', H: 'Loop Height (H):' },
};

function testId(fixtureId, methodology) {
  return `PIPE-SOLVER/${fixtureId}/${methodology}`;
}

async function startCase(page, testInfo, subtab, fixture, methodology) {
  await attachEvidence(testInfo, fixture, subtab, methodology, {});
  await openPipeSolver(page);
  await openSubtab(page, subtab);
  await selectMethodology(page, methodology);
}

async function readSolverEvidence(page, testInfo, subtab, fixture, methodology) {
  const snapshot = await openReport(page);
  await attachEvidence(testInfo, fixture, subtab, methodology, {
    input: snapshot.input,
    actual: snapshot.result,
    units: snapshot.unitSystem,
    solverStatus: snapshot.result.status,
    runId: snapshot.runId,
    diagnostic: diagnosticMessages(snapshot),
  });
  expectMockReportProvenance(snapshot, fixture, methodology);
  expectEvidence(snapshot.result, fixture.expectations[methodology], 'solver result');
  expect(snapshot.status).toBe(snapshot.result.status);
  return snapshot;
}

async function verifyLiveTrace(page, snapshot, fixture, methodology) {
  await page.getByTestId('nav-tab-simpAnalysis').click();
  await openSubtab(page, 'debug');
  const trace = page.getByTestId('pipe-solver-debug-run').filter({ hasText: snapshot.runId });
  await expect(trace).toHaveAttribute('data-run-id', snapshot.runId);
  await expect(trace).toHaveAttribute('data-methodology', methodology);
  await expect(trace).toHaveAttribute('data-fixture-id', fixture.id);
  await expect(trace).toContainText(methodology);
  await expect(trace).toHaveAttribute('data-multiplier', methodology === '2D_BUNDLE' ? '1.3' : '1');
  await expect(trace).toContainText(/multiplier/i);
}

async function verifyReportDraftGate(page) {
  const save = page.getByTestId('report-save-revision');
  const status = page.getByTestId('report-issue-status');
  for (const role of ['prepared', 'checked', 'approved']) {
    await page.getByTestId(`report-${role}-by`).fill('E2E ' + role);
  }
  for (const next of ['CHECKED', 'ISSUED']) {
    await status.selectOption(next);
    await expect(save).toBeDisabled();
    await expect(page.getByTestId('report-issue-blockers')).toContainText(/benchmark|test inputs/i);
  }
  await status.selectOption('DRAFT');
  await expect(save).toBeEnabled();
  await save.click();
  await expect(page.getByTestId('report-history')).toContainText('DRAFT');
}

async function verifyMethodChange(page, subtab, fixture, methodology, snapshot) {
  const alternate = methodology === 'GUIDED_CANTILEVER' ? '2D_BUNDLE' : 'GUIDED_CANTILEVER';
  await selectMethodology(page, alternate);
  await expect(page.locator(`[data-run-id="${snapshot.runId}"][data-methodology="${alternate}"]`)).toHaveCount(0);
  await openSubtab(page, subtab);
  await expect(page.getByTestId('pipe-solver-active-mock')).toContainText(fixture.label);
  if (subtab === '2d') await expect(page.getByTestId('2d-calculation-results')).toHaveCount(0);
  if (subtab === '3d') await expect(page.getByTestId('extended-result-status')).toHaveText('[READY]');
  if (subtab === 'piperack') await expect(page.getByText('Awaiting loop calculation...')).toBeVisible();
}

function assertGeometry(snapshot, fixture) {
  const { nodes, segments, anchors } = snapshot.input;
  const [nodeCount, segmentCount] = extendedGeometryCounts[fixture.id];
  expect(nodes).toHaveLength(nodeCount);
  expect(segments).toHaveLength(segmentCount);
  expect(anchors).toEqual({ anchor1: nodes[0].id, anchor2: nodes.at(-1).id });
  const geometry = fixture.engineInput || fixture.inputs;
  expect(nodes).toEqual(geometry.nodes);
  expect(segments).toEqual(geometry.segments);
  if (fixture.id === '2d-u') expect(nodes.map(({ x }) => x)).toEqual([0, 45, 45, 55, 55, 100]);
  if (fixture.id === '3d-u') expect(nodes.map(({ z }) => z)).toEqual([0, 0, 16, 16, 0, 0]);
}

async function verify2dProfile(page, fixture) {
  await expect(page.getByTestId('2d-calculation-results')).toHaveCount(0);
  await expect(page.getByTestId('pipe-solver-profile-shape')).toHaveValue(fixture.inputs.shape);
  for (const [key, label] of Object.entries(profileFields[fixture.inputs.shape])) {
    const field = page.getByText(label, { exact: true }).locator('..').getByRole('spinbutton');
    await expect(field).toHaveValue(String(fixture.inputs.geometry[key]));
  }
}

async function run3d(page, fixture, methodology) {
  const run = page.getByTestId('run-3d-calculation');
  const status = page.getByTestId('extended-result-status');
  await expect(status).toHaveText('[READY]');
  if (fixture.id === '3d-ten-leg') {
    await page.getByRole('button', { name: 'Reset Anchors' }).click();
    await expect(run).toBeDisabled();
    await loadMock(page, fixture);
    await expect(run).toBeEnabled();
  }
  await run.click();
  await expect(status).toHaveText(`[${fixture.expectations[methodology].status}]`);
  if (fixture.id === '3d-ten-leg') {
    const shell = page.getByRole('button', { name: 'SHELL HEATMAP' });
    const stress = page.getByRole('button', { name: 'STRESS HEATMAP' });
    await shell.click();
    await expect(shell).toHaveAttribute('aria-pressed', 'true');
    await expect(stress).toHaveAttribute('aria-pressed', 'false');
    await expect(page.getByText(/Ratio:\s*0\.068/)).toBeVisible();
    await stress.click();
    await expect(stress).toHaveAttribute('aria-pressed', 'true');
  } else {
    await expect(page.getByText(/Vendor nozzle loads missing/)).toBeVisible();
  }
}

async function runExtendedCase(page, testInfo, subtab, fixture, methodology) {
  await startCase(page, testInfo, subtab, fixture, methodology);
  let projectReport;
  if (fixture.id === '2d-l') {
    await page.getByTestId('run-2d-calculation').click();
    projectReport = await openReport(page);
    await page.getByTestId('report-checked-by').fill('Project reviewer');
    await page.getByTestId('nav-tab-simpAnalysis').click();
  }
  await loadMock(page, fixture);
  if (subtab === '2d') {
    await verify2dProfile(page, fixture);
    await page.getByTestId('run-2d-calculation').click();
    await expect(page.getByTestId('2d-calculation-results')).toContainText(fixture.expectations[methodology].status);
  } else {
    await run3d(page, fixture, methodology);
  }
  await expectAxisGrid(page, fixture.expectations[methodology].axes, subtab === '3d');
  const snapshot = await readSolverEvidence(page, testInfo, subtab, fixture, methodology);
  assertGeometry(snapshot, fixture);
  if (fixture.id === '2d-l') await verifyReportDraftGate(page);
  await verifyLiveTrace(page, snapshot, fixture, methodology);
  if (['2d-l', '3d-l'].includes(fixture.id)) await verifyMethodChange(page, subtab, fixture, methodology, snapshot);
  if (projectReport) {
    await page.getByTestId('pipe-solver-return').click();
    const restored = await openReport(page);
    expect(restored.runId).toBe(projectReport.runId);
    expect(restored.input).toEqual(projectReport.input);
    await expect(page.getByTestId('report-checked-by')).toHaveValue('Project reviewer');
    await expect(page.getByTestId('report-history')).toContainText('DRAFT');
  }
}

async function readRackSectionPositions(page, lines) {
  await page.getByRole('button', { name: /Design Pipe Rack Section/i }).click();
  await expect(page.getByText(/Pipe Metadata/)).toBeVisible();
  const positions = [];
  for (const { id } of lines) {
    const label = page.locator('svg text').filter({ hasText: new RegExp(`^${id}$`) });
    await expect(label).toBeVisible();
    const tierPanel = label.locator('xpath=../../..');
    positions.push({ id, x: await label.getAttribute('x'), tier: await tierPanel.getByText(/^Tier \d+$/).innerText() });
  }
  await page.getByRole('button', { name: 'Close Designer' }).click();
  return positions;
}

async function runRackCase(page, testInfo, fixture, methodology) {
  await startCase(page, testInfo, 'piperack', fixture, methodology);
  await loadMock(page, fixture);
  await expect(page.getByTestId('pipe-rack-result-status')).toHaveCount(0);
  await page.getByTestId('run-pipe-rack-calculation').click();
  const expected = fixture.expectations[methodology];
  await expect(page.getByTestId('pipe-rack-result-status')).toHaveText(expected.status);
  if (fixture.id === 'rack-too-wide') {
    await expect(page.getByRole('alert')).toContainText('The outermost loop must be narrower than the anchor distance');
    await expect(page.getByRole('columnheader', { name: /Loop Width/i })).toHaveCount(0);
  }
  if (['rack-solo', 'rack-nested'].includes(fixture.id)) await expectRackGrid(page, expected.lines);
  if (fixture.id === 'rack-nested') {
    const sectionPositions = await readRackSectionPositions(page, expected.lines);
    if (methodology === 'GUIDED_CANTILEVER') {
      await selectMethodology(page, '2D_BUNDLE');
      expect(await readRackSectionPositions(page, expected.lines)).toEqual(sectionPositions);
      await selectMethodology(page, methodology);
      await page.getByTestId('run-pipe-rack-calculation').click();
    }
  }
  const snapshot = await readSolverEvidence(page, testInfo, 'piperack', fixture, methodology);
  if (['rack-solo', 'rack-nested'].includes(fixture.id)) await verifyLiveTrace(page, snapshot, fixture, methodology);
  if (fixture.id === 'rack-solo') await verifyMethodChange(page, 'piperack', fixture, methodology, snapshot);
}

function jsonUpload(name, data) {
  return { name, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data)) };
}

async function verifyWorkspace(page, testInfo, fixture, methodology) {
  await startCase(page, testInfo, 'workspace', fixture, methodology);
  await loadMock(page, fixture);
  await expect(page.getByText('Import Summary')).toBeVisible();
  const download = () => downloadJson(page, page.getByRole('button', { name: 'Export', exact: true }));
  const initial = await download();
  const upload = page.locator('input[type=file][accept=".json"]');
  await upload.setInputFiles(jsonUpload('workspace-roundtrip.json', initial));
  const roundtrip = await download();
  await upload.setInputFiles(jsonUpload('invalid-workspace.json', { schema: 'invalid-test' }));
  await expect(page.getByText(/Unsupported RVM workspace schema: invalid-test/)).toBeVisible();
  const retained = await download();
  const actual = {
    summary: initial.summary,
    source: initial.source,
    objectIds: initial.geometry.objects.map(({ id }) => id),
    diagnostic: initial.summary.diagnostics[0],
  };
  await attachEvidence(testInfo, fixture, 'workspace', methodology, {
    actual, diagnostic: retained.summary.diagnostics,
  });
  expectEvidence(actual, fixture.expectations[methodology], 'workspace export');
  expect(roundtrip.geometry).toEqual(initial.geometry);
  expect(roundtrip.summary).toEqual(initial.summary);
  expect(retained.geometry).toEqual(initial.geometry);
  expect(retained.summary).toEqual(initial.summary);
}

async function readNumericCells(row, indices) {
  const cells = row.getByRole('cell');
  const values = [];
  for (const index of indices) values.push(Number(await cells.nth(index).innerText()));
  return values;
}

async function verifyConfig(page, testInfo, fixture, methodology) {
  await startCase(page, testInfo, 'config', fixture, methodology);
  await loadMock(page, fixture);
  const key = (name) => page.getByRole('button', { name: name + '.json', exact: true });
  const row = (name) => page.getByRole('row', { name });
  const propertyRow = row(/^8(?:\.0)?\s+40\s/);
  const [nominalSize, odIn, wallIn] = await readNumericCells(propertyRow, [0, 2, 3]);
  const schedule = await propertyRow.getByRole('cell').nth(1).innerText();
  const material = () => page.getByText('Carbon Steel', { exact: true }).locator('..');
  await key('expansion_coefficients').click();
  const materialLabel = await page.getByText('Carbon Steel', { exact: true }).innerText();
  const [temperatureF, expansionInPer100Ft] = await readNumericCells(material().getByRole('row', { name: /^300\s/ }), [0, 1]);
  await key('modulus_elasticity').click();
  await expect(page.getByRole('columnheader', { name: 'Modulus (Mpsi)' }).first()).toBeVisible();
  const [modulusMpsi] = await readNumericCells(material().getByRole('row', { name: /^300\s/ }), [1]);
  await key('flange_ratings').click();
  const flangeLabel = page.getByText('Carbon Steel (Group 1.1)', { exact: true }).locator('..').getByText('Class 300#', { exact: true });
  const flangeClass = Number((await flangeLabel.innerText()).match(/\d+/)?.[0]);
  const [ratingPsi] = await readNumericCells(flangeLabel.locator('..').getByRole('row', { name: /^300\s/ }), [1]);
  await key('design_stress').click();
  const [allowableStressPsi] = await readNumericCells(row(/^Carbon Steel\s/), [1]);
  const unit = page.getByTestId('pipe-solver-config-unit');
  await expect(unit).toHaveValue('Imperial');
  await unit.selectOption('Metric');
  await expect(unit).toHaveValue('Metric');
  await page.getByTestId('pipe-solver-return').click();
  await expect(unit).toHaveValue('Imperial');
  await page.getByTestId('nav-tab-settings').click();
  await expect(page.getByTestId('settings-field-projectUnitSystem')).toHaveValue('imperial');
  const actual = {
    nominalSize, schedule, odIn, wallIn, temperatureF, material: materialLabel,
    expansionInPer100Ft, modulusMpsi, flangeClass, ratingPsi, allowableStressPsi,
  };
  await attachEvidence(testInfo, fixture, 'config', methodology, {
    actual,
    units: { nominalSize: 'in', odIn: 'in', wallIn: 'in', temperatureF: '°F', expansionInPer100Ft: 'in/100 ft', modulusMpsi: 'Mpsi', ratingPsi: 'psi', allowableStressPsi: 'psi' },
  });
  expectEvidence(actual, fixture.expectations[methodology], 'database values');
}

async function verifyDebug(page, testInfo, fixture, methodology) {
  await startCase(page, testInfo, 'debug', fixture, methodology);
  await loadMock(page, fixture);
  const sample = page.locator('[data-testid="pipe-solver-debug-run"][data-run-id="sample-3d-ten-leg"]');
  await expect(sample).toBeVisible();
  const actual = {
    sourceMockId: await sample.getAttribute('data-fixture-id'),
    methodology: await sample.getAttribute('data-methodology'),
    multiplier: Number(await sample.getAttribute('data-multiplier')),
  };
  await attachEvidence(testInfo, fixture, 'debug', methodology, { actual });
  expectEvidence(actual, fixture.expectations[methodology], 'debug trace');
  await expect(sample).toContainText('Sample');
  await expect(sample).toContainText(methodology);
  await expect(sample).toContainText(/formula|worksheet|multiplier/i);
}

async function verifyInvalidWidth(page, testInfo, fixture, methodology) {
  await startCase(page, testInfo, '2d', fixture, methodology);
  await loadMock(page, fixture);
  await verify2dProfile(page, fixture);
  await page.getByTestId('run-2d-calculation').click();
  const alert = page.getByRole('alert');
  await expect(alert).toHaveText('Loop width must be smaller than the anchor distance.');
  const error = await alert.innerText();
  await expect(page.getByTestId('2d-calculation-results')).toHaveCount(0);
  await page.getByTestId('nav-tab-reports').click();
  await expect(page.getByTestId('no-active-report')).toBeVisible();
  const actual = { error, freshResult: false };
  await attachEvidence(testInfo, fixture, '2d', methodology, {
    actual, diagnostic: error,
  });
  expectEvidence(actual, fixture.expectations[methodology], 'invalid width');
}

async function verifyImportedL(page, testInfo, fixture, methodology) {
  await attachEvidence(testInfo, fixture, '2d', methodology, {});
  await page.goto('/Simplified_Analysis/');
  await page.locator('textarea').first().fill([
    'UNITS-CO-ORDS INCH', 'UNITS-BORE INCH',
    'PIPE', '    END-POINT    0 0 0 4', '    END-POINT    120 0 0 4', '    ITEM-CODE    TEST-A',
    'PIPE', '    END-POINT    120 0 0 4', '    END-POINT    120 240 0 4', '    ITEM-CODE    TEST-B',
  ].join('\n'));
  await page.getByRole('button', { name: /Generate 3D/i }).click();
  await page.getByRole('button', { name: /Edit in 2D Sketcher/i }).click();
  await page.getByTitle('Send Sketcher graph to Simplified 2D').click();
  await selectMethodology(page, methodology);
  await expect(page.getByTestId('imported-2d-model')).toContainText('3 nodes · 2 segments');
  const run = page.getByTestId('run-2d-calculation');
  await expect(run).toBeDisabled();
  await page.getByTestId('imported-2d-anchor-1').selectOption({ index: 1 });
  await expect(run).toBeDisabled();
  const anchorsRequired = await run.isDisabled();
  await page.getByTestId('imported-2d-anchor-2').selectOption({ index: 2 });
  await expect(run).toBeDisabled();
  const confirmationRequired = await run.isDisabled();
  await page.getByTestId('imported-2d-confirm-spec').check();
  await expect(run).toBeEnabled();
  await run.click();
  await expect(page.getByTestId('2d-calculation-results')).toBeVisible();
  const snapshot = await openReport(page);
  const actual = {
    nodeCount: snapshot.input.nodes.length, segmentCount: snapshot.input.segments.length,
    netSeparations: { x: snapshot.result.axes.X.netDiff, y: snapshot.result.axes.Y.netDiff },
    anchorsRequired, confirmationRequired,
  };
  await attachEvidence(testInfo, fixture, '2d', methodology, {
    input: snapshot.input, actual, units: snapshot.unitSystem,
    solverStatus: snapshot.result.status, runId: snapshot.runId, diagnostic: diagnosticMessages(snapshot),
  });
  expectEvidence(actual, fixture.expectations[methodology], 'imported L-route');
  expect(snapshot.input.methodology).toBe(methodology);
}

for (const methodology of PIPE_SOLVER_METHODS) {
  for (const [subtab, fixtureIds] of Object.entries(extendedIds)) {
    for (const id of fixtureIds) {
      test(testId(id, methodology), async ({ page }, testInfo) => runExtendedCase(page, testInfo, subtab, getPipeSolverMock(id), methodology));
    }
  }
  for (const id of rackIds) {
    test(testId(id, methodology), async ({ page }, testInfo) => runRackCase(page, testInfo, getPipeSolverMock(id), methodology));
  }
  const workflows = {
    'workspace-rvm': verifyWorkspace,
    'config-pipe': verifyConfig,
    'debug-trace': verifyDebug,
    '2d-u-invalid-width': verifyInvalidWidth,
    '2d-sketcher-l': verifyImportedL,
  };
  for (const [id, verify] of Object.entries(workflows)) {
    test(testId(id, methodology), async ({ page }, testInfo) => verify(page, testInfo, getPipeSolverMock(id), methodology));
  }
}

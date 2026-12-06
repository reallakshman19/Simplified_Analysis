/** Drive Pipe Solver through visible controls and capture its downloadable evidence. */
import { expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

export const NUMERICAL_TOLERANCE = Object.freeze({ absolute: 1e-8, relative: 1e-9 });

export async function openPipeSolver(page) {
  await page.goto('/Simplified_Analysis/');
  await page.getByTestId('nav-tab-simpAnalysis').click();
}

export async function openSubtab(page, subtab) {
  await page.getByTestId('pipe-solver-subtab-' + subtab).click();
}

export async function selectMethodology(page, methodology) {
  const method = page.getByTestId('pipe-solver-methodology');
  await method.selectOption(methodology);
  await expect(method).toHaveValue(methodology);
}

export async function loadMock(page, fixture) {
  await page.getByTestId('pipe-solver-load-mock').click();
  await page.getByTestId('pipe-solver-mock-' + fixture.id).click();
  await expect(page.getByTestId('pipe-solver-active-mock')).toContainText(fixture.label);
}

export async function downloadJson(page, button) {
  const pending = page.waitForEvent('download');
  await button.click();
  const download = await pending;
  return JSON.parse(await readFile(await download.path(), 'utf8'));
}

export async function openReport(page) {
  await page.getByTestId('nav-tab-reports').click();
  const { jsonSnapshot } = await downloadJson(page, page.getByTestId('report-export-json'));
  return jsonSnapshot;
}

export function expectMockReportProvenance(snapshot, fixture, methodology) {
  expect(snapshot).toMatchObject({
    input: { fixtureId: fixture.id, isBenchmarkMock: true, methodology },
    benchmarkStatus: 'MOCK_LOADED',
    freshness: 'CURRENT',
    runId: expect.any(String),
  });
  expect(snapshot.input.configuration).toBeTruthy();
}

export function expectEvidence(actual, expected, path) {
  if (typeof expected === 'number') {
    const { absolute, relative } = NUMERICAL_TOLERANCE;
    expect(typeof actual, path).toBe('number');
    expect(Math.abs(actual - expected), path).toBeLessThanOrEqual(Math.max(absolute, relative * Math.abs(expected)));
    return;
  }
  if (Array.isArray(expected)) {
    expect(actual, path).toHaveLength(expected.length);
    for (const [index, value] of expected.entries()) expectEvidence(actual[index], value, `${path}[${index}]`);
    return;
  }
  if (expected !== null && typeof expected === 'object') {
    expect(actual, path).toBeTruthy();
    for (const [key, value] of Object.entries(expected)) expectEvidence(actual[key], value, `${path}.${key}`);
    return;
  }
  expect(actual, path).toBe(expected);
}

export async function attachEvidence(testInfo, fixture, subtab, methodology, evidence) {
  const observation = {
    caseId: fixture.id,
    fixtureId: fixture.id,
    subtab,
    methodology,
    input: fixture.inputs,
    expected: fixture.expectations[methodology],
    actual: null,
    units: {},
    solverStatus: null,
    runId: null,
    diagnostic: null,
    ...evidence,
  };
  await testInfo.attach('pipe-solver-evidence', {
    body: JSON.stringify(observation),
    contentType: 'application/json',
  });
}

export async function expectAxisGrid(page, axes, showZeroAxes) {
  for (const [axis, values] of Object.entries(axes)) {
    const row = page.getByRole('row').filter({ has: page.getByRole('cell', { name: `${axis}-Ax`, exact: true }) });
    if (!showZeroAxes && values.netDiff === 0 && values.delta === 0 && values.status === 'PASS') {
      await expect(row).toHaveCount(0);
      continue;
    }
    const cells = row.getByRole('cell');
    // Columns by header text: the 2D Solver also shows a guide force range
    // (3EI–12EI, SCREENING) after Force; the 3D Solver table does not.
    const headers = await row.locator('xpath=ancestor::table[1]').getByRole('columnheader').allInnerTexts();
    const col = (...names) => headers.findIndex((text) => names.some((name) => text.trim().toUpperCase().startsWith(name)));
    await expect(cells.nth(col('EXPANSION', 'Δ'))).toHaveText(values.delta.toFixed(3));
    await expect(cells.nth(col('BENDING LEG', 'B ('))).toHaveText(values.bendingLeg.toFixed(1));
    await expect(cells.nth(col('FORCE'))).toHaveText(values.force.toFixed(0));
    if (col('RANGE') >= 0) {
      // A 3EI row shows force – 4×force; a loop-method row shows a dash.
      const range = (await cells.nth(col('RANGE')).innerText()).trim();
      const expected = `${values.force.toFixed(0)} – ${(4 * values.force).toFixed(0)}`;
      expect(range === '—' || range === expected, `${axis} range "${range}" (expected "${expected}" or a dash)`).toBe(true);
    }
    await expect(cells.nth(col('STRESS'))).toHaveText(values.stress.toFixed(0));
    await expect(cells.nth(col('STATUS'))).toContainText(values.status);
  }
}

export async function expectRackGrid(page, lines) {
  await expect(page.getByRole('row')).toHaveCount(lines.length + 1);
  for (const [index, line] of lines.entries()) {
    const cells = page.getByRole('row').nth(index + 1).getByRole('cell');
    await expect(cells.nth(0)).toHaveText(line.id);
    await expect(cells.nth(3)).toHaveText(line.delta.toFixed(2));
    const displayedOrder = await cells.nth(4).innerText();
    expect(displayedOrder).toMatch(/^\d+\.\d$/);
    expect(Math.abs(Number(displayedOrder) - line.loopOrder)).toBeLessThanOrEqual(0.05 + NUMERICAL_TOLERANCE.absolute);
    await expect(cells.nth(6)).toHaveText(line.dimensions.W_ft.toFixed(1));
    await expect(cells.nth(7)).toHaveText(line.dimensions.H_ft.toFixed(1));
    await expect(cells.nth(8)).toHaveText(line.dimensions.L_req_ft.toFixed(1));
    await expect(cells.nth(9)).toHaveText(line.dimensions.G1_ft.toFixed(2));
    await expect(cells.nth(10)).toHaveText(line.dimensions.G2_ft.toFixed(2));
  }
}

export function diagnosticMessages(snapshot) {
  return [...new Set([...snapshot.diagnostics, ...snapshot.warnings].map(
    (item) => typeof item === 'string' ? item : item.code || item.message,
  ))];
}

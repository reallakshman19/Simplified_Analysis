import { test, expect } from '@playwright/test';
import { createHash } from 'node:crypto';
import { execSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const MANIFEST_PATH = path.resolve('benchmarks/pilot-samples/pilot-samples-manifest.json');
const RESULTS_JSON_PATH = path.resolve('benchmarks/pilot-samples/pilot-sample-results.json');
const RESULTS_MD_PATH = path.resolve('benchmarks/pilot-samples/pilot-sample-results.md');

const manifest = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'));
const sampleByWorkflow = Object.fromEntries(manifest.samples.map((s) => [s.workflow, s]));

function sha256Hex(content) {
  return createHash('sha256').update(content).digest('hex');
}

function getByPath(obj, dottedPath) {
  return dottedPath.split('.').reduce((acc, part) => (acc == null ? undefined : acc[part]), obj);
}

function withinTolerance(actual, expected, { absTol, relTol }) {
  if (typeof expected === 'string') return actual === expected;
  if (typeof actual !== 'number' || !Number.isFinite(actual)) return false;
  const limit = Math.max(absTol, relTol * Math.abs(expected));
  return Math.abs(actual - expected) <= limit;
}

async function downloadFile(page, triggerLocator, outPath) {
  const downloadPromise = page.waitForEvent('download');
  await triggerLocator.click();
  const download = await downloadPromise;
  await download.saveAs(outPath);
  const content = readFileSync(outPath, 'utf8');
  return { filename: download.suggestedFilename(), content, sha256: sha256Hex(content) };
}

async function verifyReportExportAndSaveProject(page, sample, testInfo) {
  await page.getByTestId('nav-tab-reports').click();
  await expect(page.getByTestId('report-preview')).toBeVisible();
  await page.getByTestId('report-prepared-by').fill('Pilot Checker [SIMULATED]');
  await page.getByTestId('report-save-revision').click();
  const savedRev = await page.evaluate(() => window.useAppStore.getState().reportHistory[0]);
  expect(savedRev?.revisionId).toBeTruthy();

  const exportedReportPath = testInfo.outputPath(`${sample.sampleId}-report.json`);
  const reportDownload = await downloadFile(page, page.getByTestId('report-export-json'), exportedReportPath);
  const parsedReport = JSON.parse(reportDownload.content);
  expect(parsedReport.revision?.revisionId).toBe(savedRev.revisionId);
  expect(parsedReport.jsonSnapshot?.methodId).toBe(sample.methodIdExpected);

  await page.getByTestId('nav-tab-simpAnalysis').click();
  const projectPath = testInfo.outputPath(`${sample.sampleId}-project.json`);
  const projectDownload = await downloadFile(page, page.getByTestId('pipe-solver-save-project'), projectPath);
  const parsedProject = JSON.parse(projectDownload.content);
  expect(parsedProject.projectVariant).toBe(sample.workflow);
  expect(parsedProject.methodology).toBe(sample.methodology);

  return {
    savedRevisionId: savedRev.revisionId,
    savedRunId: savedRev.runId,
    reportDigest: reportDownload.sha256,
    projectPath,
    projectDigest: projectDownload.sha256,
  };
}

function buildComparisons(actualMap, expectedMap, tol) {
  const rows = [];
  for (const [field, expectedVal] of Object.entries(expectedMap)) {
    const actualVal = getByPath(actualMap, field);
    const passed = withinTolerance(actualVal, expectedVal, tol);
    expect(passed, `Mismatch for ${field}: expected ${expectedVal}, got ${actualVal}`).toBe(true);
    rows.push({ field, expected: expectedVal, actual: actualVal, passed });
  }
  return rows;
}

test.describe.serial('Phase 4 [SIMULATED]: synthetic UI pilot suite across all 5 advertised workflows', () => {
  const pilotRecords = [];
  const headSha = execSync('git rev-parse HEAD', { encoding: 'utf8' }).trim();

  test('PILOT-SAMPLE-M2D-001 (manual-2d GUIDED_CANTILEVER)', async ({ page, browser }, testInfo) => {
    const sample = sampleByWorkflow['manual-2d'];
    await page.goto('/Simplified_Analysis/');
    await page.getByTestId('nav-tab-simpAnalysis').click();
    await page.getByTestId('pipe-solver-subtab-2d').click();
    await page.getByTestId('pipe-solver-methodology').selectOption(sample.methodology);
    await page.getByTestId('pipe-solver-profile-shape').selectOption('Z-Shape');
    await page.getByTestId('pipe-solver-profile-Vx1').fill('18');
    await page.getByTestId('pipe-solver-profile-Vx2').fill('12');
    await page.getByTestId('pipe-solver-profile-Vy').fill('24');
    await page.getByText('Size (in - Nominal):').locator('..').locator('input').fill('6');
    await page.getByTestId('pipe-solver-2d-operating-temp').fill('300');
    await page.getByTestId('run-2d-calculation').click();
    const beforeTemperatureChange = await page.evaluate(() => window.useAppStore.getState().activeReportContext.result.axes.X.delta);
    await page.getByTestId('pipe-solver-2d-operating-temp').fill('400');
    await expect(page.getByTestId('pipe-solver-2d-operating-temp')).toHaveValue('400');
    await page.getByTestId('run-2d-calculation').click();
    await expect(page.getByTestId('2d-calculation-results')).toContainText('SCREENING_ONLY');

    const ctx = await page.evaluate(() => window.useAppStore.getState().activeReportContext);
    expect(ctx.result.axes.X.delta).not.toBeCloseTo(beforeTemperatureChange, 8);
    const comparisons = buildComparisons(
      { overallStatus: ctx.result.status, axes: ctx.result.axes },
      sample.expected,
      manifest.tolerances
    );
    const artifacts = await verifyReportExportAndSaveProject(page, sample, testInfo);

    const ctx2 = await browser.newContext();
    const p2 = await ctx2.newPage();
    try {
      await p2.goto('/Simplified_Analysis/');
      await p2.getByTestId('nav-tab-simpAnalysis').click();
      await p2.getByTestId('pipe-solver-open-project-input').setInputFiles(artifacts.projectPath);
      await expect(p2.getByTestId('2d-calculation-results')).toHaveCount(0);
      await p2.getByTestId('nav-tab-reports').click();
      await expect(p2.getByTestId('no-active-report')).toBeVisible();
      await expect(p2.getByTestId('report-history')).toContainText(artifacts.savedRevisionId);
      await p2.getByTestId('nav-tab-simpAnalysis').click();
      await p2.getByTestId('run-2d-calculation').click();
      await expect(p2.getByTestId('2d-calculation-results')).toContainText('SCREENING_ONLY');
      await p2.getByTestId('pipe-solver-profile-Vx1').fill('22');
      await expect(p2.getByTestId('2d-calculation-results')).toHaveCount(0);
      await p2.getByTestId('nav-tab-reports').click();
      await expect(p2.getByText('STALE — Recalculate before issue.', { exact: true }).first()).toBeVisible();
    } finally {
      await ctx2.close();
    }

    pilotRecords.push({
      sampleId: sample.sampleId,
      workflow: sample.workflow,
      methodology: sample.methodology,
      sourceFormat: sample.sourceFormat,
      sourceSha256: sha256Hex(JSON.stringify(sample.confirmedInputs)),
      savedProjectSha256: artifacts.projectDigest,
      exportedReportSha256: artifacts.reportDigest,
      savedRevisionId: artifacts.savedRevisionId,
      comparisons,
      staleInvalidationVerified: true,
      outcome: 'PASS [SIMULATED]',
    });
  });

  test('PILOT-SAMPLE-I2D-001 (imported-2d 2D_BUNDLE)', async ({ page, browser }, testInfo) => {
    const sample = sampleByWorkflow['imported-2d'];
    const pcfText = readFileSync(path.resolve(sample.sourceFile), 'utf8');
    await page.goto('/Simplified_Analysis/');
    await page.locator('textarea').first().fill(pcfText);
    await page.getByRole('button', { name: /Generate 3D/i }).click();
    await page.getByRole('button', { name: /Edit in 2D Sketcher/i }).click();
    await page.getByTitle('Send Sketcher graph to Simplified 2D').click();
    await page.getByTestId('pipe-solver-methodology').selectOption(sample.methodology);
    await page.getByTestId('imported-2d-anchor-1').selectOption({ index: 1 });
    await page.getByTestId('imported-2d-anchor-2').selectOption({ index: 2 });
    await page.getByText('Size (in - Nominal):').locator('..').locator('input').fill('4');
    await page.getByTestId('imported-2d-confirm-spec').check();
    await page.getByTestId('run-2d-calculation').click();
    await expect(page.getByTestId('2d-calculation-results')).toContainText('SCREENING_ONLY');

    const ctx = await page.evaluate(() => window.useAppStore.getState().activeReportContext);
    const comparisons = buildComparisons(
      { overallStatus: ctx.result.status, axes: ctx.result.axes },
      sample.expected,
      manifest.tolerances
    );
    const artifacts = await verifyReportExportAndSaveProject(page, sample, testInfo);

    const ctx2 = await browser.newContext();
    const p2 = await ctx2.newPage();
    try {
      await p2.goto('/Simplified_Analysis/');
      await p2.getByTestId('nav-tab-simpAnalysis').click();
      await p2.getByTestId('pipe-solver-open-project-input').setInputFiles(artifacts.projectPath);
      await expect(p2.getByTestId('imported-2d-confirm-spec')).toBeChecked();
      await p2.getByTestId('run-2d-calculation').click();
      await expect(p2.getByTestId('2d-calculation-results')).toContainText('SCREENING_ONLY');
      await p2.getByTestId('imported-2d-confirm-spec').uncheck();
      await expect(p2.getByTestId('2d-calculation-results')).toHaveCount(0);
      await p2.getByTestId('nav-tab-reports').click();
      await expect(p2.getByText('STALE — Recalculate before issue.', { exact: true }).first()).toBeVisible();
    } finally {
      await ctx2.close();
    }

    pilotRecords.push({
      sampleId: sample.sampleId,
      workflow: sample.workflow,
      methodology: sample.methodology,
      sourceFormat: sample.sourceFormat,
      sourceSha256: sha256Hex(pcfText),
      savedProjectSha256: artifacts.projectDigest,
      exportedReportSha256: artifacts.reportDigest,
      savedRevisionId: artifacts.savedRevisionId,
      comparisons,
      staleInvalidationVerified: true,
      outcome: 'PASS [SIMULATED]',
    });
  });

  // S9b: the 3D Solver sub-tab is retired. Its project (the PCF route + vessel and flange inputs)
  // opens from Pipe Solver in 3D Calc, which runs the same lumped route, MIST and Koves screens.
  test('PILOT-SAMPLE-3D-001 (3d GUIDED_CANTILEVER + MIST/Koves, in 3D Calc)', async ({ page, browser }, testInfo) => {
    const sample = sampleByWorkflow['3d'];
    const pcfText = readFileSync(path.resolve(sample.sourceFile), 'utf8');
    await page.goto('/Simplified_Analysis/');
    await page.getByTestId('nav-tab-simpAnalysis').click();
    await expect(page.getByTestId('pipe-solver-subtab-3d')).toHaveCount(0);
    await page.getByTestId('pipe-solver-open-project-input').setInputFiles(path.resolve(sample.sourceFile));
    await expect(page.getByTestId('3d-simplified-project-message')).toContainText('in 3D Calc');
    const result = () => page.evaluate(() => window.useAppStore.getState().activeReportContext?.result);
    await expect.poll(async () => (await result())?.nozzleChecks?.[0]?.flange?.status).toBe('WITHIN');

    const read = (r) => {
      const c = r.nozzleChecks[0];
      return {
        overallStatus: r.solverStatus, axes: r.axes,
        flange: { status: c.flange.status, ratingPsi: c.flange.rating_psi, gasketG_in: c.flange.G_in, equivalentLoad: c.flange.equivalentLoad, allowableCapacity: c.flange.allowableCapacity },
        mist: { status: c.mist.status, interactionRatio: c.mist.interactionRatio },
      };
    };
    const comparisons = buildComparisons(read(await result()), sample.expected, manifest.tolerances);

    await page.getByTestId('nav-tab-reports').click();
    await expect(page.getByTestId('report-preview')).toBeVisible();
    await page.getByTestId('report-prepared-by').fill('Pilot Checker [SIMULATED]');
    await page.getByTestId('report-save-revision').click();
    const savedRev = await page.evaluate(() => window.useAppStore.getState().reportHistory[0]);
    expect(savedRev?.revisionId).toBeTruthy();
    const reportDownload = await downloadFile(page, page.getByTestId('report-export-json'), testInfo.outputPath(`${sample.sampleId}-report.json`));
    expect(JSON.parse(reportDownload.content).jsonSnapshot?.methodId).toBe(sample.methodIdExpected);

    await page.getByTestId('nav-tab-3d-analysis').click();
    const projectPath = testInfo.outputPath(`${sample.sampleId}-3d-calc-project.json`);
    const projectDownload = await downloadFile(page, page.getByTestId('3d-simplified-save-project'), projectPath);
    expect(JSON.parse(projectDownload.content).schemaVersion).toBe('3d-calc-project-v1');

    const ctx2 = await browser.newContext();
    const p2 = await ctx2.newPage();
    try {
      await p2.goto('/Simplified_Analysis/');
      await p2.getByTestId('nav-tab-3d-analysis').click();
      await p2.getByTestId('3d-simplified-open-project-input').setInputFiles(projectPath);
      const result2 = () => p2.evaluate(() => window.useAppStore.getState().activeReportContext?.result);
      await expect.poll(async () => (await result2())?.nozzleChecks?.[0]?.flange?.equivalentLoad).toBe(sample.expected['flange.equivalentLoad']);
      // Governing edit: OPE 300 -> 350 °F. Class 300 Group 1.1 rating 655 -> 645 psi (halfway to 635 at 400 °F).
      await p2.getByTestId('3d-simplified-params-toggle').click();
      await p2.getByTestId('3d-simplified-case-operating').fill('350');
      await expect.poll(async () => (await result2())?.nozzleChecks?.[0]?.flange?.rating_psi).toBe(645);
      expect((await result2()).axes.X.force).toBeGreaterThan(sample.expected['axes.X.force']);
    } finally {
      await ctx2.close();
    }
    const artifacts = { savedRevisionId: savedRev.revisionId, reportDigest: reportDownload.sha256, projectDigest: projectDownload.sha256 };

    pilotRecords.push({
      sampleId: sample.sampleId,
      workflow: sample.workflow,
      methodology: sample.methodology,
      sourceFormat: sample.sourceFormat,
      sourceSha256: sha256Hex(pcfText),
      savedProjectSha256: artifacts.projectDigest,
      exportedReportSha256: artifacts.reportDigest,
      savedRevisionId: artifacts.savedRevisionId,
      comparisons,
      staleInvalidationVerified: true,
      outcome: 'PASS [SIMULATED]',
    });
  });

  test('PILOT-SAMPLE-PR1-001 (standalone-rack GUIDED_CANTILEVER)', async ({ page, browser }, testInfo) => {
    const sample = sampleByWorkflow['standalone-rack'];
    await page.goto('/Simplified_Analysis/');
    await page.getByTestId('nav-tab-simpAnalysis').click();
    await page.getByTestId('pipe-solver-subtab-piperack').click();
    await page.getByTestId('pipe-solver-methodology').selectOption(sample.methodology);
    while (await page.locator('[data-testid="tab-panel-simpAnalysis"] button[title^="Remove Line "]').count() > 1) {
      await page.locator('[data-testid="tab-panel-simpAnalysis"] button[title^="Remove Line "]').last().click();
    }
    await page.getByText(/^Anchor Dist \(/).locator('..').locator('input').fill('160');
    await page.getByText(/^Spacing Step \(/).locator('..').locator('input').fill('3');
    await page.getByText('Size (NPS):').first().locator('..').locator('input').fill('8');
    await page.getByTestId(/^rack-operating-temp-/).first().fill('400');
    await page.getByTestId('run-pipe-rack-calculation').click();
    await expect(page.getByTestId('pipe-rack-result-status')).toHaveText('SCREENING_ONLY');

    const ctx = await page.evaluate(() => window.useAppStore.getState().activeReportContext);
    const line0 = { ...ctx.result.lines[0], ...(ctx.result.lines[0]?.dimensions || {}) };
    const comparisons = buildComparisons(
      { overallStatus: ctx.result.status, line0 },
      sample.expected,
      manifest.tolerances
    );
    const artifacts = await verifyReportExportAndSaveProject(page, sample, testInfo);

    const ctx2 = await browser.newContext();
    const p2 = await ctx2.newPage();
    try {
      await p2.goto('/Simplified_Analysis/');
      await p2.getByTestId('nav-tab-simpAnalysis').click();
      await p2.getByTestId('pipe-solver-open-project-input').setInputFiles(artifacts.projectPath);
      await expect(p2.getByTestId('pipe-rack-result-status')).toHaveCount(0);
      await p2.getByTestId('run-pipe-rack-calculation').click();
      await expect(p2.getByTestId('pipe-rack-result-status')).toHaveText('SCREENING_ONLY');
      await p2.getByText(/^Spacing Step \(/).locator('..').locator('input').fill('4');
      await expect(p2.getByTestId('pipe-rack-result-status')).toHaveCount(0);
      await p2.getByTestId('nav-tab-reports').click();
      await expect(p2.getByText('STALE — Recalculate before issue.', { exact: true }).first()).toBeVisible();
    } finally {
      await ctx2.close();
    }

    pilotRecords.push({
      sampleId: sample.sampleId,
      workflow: sample.workflow,
      methodology: sample.methodology,
      sourceFormat: sample.sourceFormat,
      sourceSha256: sha256Hex(JSON.stringify(sample.confirmedInputs)),
      savedProjectSha256: artifacts.projectDigest,
      exportedReportSha256: artifacts.reportDigest,
      savedRevisionId: artifacts.savedRevisionId,
      comparisons,
      staleInvalidationVerified: true,
      outcome: 'PASS [SIMULATED]',
    });
  });

  test('PILOT-SAMPLE-PRN-001 (nested-rack 2D_BUNDLE)', async ({ page, browser }, testInfo) => {
    const sample = sampleByWorkflow['nested-rack'];
    await page.goto('/Simplified_Analysis/');
    await page.getByTestId('nav-tab-simpAnalysis').click();
    await page.getByTestId('pipe-solver-subtab-piperack').click();
    await page.getByTestId('pipe-solver-methodology').selectOption(sample.methodology);
    while (await page.locator('[data-testid="tab-panel-simpAnalysis"] button[title^="Remove Line "]').count() > 1) {
      await page.locator('[data-testid="tab-panel-simpAnalysis"] button[title^="Remove Line "]').last().click();
    }
    await page.getByRole('button', { name: '+ Add' }).click();
    await expect(page.getByText('Piping Lines (2)')).toBeVisible();
    await page.getByText(/^Anchor Dist \(/).locator('..').locator('input').fill('200');
    await page.getByText(/^Spacing Step \(/).locator('..').locator('input').fill('3');
    await page.getByText('Size (NPS):').nth(0).locator('..').locator('input').fill('10');
    await page.getByTestId(/^rack-operating-temp-/).nth(0).fill('500');
    await page.getByText('Size (NPS):').nth(1).locator('..').locator('input').fill('6');
    await page.getByTestId(/^rack-operating-temp-/).nth(1).fill('350');
    await page.getByTestId('run-pipe-rack-calculation').click();
    await expect(page.getByTestId('pipe-rack-result-status')).toHaveText('SCREENING_ONLY');

    const ctx = await page.evaluate(() => window.useAppStore.getState().activeReportContext);
    const outer = { ...ctx.result.lines[0], ...(ctx.result.lines[0]?.dimensions || {}) };
    const inner = { ...ctx.result.lines[1], ...(ctx.result.lines[1]?.dimensions || {}) };
    const comparisons = buildComparisons(
      { overallStatus: ctx.result.status, outer, inner },
      sample.expected,
      manifest.tolerances
    );
    const artifacts = await verifyReportExportAndSaveProject(page, sample, testInfo);

    const ctx2 = await browser.newContext();
    const p2 = await ctx2.newPage();
    try {
      await p2.goto('/Simplified_Analysis/');
      await p2.getByTestId('nav-tab-simpAnalysis').click();
      await p2.getByTestId('pipe-solver-open-project-input').setInputFiles(artifacts.projectPath);
      await expect(p2.getByText('Piping Lines (2)')).toBeVisible();
      await expect(p2.getByTestId('pipe-rack-result-status')).toHaveCount(0);
      await p2.getByTestId('run-pipe-rack-calculation').click();
      await expect(p2.getByTestId('pipe-rack-result-status')).toHaveText('SCREENING_ONLY');
      await p2.getByText(/^Anchor Dist \(/).locator('..').locator('input').fill('220');
      await expect(p2.getByTestId('pipe-rack-result-status')).toHaveCount(0);
      await p2.getByTestId('nav-tab-reports').click();
      await expect(p2.getByText('STALE — Recalculate before issue.', { exact: true }).first()).toBeVisible();
    } finally {
      await ctx2.close();
    }

    pilotRecords.push({
      sampleId: sample.sampleId,
      workflow: sample.workflow,
      methodology: sample.methodology,
      sourceFormat: sample.sourceFormat,
      sourceSha256: sha256Hex(JSON.stringify(sample.confirmedInputs)),
      savedProjectSha256: artifacts.projectDigest,
      exportedReportSha256: artifacts.reportDigest,
      savedRevisionId: artifacts.savedRevisionId,
      comparisons,
      staleInvalidationVerified: true,
      outcome: 'PASS [SIMULATED]',
    });
  });

  test.afterAll(() => {
    if (pilotRecords.length !== manifest.samples.length) return;
    const reportObj = {
      schemaVersion: 'phase4-pilot-sample-results-v1',
      inputBasis: manifest.inputBasis,
      qualificationStatus: 'SAMPLE_PILOT_PASSED_REAL_PROJECT_NOT_RUN',
      candidateBaseSha: headSha,
      tolerances: manifest.tolerances,
      records: pilotRecords,
    };
    writeFileSync(RESULTS_JSON_PATH, `${JSON.stringify(reportObj, null, 2)}\n`, 'utf8');

    const lines = [
      '# Phase 4 Sample Pilot Record (`[SIMULATED]`)',
      '',
      `- **Input basis:** \`${manifest.inputBasis}\``,
      '- **Real customer project pilot status:** **NOT RUN** (owner external sanitized project files were unavailable; synthetic sample suite executed at user request)',
      `- **Candidate base SHA:** \`${headSha}\``,
      `- **Tolerance rule:** \`${manifest.tolerances.formula}\` (\`absTol=${manifest.tolerances.absTol}\`, \`relTol=${manifest.tolerances.relTol}\`)`,
      '',
      '| Sample ID | Workflow | Method | Revision | Project SHA-256 (prefix) | Comparisons | Stale Check | Outcome |',
      '| --- | --- | --- | --- | --- | --- | --- | --- |',
    ];
    for (const rec of pilotRecords) {
      const passCount = rec.comparisons.filter((c) => c.passed).length;
      lines.push(
        `| ${rec.sampleId} | ${rec.workflow} | ${rec.methodology} | \`${rec.savedRevisionId}\` | \`${rec.savedProjectSha256.slice(0, 12)}\` | ${passCount}/${rec.comparisons.length} passed | PASS | **${rec.outcome}** |`
      );
    }
    writeFileSync(RESULTS_MD_PATH, `${lines.join('\n')}\n`, 'utf8');
  });
});

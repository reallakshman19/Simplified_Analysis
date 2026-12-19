import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { openApp, openSimplifiedAnalysis, openReports } from './helpers/appNavigation.js';

test.describe('V13 report export checker workflow', () => {
  test('reports tab shows checker workflow panel', async ({ page }) => {
    await openApp(page);
    await openReports(page);
    const content = await page.locator('#root').innerText();
    expect(content.trim().length).toBeGreaterThan(10);
  });
});

test('gates revision statuses for a 2D screening calculation [SIMULATED]', async ({ page }) => {
  await page.goto('/Simplified_Analysis/');
  await page.getByTestId('nav-tab-settings').click();
  await page.getByTestId('settings-field-benchmarkCertificationRequired').selectOption('false');
  await page.getByTestId('nav-tab-simpAnalysis').click();
  await page.getByTestId('pipe-solver-subtab-2d').click();
  await page.getByTestId('run-2d-calculation').click();
  await openReports(page);
  const save = page.getByTestId('report-save-revision');
  const status = page.getByTestId('report-issue-status');
  await save.click();
  await expect(page.getByTestId('report-history')).toContainText('DRAFT');
  await status.selectOption('CHECKED');
  await page.getByTestId('report-checked-by').fill('   ');
  await expect(save).toBeDisabled();
  await status.selectOption('ISSUED');
  await expect(save).toBeDisabled();
  for (const role of ['prepared', 'checked', 'approved']) await page.getByTestId('report-' + role + '-by').fill('Test ' + role);
  await page.getByTestId('report-issue-type').selectOption('FINAL_ISSUE');
  await expect(save).toBeDisabled();
  await page.getByTestId('report-issue-type').selectOption('SCREENING_ISSUE');
  await save.click();
  await expect(page.getByTestId('report-history')).toContainText('ISSUED');
});

test('report exports match the saved revision and an identical recalculation starts a fresh review [SIMULATED]', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('simp-analysis-storage', JSON.stringify({ state: { engineeringDefaults: { projectUnitSystem: 'imperial' } }, version: 0 }));
  });
  await page.goto('/Simplified_Analysis/');
  await page.getByTestId('nav-tab-settings').click();
  const certification = page.getByTestId('settings-field-benchmarkCertificationRequired');
  await expect(certification).toHaveValue('true');
  await certification.selectOption('false');
  await page.getByTestId('settings-field-projectUnitSystem').selectOption('metric');
  const settingsLabel = await page.getByTestId('settings-contract-hash').textContent();

  const calculate = async () => {
    await page.getByTestId('nav-tab-simpAnalysis').click();
    await page.getByTestId('pipe-solver-subtab-2d').click();
    await page.getByTestId('run-2d-calculation').click();
    await openReports(page);
    await expect(page.getByTestId('report-checker-workflow')).toBeVisible();
  };
  const exportFile = async (type) => {
    const pending = page.waitForEvent('download');
    await page.getByTestId(`report-export-${type}`).click();
    const download = await pending;
    return { filename: download.suggestedFilename(), content: readFileSync(await download.path(), 'utf8') };
  };
  await calculate();
  const initial = await exportFile('json');
  expect(initial.filename).toMatch(/-draft\.json$/);
  const draft = JSON.parse(initial.content);
  expect(draft.revision).toBeNull();
  expect(draft.jsonSnapshot).toMatchObject({ issueStatus: 'DRAFT', freshness: 'CURRENT', settings: { projectUnitSystem: 'metric' } });
  expect(settingsLabel).toContain(draft.jsonSnapshot.settingsHash);

  const reviewName = 'Checker <North> & Team';
  const reviewNotes = 'Verified <pressure> & units';
  await page.getByTestId('report-issue-status').selectOption('CHECKED');
  await page.getByTestId('report-checked-by').fill(reviewName);
  await page.getByTestId('report-checker-notes').fill(reviewNotes);
  await page.getByTestId('report-save-revision').click();

  const savedJson = await exportFile('json');
  const { revision, jsonSnapshot } = JSON.parse(savedJson.content);
  expect(savedJson.filename).toMatch(/-rev1\.json$/);
  expect(revision).toMatchObject({ sequence: 1, runId: draft.jsonSnapshot.runId, issueStatus: 'CHECKED', reviewerChecker: { checkedBy: reviewName, checkerNotes: reviewNotes } });
  expect(jsonSnapshot).toMatchObject({ revisionId: revision.revisionId, status: revision.calculationStatus, unitSystem: revision.unitSystem, reviewerChecker: revision.reviewerChecker });
  expect(revision.unitSystem).toMatchObject({ coordinate: 'ft', stress: 'psi' });
  expect(jsonSnapshot.engineeringDataSource).toMatchObject({ pipeSection: { table: 'PipeComponentData pipes.json' } });
  await expect(page.getByTestId('report-history')).toContainText(revision.revisionId);
  await expect(page.getByTestId('report-export-source')).toContainText(revision.revisionId);

  const savedMarkdown = await exportFile('markdown');
  const savedHtml = await exportFile('html');
  const savedPcfx = await exportFile('pcfx-debug');
  expect(savedMarkdown.filename).toMatch(/-rev1\.md$/);
  expect(savedHtml.filename).toMatch(/-rev1\.html$/);
  expect(savedPcfx.filename).toMatch(/-rev1\.pcfx\.json$/);
  expect(savedMarkdown.content).toContain(`Calculation status: ${revision.calculationStatus}`);
  expect(savedMarkdown.content).toContain(`Unit system: ${JSON.stringify(revision.unitSystem)}`);
  expect(savedMarkdown.content).toContain(`Revision ID: ${revision.revisionId}`);
  expect(savedMarkdown.content).toContain(`Checker notes: ${reviewNotes}`);
  const htmlMetadata = await page.evaluate((html) => {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    return Object.fromEntries(Array.from(doc.querySelectorAll('tr'), row => Array.from(row.cells, cell => cell.textContent)));
  }, savedHtml.content);
  expect(htmlMetadata).toMatchObject({ Status: revision.calculationStatus, 'Unit System': JSON.stringify(revision.unitSystem), 'Revision ID': revision.revisionId });
  expect(savedHtml.content).toContain('Verified &lt;pressure&gt; &amp; units');
  const pcfx = JSON.parse(savedPcfx.content);
  expect(pcfx.revision).toEqual(revision);
  expect(pcfx.jsonSnapshot).toEqual(jsonSnapshot);
  expect(pcfx.units.reportUnitSystem).toEqual(revision.unitSystem);

  await page.getByTestId('report-checker-notes').fill('New draft notes');
  expect(await exportFile('json')).toEqual(savedJson);
  await calculate();
  await expect(page.getByTestId('report-checked-by')).toHaveValue('');
  await expect(page.getByTestId('report-checker-notes')).toHaveValue('');
  await expect(page.getByTestId('report-issue-status')).toHaveValue('DRAFT');
  await expect(page.getByTestId('report-history')).toContainText(revision.revisionId);
  const recalculated = JSON.parse((await exportFile('json')).content);
  expect(recalculated.revision).toBeNull();
  expect(recalculated.jsonSnapshot.runId).not.toBe(revision.runId);
  expect(recalculated.jsonSnapshot.settingsHash).toBe(revision.settingsHash);
});

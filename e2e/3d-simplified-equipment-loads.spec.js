import { test, expect } from '@playwright/test';
import { chooseCalcSample } from './calc3d-viewport-helpers.js';
import { readFile } from 'node:fs/promises';

test('Equipment Loads uses the active PCD case and survives saving and reopening a project', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/Simplified_Analysis/');
  await page.getByTestId('nav-tab-3d-analysis').click();
  await chooseCalcSample(page, 'l-bend');
  await expect(page.getByTestId('3d-simplified-beam-element-fea')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('3d-simplified-results-drawer-toggle').click();
  await page.getByTestId('3d-simplified-results-tab-equipment').click();

  const equipment = page.getByTestId('3d-simplified-equipment-loads');
  await equipment.getByRole('button', { name: 'Add connection' }).click();
  await equipment.getByLabel('Connection name').fill('Pump A');
  await equipment.getByRole('button', { name: 'Apply configuration' }).click();

  const result = equipment.getByTestId('3d-simplified-equipment-load-results');
  await expect(result).toContainText('Beam-element FEA (PCD)');
  await expect(result.getByTestId('3d-simplified-equipment-load-record')).toContainText('1 × OPE');
  await expect(result.getByRole('row', { name: /Global X/ })).toBeVisible();
  await expect(result.getByRole('row', { name: /Local radial/ })).toBeVisible();

  const activeReport = () => page.evaluate(() => window.useAppStore.getState().activeReportContext.result);
  const calculation = await activeReport();
  const [row] = calculation.report.equipmentTable.rows;
  expect(row.connectionId).toBe('Pump A');
  expect(row.terms).toEqual([{ frameCase: 'OPE', factor: 1 }]);
  const anchor = calculation.supportLoads.loadCases.cases.find((entry) => entry.id === 'OPE').rows.find((entry) => entry.nodeId === row.source.nodeId);
  for (const [i, axis] of ['X', 'Y', 'Z'].entries()) {
    expect(row.global.forceN[i] + anchor.F_N[axis]).toBeCloseTo(0, 6);
    expect(row.global.momentNmm[i] + anchor.M_Nm[axis] * 1000).toBeCloseTo(0, 5);
  }

  const [reportDownload] = await Promise.all([
    page.waitForEvent('download'), page.getByTestId('3d-simplified-report-download-json').click(),
  ]);
  const exported = JSON.parse(await readFile(await reportDownload.path(), 'utf8'));
  expect(exported.equipmentTable).toEqual(calculation.report.equipmentTable);

  const [download] = await Promise.all([
    page.waitForEvent('download'), page.getByTestId('3d-simplified-save-project').click(),
  ]);
  const saved = await readFile(await download.path());
  const project = JSON.parse(saved.toString());
  expect(project.equipmentConfig.connections[0].id).toBe('Pump A');
  expect(project.equipmentLoads).toBeUndefined();
  await chooseCalcSample(page, 'z-shape');
  await expect(equipment.getByTestId('3d-simplified-equipment-load-results')).toHaveCount(0);
  await page.getByTestId('3d-simplified-open-project-input').setInputFiles({ name: 'equipment.json', mimeType: 'application/json', buffer: saved });
  await expect(result.getByTestId('3d-simplified-equipment-load-record')).toContainText('Operating');
  const reopened = (await activeReport()).report.equipmentTable;
  expect(reopened.revision).toBeGreaterThan(calculation.report.equipmentTable.revision);
  expect(reopened.rows[0].global).toEqual(row.global);
});

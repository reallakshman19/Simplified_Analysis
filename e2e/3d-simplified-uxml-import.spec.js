import { test, expect } from '@playwright/test';
import path from 'node:path';

// UXML import into 3D Calc: a route drafted in GLB-PCF-2.5-Editor and exported with its "Export UXML".
test('Import UXML: drafted Z-route with anchors, rest and guide becomes the 3D Calc model', async ({ page }) => {
  await page.goto('/Simplified_Analysis/');
  await page.getByTestId('nav-tab-3d-analysis').click();
  await page.getByTestId('3d-simplified-import-uxml-input').setInputFiles(path.resolve('tests/fixtures/uxml/glb-pcf-route-z.uxml'));
  await expect(page.getByText(/Imported glb-pcf-route-z\.uxml: 5 pieces, 6 nodes, 4 supports\./)).toBeVisible({ timeout: 20000 });
  await expect(page.getByText(/2 elbow\(s\) drawn over a pipe corner/)).toBeVisible();
  const model = await page.evaluate(() => window.useAppStore.getState().activeReportContext.input.model);
  expect(model.supports.map((s) => s.type).sort()).toEqual(['anchor', 'anchor', 'guide', 'support']);
  expect(Object.keys(model.nodes)).toHaveLength(6);
  expect(model.segments[0].pipe.od_mm).toBeCloseTo(168.275, 6);

  await page.getByTestId('3d-simplified-import-uxml-input').setInputFiles({ name: 'bad.uxml', mimeType: 'application/xml', buffer: Buffer.from('<PCF/>') });
  await expect(page.getByText(/Could not import bad\.uxml: UXML root element not found/)).toBeVisible();
});

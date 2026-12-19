import { test, expect } from '@playwright/test';
import path from 'node:path';

// UXML import into 3D Calc: a route drafted in GLB-PCF-2.5-Editor and exported with its "Export UXML".
test('Import UXML: drafted Z-route with anchors, rest and guide becomes the 3D Calc model', async ({ page }) => {
  await page.goto('/Simplified_Analysis/');
  await page.getByTestId('nav-tab-3d-analysis').click();
  await page.getByTestId('3d-simplified-import-uxml-input').setInputFiles(path.resolve('tests/fixtures/uxml/glb-pcf-route-z.uxml'));
  // G1 declares two source functions (rest and guide) at one station.
  await expect(page.getByText('Imported glb-pcf-route-z.uxml: 5 pieces, 6 nodes, 4 solver supports, 5 declared source restraint rows. AXES_NOT_STATED: this UXML does not say which way is up; it was read as Z up.', { exact: true })).toBeVisible({ timeout: 20000 });
  for (const report of ['markdown', 'json']) {
    const output = page.getByTestId('3d-simplified-report-' + report);
    await expect(output).toBeVisible();
    await expect(output).toContainText(/2 elbow\(s\) drawn over a pipe corner/);
  }
  const model = await page.evaluate(() => window.useAppStore.getState().activeReportContext.input.model);
  expect(model.supports.map((s) => s.type).sort()).toEqual(['anchor', 'anchor', 'guide', 'support']);
  expect(Object.fromEntries(model.supports.map(({ id, nodeId, restraint }) => [id, {
    nodeId,
    fixed: ['x', 'y', 'z', 'rx', 'ry', 'rz'].filter((axis) => restraint[axis] === true),
  }]))).toEqual({
    A1: { nodeId: 'U1', fixed: ['x', 'y', 'z', 'rx', 'ry', 'rz'] },
    R1: { nodeId: 'U2', fixed: ['z'] },
    G1: { nodeId: 'U4', fixed: ['x', 'z'] },
    A2: { nodeId: 'U6', fixed: ['x', 'y', 'z', 'rx', 'ry', 'rz'] },
  });
  expect(Object.keys(model.nodes)).toHaveLength(6);
  expect(model.segments[0].pipe.od_mm).toBeCloseTo(168.275, 6);

  await page.getByTestId('3d-simplified-import-uxml-input').setInputFiles({ name: 'bad.uxml', mimeType: 'application/xml', buffer: Buffer.from('<PCF/>') });
  await expect(page.getByText(/Could not import bad\.uxml: UXML root element not found/)).toBeVisible();
});

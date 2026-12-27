import { test, expect } from '@playwright/test';
import path from 'node:path';
import { readFileSync } from 'node:fs';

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

test('WT01 direct Calc import preserves guide-only evidence and refuses unrepresented source mechanics', async ({ page }, testInfo) => {
  await page.goto('/Simplified_Analysis/');
  await page.getByTestId('nav-tab-3d-analysis').click();
  await page.getByTestId('3d-simplified-import-uxml-input').setInputFiles(path.resolve('tests/fixtures/uxml/editor-wt01-c2.uxml'));
  await expect(page.getByText(/Imported editor-wt01-c2\.uxml: 34 pieces, 35 nodes/)).toBeVisible({timeout:20000});
  await expect(page.getByTestId('3d-calc-import-preview')).toBeVisible();
  await page.getByTestId('3d-simplified-run').click();
  await expect(page.getByTestId('3d-calc-import-preview')).toBeVisible();
  expect(await page.evaluate(()=>window.useAppStore.getState().activeReportContext??null)).toBeNull();
  const pending=page.waitForEvent('download');
  await page.getByTestId('3d-simplified-save-project').click();
  const doc=JSON.parse(readFileSync(await (await pending).path(),'utf8'));
  expect(doc.awaitingReview).toBe(true);
  expect(Object.keys(doc.model.nodes)).toHaveLength(35);
  expect(doc.model.segments).toHaveLength(34);
  expect(doc.importDiagnostics.filter(d=>d.code==='ANALYSIS_SOURCE_MECHANICS_HOLD')).toHaveLength(2);
  expect(doc.importDiagnostics.some(d=>/1 guide\(s\) have no rest in the file, so they hold the pipe sideways only and carry no weight: S-08\./.test(d.message))).toBe(true);
  const s08=Object.values(doc.model.nodes).find(n=>n.supportTag==='S-08');
  const s05=Object.values(doc.model.nodes).find(n=>n.supportTag==='S-05');
  expect(s08.supportType).toBe('guide'); expect(s08.restraint.z).toBe(false);
  expect(s08.rawProperties.sketcherSourceMeta.uxmlSupportRecords[0].rows.map(r=>r.kind)).toEqual(['GUIDE']);
  expect(s05.supportType).toBe('guide'); expect(s05.restraint.z).not.toBe(false);
  expect(s05.rawProperties.sketcherSourceMeta.uxmlSupportRecords[0].rows.map(r=>r.kind)).toEqual(['REST','GUIDE']);
  expect(s05.rawProperties.sketcherSourceMeta.uxmlSupportRecords[0].rows[1].gap).toBe(3);
  await testInfo.attach('wt01-direct-held', { body: await page.screenshot(), contentType: 'image/png' });
});

import {test,expect} from '@playwright/test';
import fs from 'node:fs/promises';
import {loadModel,openModel} from './calc3d-viewport-helpers.js';
import {importEngineeringPcf} from '../src/core/pcfx/engineeringPcf.js';

for(const [id,n,s] of [['l-bend',3,2],['3d-route',4,3],['bm01',20,19]])test(`M9 ${id}: actual exported engineering PCF reimports with node/member counts`,async({page})=>{await openModel(page,id);await page.getByTestId('3d-simplified-pcf-export').click();const pending=page.waitForEvent('download');await page.getByTestId('3d-simplified-pcf-download').click();const download=await pending;const text=await fs.readFile(await download.path(),'utf8');expect(text).toContain('UNITS-CO-ORDS MM');const imported=importEngineeringPcf(text);expect(imported.extension).toBe(true);expect(imported.geometry.nodes).toHaveLength(n);expect(imported.geometry.segments).toHaveLength(s);expect(imported.geometry.nodes.every(node=>[node.x,node.y,node.z].every(Number.isFinite))).toBe(true);});

function geometryIds(page) {
  return page.evaluate(() => {
    const model = window.useAppStore.getState().activeReportContext?.input?.model;
    if (!model) return null;
    return {
      nodes: Object.keys(model.nodes).sort(),
      members: model.segments.map(({ id, startNode, endNode }) => [id, startNode, endNode]).sort((a, b) => a[0].localeCompare(b[0])),
    };
  });
}

for (const [extension, action, mimeType] of [
  ['pcfx', 'Export PCFX', 'application/json'],
  ['pcf', 'Export engineering PCF', 'text/plain'],
]) {
  test(`exported ${extension.toUpperCase()} reopens in 3D Calc with the original node and member IDs`, async ({ page }) => {
    await openModel(page, 'l-bend');
    const original = await geometryIds(page);
    expect(original.nodes).toHaveLength(3);
    expect(original.members).toHaveLength(2);

    const menu = page.getByTestId('3d-simplified-pcf-export');
    await menu.click();
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: action, exact: true }).click(),
    ]);
    const name = download.suggestedFilename();
    expect(name.endsWith(`.${extension}`)).toBe(true);
    const buffer = await fs.readFile(await download.path());
    await page.getByRole('button', { name: 'Close', exact: true }).click();

    await loadModel(page, '3d-route');
    await expect.poll(async () => (await geometryIds(page))?.members.length).toBe(3);
    await menu.click();
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.getByRole('button', { name: 'Open PCF / PCFX', exact: true }).click(),
    ]);
    await chooser.setFiles({ name, mimeType, buffer });
    await expect(page.getByText(`Opened ${name}.`, { exact: false })).toBeVisible();
    await expect.poll(() => geometryIds(page)).toEqual(original);
  });
}

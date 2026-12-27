import {test,expect} from '@playwright/test';
import path from 'node:path';
import {copyFile} from 'node:fs/promises';
import {openApp,openSketcher,open3DAnalysis} from './helpers/appNavigation.js';

const asim = path.resolve('benchmarks/ATTRIBUTE-AML_ASIM-1835_managed_stage_enriched_stage.json');
const tally = '769 Rest · 136 Guide · 46 Line stop · 380 unclassified';
async function checkBrowser(page) {
  const browser=page.getByRole('complementary',{name:'Model Browser'});
  await expect(browser.getByRole('button',{name:/Nodes \(3955\)$/})).toBeVisible();
  await expect(browser.getByRole('button',{name:/Pipes \(3670\)$/})).toBeVisible();
  for (const label of ['Rest','Guide','Line stop','Unclassified']) {
    await browser.getByRole('searchbox',{name:'Search model'}).fill(label+' (source)');
    await expect(browser.getByRole('button',{name:new RegExp(label+' \\(source\\)','i')}).first()).toBeVisible();
  }
}
test('reads ASIM staged JSON in Sketcher and passes support recognition to 3D Calc',async({page})=>{
  test.setTimeout(150000);
  await openApp(page);await openSketcher(page);
  await page.getByTestId('sketcher-source-import').setInputFiles(asim);
  await expect(page.getByTestId('sketcher-import-summary')).toContainText(tally,{timeout:90000});
  const commands=page.getByRole('button',{name:'Commands',exact:true});
  if(await commands.getAttribute('aria-pressed')!=='true')await commands.click();
  await page.getByTestId('sketcher-push-to-3d-simplified').click();
  await checkBrowser(page);
});
test('opens staged JSON in 3D Calc and preserves recognition after native save and reopen',async({page},testInfo)=>{
  test.setTimeout(150000);
  await openApp(page);await open3DAnalysis(page);
  const input=page.getByTestId('3d-simplified-open-project-input');
  await input.setInputFiles(asim);
  await expect(page.getByText(tally,{exact:false})).toBeVisible({timeout:90000});
  await checkBrowser(page);
  const save=page.waitForEvent('download');
  await page.getByTestId('3d-simplified-save-project').click();
  const saved=await save;
  const location=await saved.path();
  // Preserve the actual downloaded bytes without Playwright's 50 MB Buffer limit.
  const reopened=testInfo.outputPath('reopened-asim.json');
  await copyFile(location,reopened);
  await input.setInputFiles(reopened);
  await expect(page.getByText('Opened reopened-asim.json.',{exact:false})).toBeVisible({timeout:90000});
  await page.getByRole('searchbox',{name:'Search model'}).clear();
  await checkBrowser(page);
});

import {test,expect} from '@playwright/test';
import path from 'node:path';
import {openApp,openSketcher} from './helpers/appNavigation.js';
import {enableE2EMode} from './helpers/sketcherActions.js';
test('typed routing, undo, real UXML import and catalogue UI',async({page},testInfo)=>{
  await page.setViewportSize({width:1366,height:768});
  await enableE2EMode(page);await openApp(page);await openSketcher(page);
  await page.getByRole('button',{name:'Draw Pipe',exact:true}).click();
  const input=page.getByTestId('sketcher-typed-coordinate');
  await input.fill('100,200,300');await page.getByRole('button',{name:'Commit point'}).click();
  await input.fill('1000,200,300');await page.getByRole('button',{name:'Commit point'}).click();
  const snap=()=>page.evaluate(()=>{const s=window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__.getState();return {nodes:s.nodes,segments:s.segments};});
  const graph=await snap();expect(graph.segments).toHaveLength(1);
  await page.keyboard.press('Escape');await page.locator('canvas').first().click({position:{x:30,y:30},button:'middle'});await page.keyboard.press('Control+z');
  expect((await snap()).segments).toHaveLength(0);await page.keyboard.press('Control+y');expect(await snap()).toEqual(graph);
  await testInfo.attach('typed-routing',{body:await page.screenshot(),contentType:'image/png'});
  await page.getByTestId('sketcher-source-import').setInputFiles(path.resolve('tests/fixtures/uxml/glb-pcf-route-z.uxml'));
  await expect(page.getByTestId('sketcher-import-summary')).toContainText('5 UXML pieces');
  expect((await snap()).segments).toHaveLength(5);
  await page.getByLabel('Catalogue type').selectOption('FLANGE_WN');await page.getByLabel('Catalogue NPS').fill('4');await page.getByLabel('Catalogue rating').fill('300');
  await page.getByRole('button',{name:'Find exact record'}).click();await expect(page.getByText(/Catalogue match:/)).toBeVisible();
  await testInfo.attach('uxml-catalogue',{body:await page.screenshot(),contentType:'image/png'});
});
test('full ASIM through production file import',async({page},testInfo)=>{
  test.setTimeout(180000);await page.setViewportSize({width:1920,height:1080});await enableE2EMode(page);await openApp(page);await openSketcher(page);
  await page.getByTestId('sketcher-source-import').setInputFiles(path.resolve('benchmarks/ATTRIBUTE-AML_ASIM-1835_managed_stage_enriched_stage.json'));
  await expect(page.getByTestId('sketcher-import-summary')).toContainText('4608 source records / 276 branches',{timeout:90000});
  for(const v of ['XY','ISO','Perspective']){await page.getByTestId('sketcher-view-'+v).click();await page.getByTestId('sketcher-fit-all').click();await testInfo.attach('production-ASIM-'+v,{body:await page.screenshot(),contentType:'image/png'});}
});

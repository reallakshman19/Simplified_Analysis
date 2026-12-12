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
  await page.keyboard.press('Escape');await page.getByTestId('sketcher-fit-all').click();await page.keyboard.press('Control+z');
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
  test.setTimeout(360000);await page.setViewportSize({width:1920,height:1080});await enableE2EMode(page);await openApp(page);await openSketcher(page);
  await page.getByTestId('sketcher-source-import').setInputFiles(path.resolve('benchmarks/ATTRIBUTE-AML_ASIM-1835_managed_stage_enriched_stage.json'));
  await expect(page.getByTestId('sketcher-import-summary')).toContainText('4608 source records / 276 branches',{timeout:90000});
  const graphBefore=await page.evaluate(()=>{const s=window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__.getState();return JSON.stringify({nodes:s.nodes,segments:s.segments});});
  await page.getByTestId('sketcher-model-explorer').click();
  await expect(page.getByTestId('sketcher-branch-count')).toContainText('276 source branches');
  await page.getByLabel('Search branches').fill('B0');
  await page.getByTestId('sketcher-select-branch-B0').click();
  expect(await page.evaluate(()=>window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__.getState().selectedItems.segments.length)).toBeGreaterThan(0);
  await page.getByTestId('sketcher-isolate-branch-B0').click();
  await expect(page.getByText('Isolated:',{exact:false})).toBeVisible();
  await testInfo.attach('ASIM-branch-isolation',{body:await page.screenshot(),contentType:'image/png'});
  await page.getByTestId('sketcher-show-all-branches').click();
  expect(await page.evaluate(()=>{const s=window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__.getState();return JSON.stringify({nodes:s.nodes,segments:s.segments});})).toBe(graphBefore);
  await page.getByTestId('sketcher-select-branch-B0').click();
  await page.getByText(/Move selection \(/).click();
  for(const [axis,value] of [['X','10'],['Y','20'],['Z','30']])await page.getByLabel('Move '+axis+' mm').fill(value);
  await page.getByRole('button',{name:'Preview translation'}).click();
  await expect(page.getByTestId('sketcher-transform-preview')).toBeVisible();
  expect(await page.evaluate(()=>{const s=window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__.getState();return JSON.stringify({nodes:s.nodes,segments:s.segments});})).toBe(graphBefore);
  await testInfo.attach('ASIM-transform-preview',{body:await page.screenshot(),contentType:'image/png'});
  await page.getByRole('button',{name:'Apply preview'}).click();
  expect(await page.evaluate(()=>{const s=window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__.getState();return JSON.stringify({nodes:s.nodes,segments:s.segments});})).not.toBe(graphBefore);
  await page.getByRole('button',{name:'Undo edit'}).click();
  expect(await page.evaluate(()=>{const s=window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__.getState();return JSON.stringify({nodes:s.nodes,segments:s.segments});})).toBe(graphBefore);
  const views=['XY','XZ','YZ','ISO','Perspective'],operationTimes=[];
  for(const viewport of [{width:1440,height:900},{width:1920,height:1080}]){
    await page.setViewportSize(viewport);
    for(let i=0;i<10;i++){
      const actions=[['view',()=>page.getByTestId('sketcher-view-'+views[i%5]).click()],['select',()=>page.getByTestId('sketcher-select-branch-B0').click()],['isolate',()=>page.getByTestId('sketcher-isolate-branch-B0').click()],['show-all',()=>page.getByTestId('sketcher-show-all-branches').click()],['fit-all',()=>page.getByTestId('sketcher-fit-all').click()]];
      for(const [name,run] of actions){const start=Date.now();await run();await page.locator('canvas').first().evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));operationTimes.push({viewport:viewport.width,action:name,automationWallMs:Date.now()-start});}
    }
    await testInfo.attach('production-ASIM-'+viewport.width,{body:await page.screenshot(),contentType:'image/png'});
  }
  expect(operationTimes).toHaveLength(100);
  expect(await page.evaluate(()=>{const s=window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__.getState();return JSON.stringify({nodes:s.nodes,segments:s.segments});})).toBe(graphBefore);
  await testInfo.attach('ASIM-100-native-operations',{body:JSON.stringify(operationTimes,null,2),contentType:'application/json'});
});

test('native Sketcher offset reroute preview and topology undo/redo',async({page},testInfo)=>{
 await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await openApp(page);await openSketcher(page);
 await page.getByRole('button',{name:'Draw Pipe',exact:true}).click();
 const input=page.getByTestId('sketcher-typed-coordinate');
 await input.fill('100,200,300');await page.getByRole('button',{name:'Commit point'}).click();
 await input.fill('1100,200,300');await page.getByRole('button',{name:'Commit point'}).click();await page.keyboard.press('Escape');
 await page.getByRole('button',{name:'Select / Edit',exact:true}).click();
 await page.evaluate(()=>{const s=window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__.getState();s.setSelectedSegmentId(s.segments[0].id);});
 const graph=()=>page.evaluate(()=>{const s=window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__.getState();return JSON.stringify({nodes:s.nodes,segments:s.segments});});
 const before=await graph();
 await page.getByText('Offset reroute',{exact:true}).click();
 await page.getByLabel('Reroute offset axis').selectOption('Y');
 for(const [label,value] of [['Reroute offset mm','200'],['Reroute start distance mm','250'],['Reroute end distance mm','250']])await page.getByLabel(label).fill(value);
 await page.getByRole('button',{name:'Preview reroute'}).click();
 await expect(page.getByTestId('sketcher-reroute-preview')).toContainText('1400.00');expect(await graph()).toBe(before);
 await page.getByRole('button',{name:'Apply reroute'}).click();const after=await graph();expect(JSON.parse(after).segments).toHaveLength(5);
 await page.getByRole('button',{name:'Undo edit'}).click();expect(await graph()).toBe(before);
 await page.getByRole('button',{name:'Redo edit'}).click();expect(await graph()).toBe(after);
 await page.getByTestId('sketcher-view-ISO').click();await page.getByTestId('sketcher-fit-all').click();
 await testInfo.attach('native-offset-reroute',{body:await page.screenshot(),contentType:'image/png'});
});

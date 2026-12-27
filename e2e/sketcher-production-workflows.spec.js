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
  test.setTimeout(1800000);await page.setViewportSize({width:1920,height:1080});await enableE2EMode(page);await openApp(page);await openSketcher(page);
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
  await compareBatchModes(page,testInfo,'B0','ASIM');
  const commands=page.getByRole('button',{name:'Commands',exact:true});if(await commands.getAttribute('aria-pressed')!=='true')await commands.click();
  const [download]=await Promise.all([page.waitForEvent('download'),page.getByTitle('Save Sketch to JSON').click()]);
  const saved=await download.path();expect(saved).toBeTruthy();
  await page.getByTestId('sketcher-native-file-input').setInputFiles(saved);
  await expect(page.getByTestId('sketcher-view-hud')).toContainText(JSON.parse(graphBefore).segments.length+' segments');
  expect(await page.evaluate(()=>{const s=window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__.getState();return JSON.stringify({nodes:s.nodes,segments:s.segments});})).toBe(graphBefore);
  await testInfo.attach('ASIM-native-save-reopen',{body:await page.screenshot(),contentType:'image/png'});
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

// Generated stress geometry is a benchmark only, not a catalogue or production model.
function stressGraph(count){
 const nodes={},segments=[],branches=[];
 for(let i=0;i<count;i++){
  const branch=Math.floor(i/50),k=i%50,id='ST'+branch;
  if(k===0){branches.push({id,name:'Generated stress route '+branch});nodes[id+'-N0']={pos:[0,(branch%50)*1000,Math.floor(branch/50)*1000],type:'free',meta:{sourceBranchId:id}};}
  const pos=[(k+1)*1000,(branch%50)*1000,Math.floor(branch/50)*1000];
  nodes[id+'-N'+(k+1)]={pos,type:'free',meta:{sourceBranchId:id}};
  segments.push({id:'S'+i,startNode:id+'-N'+k,endNode:id+'-N'+(k+1),properties:{type:'PIPE',sourceBranchId:id}});
 }
 return {version:1,nodes,segments,sourceModel:{schema:'generated-stress-benchmark/v1',branches,records:[],links:[]}};
}
async function mixedOperations(page,testInfo,branchId,graphName){
 const views=['XY','XZ','YZ','ISO','Perspective'],times=[];
 const cdp=await page.context().newCDPSession(page);
 const graph=()=>page.evaluate(()=>{const s=window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__.getState();return JSON.stringify({nodes:s.nodes,segments:s.segments});});
 const original=await graph();
 const tree=page.getByTestId('sketcher-model-explorer');
 if(await tree.getAttribute('aria-pressed')!=='true')await tree.click();
 await page.getByLabel('Search branches').fill(branchId);
 const select=page.getByTestId('sketcher-select-branch-'+branchId);
 const move=async()=>{
   const summary=page.getByText(/Move selection \(/);
   if(!(await page.getByRole('button',{name:'Preview translation'}).isVisible()))await summary.click();
   for(const [axis,value] of [['X','10'],['Y','20'],['Z','30']])await page.getByLabel('Move '+axis+' mm').fill(value);
   await page.getByRole('button',{name:'Preview translation'}).click();
   await expect(page.getByTestId('sketcher-transform-preview')).toBeVisible();
 };
 for(const viewport of [{width:1440,height:900},{width:1920,height:1080}]){
  await page.setViewportSize(viewport);
  for(let i=0;i<5;i++){
   const actions=[['view',()=>page.getByTestId('sketcher-view-'+views[i]).click()],['select',()=>select.click()],['isolate',()=>page.getByTestId('sketcher-isolate-branch-'+branchId).click()],['show-all',()=>page.getByTestId('sketcher-show-all-branches').click()],['select',()=>select.click()],['preview-translate',move],['apply',()=>page.getByRole('button',{name:'Apply preview'}).click()],['undo',()=>page.getByRole('button',{name:'Undo edit'}).click()],['redo',()=>page.getByRole('button',{name:'Redo edit'}).click()],['undo',()=>page.getByRole('button',{name:'Undo edit'}).click()]];
   for(const [action,run] of actions){const start=Date.now();await run();
     const rafIntervalsMs=await page.locator('canvas').first().evaluate(()=>new Promise(resolve=>{const values=[];let prev;const frame=t=>{if(prev!==undefined)values.push(t-prev);prev=t;if(values.length===3)resolve(values);else requestAnimationFrame(frame);};requestAnimationFrame(frame);}));
     const automationWallMs=Date.now()-start,heap=await cdp.send('Runtime.getHeapUsage');times.push({viewport:viewport.width,action,automationWallMs,rafIntervalsMs,jsHeapUsedBytes:heap.usedSize});
     if(action==='apply'||action==='redo')expect(await graph()).not.toBe(original);
   }
   expect(await graph()).toBe(original);
  }
  await testInfo.attach(graphName+'-'+viewport.width,{body:await page.screenshot(),contentType:'image/png'});
 }
 expect(times).toHaveLength(100);
 const pct=(values,p)=>values.slice().sort((a,b)=>a-b)[Math.ceil(values.length*p)-1],p95=values=>pct(values,.95);
 console.log('SKETCHER_BROWSER_TIMING '+JSON.stringify({graph:graphName,operations:times.length,wallP50Ms:pct(times.map(t=>t.automationWallMs),.5),wallP95Ms:p95(times.map(t=>t.automationWallMs)),postActionRafP95Ms:p95(times.flatMap(t=>t.rafIntervalsMs)),sampledPeakJsHeapBytes:Math.max(...times.map(t=>t.jsHeapUsedBytes)),exactRestoration:true}));
 await cdp.detach();
 await testInfo.attach(graphName+'-mixed-100',{body:JSON.stringify(times,null,2),contentType:'application/json'});
}
async function compareBatchModes(page,testInfo,branchId,name){
 for(const batchSize of [0,1024]){
  await page.getByLabel('Viewport spatial batch size').fill(String(batchSize));
  await page.locator('canvas').first().evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  await mixedOperations(page,testInfo,branchId,name+(batchSize?'-spatial':'-single'));
 }
}
for(const size of [1000,10000,25000,50000]){
 test('generated '+size+' segments through native import and 100 mixed UI operations',async({page},testInfo)=>{
  test.setTimeout(1800000);
  await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await openApp(page);await openSketcher(page);
  await page.getByTestId('sketcher-native-file-input').setInputFiles({name:'generated-'+size+'.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(stressGraph(size)))});
  await expect(page.getByTestId('sketcher-view-hud')).toContainText(size+' segments',{timeout:120000});
  await compareBatchModes(page,testInfo,'ST0','generated-'+size);
 });
}

for(const size of [1000,10000,50000]){test('baseline '+size+' segments 100 mixed UI operations',async({page},testInfo)=>{
 test.skip(!process.env.SKETCHER_BASELINE_URL,'Run pinned baseline comparator in qualification workflow.');test.setTimeout(1800000);
 await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await page.goto(process.env.SKETCHER_BASELINE_URL);await openSketcher(page);
 await page.getByTestId('sketcher-native-file-input').setInputFiles({name:'baseline-'+size+'.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(stressGraph(size)))});await expect(page.getByTestId('sketcher-view-hud')).toContainText(size+' segments',{timeout:120000});await page.getByLabel('Viewport spatial batch size').fill('1024');await mixedOperations(page,testInfo,'ST0','baseline-'+size+'-spatial');
});}

// Existing journeys explicitly authorize their intended model replacements; SK18 tests cancellation separately.
test.beforeEach(async({page})=>{page.on('dialog',d=>/^Replace (current Sketcher model|without browser backup)\?/.test(d.message())?d.accept():d.dismiss());});

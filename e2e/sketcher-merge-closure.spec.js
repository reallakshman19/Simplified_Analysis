import {test,expect} from '@playwright/test';
import path from 'node:path';
import {readFileSync} from 'node:fs';
import {openApp,openSketcher} from './helpers/appNavigation.js';
import {enableE2EMode} from './helpers/sketcherActions.js';
const readGraph=page=>page.evaluate(()=>{const s=window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__.getState();return {nodes:s.nodes,segments:s.segments};});
const readRevision=page=>page.evaluate(()=>window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__.getState().modelRevision);
const project=(page,point)=>page.evaluate(p=>window.__SKETCHER_PROJECT_POINT__(p),point);
const frames=page=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
const setup=async page=>{await page.setViewportSize({width:1920,height:1080});await enableE2EMode(page);await openApp(page);await openSketcher(page);};
const fixture={version:1,workingPlane:'XY',workingElevation:0,nodes:{A:{type:'free',pos:[-5000,0,0]},B:{type:'free',pos:[0,0,0]},C:{type:'free',pos:[5000,0,0]}},segments:[{id:'P',startNode:'A',endNode:'B',properties:{type:'PIPE',massKg:10}},{id:'Q',startNode:'B',endNode:'C',properties:{type:'PIPE',massKg:10}}]};
async function exactHistory(page,before,after,count){
 for(let i=0;i<count;i++){
  await page.getByRole('button',{name:'Undo edit',exact:true}).click();expect(await readGraph(page)).toEqual(before);
  await page.getByRole('button',{name:'Redo edit',exact:true}).click();expect(await readGraph(page)).toEqual(after);
 }
 await page.getByRole('button',{name:'Undo edit',exact:true}).click();expect(await readGraph(page)).toEqual(before);
}
test('MC02: 20 pointer edits and 100 native undo/redo cycles',async({page},testInfo)=>{
 test.setTimeout(600000);await setup(page);const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.getByTestId('sketcher-native-file-input').setInputFiles({name:'analytical-route.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(fixture))});
 await expect(page.getByTestId('sketcher-view-hud')).toContainText('3 nodes / 2 segments');await page.getByRole('button',{name:'Select / Edit',exact:true}).click();
 await page.getByTestId('sketcher-view-XY').click();await page.getByTestId('sketcher-fit-all').click();await frames(page);
 await page.waitForFunction(()=>typeof window.__SKETCHER_PROJECT_POINT__==='function');
 const before=await readGraph(page),evidence=[];
 for(let i=0;i<10;i++){
  const target=[-4000+i*300,0,0],screen=await project(page,target);
  await page.mouse.click(screen.x,screen.y,{button:'right'});
  await page.getByRole('menuitem',{name:'Insert connection point here'}).click();
  const after=await readGraph(page);expect(after.segments).toHaveLength(3);
  const added=Object.keys(after.nodes).filter(id=>!before.nodes[id]);expect(added).toHaveLength(1);
  const pos=after.nodes[added[0]].pos,scale=Math.abs((await project(page,[-4000,0,0])).x-(await project(page,[-3000,0,0])).x)/1000;
  expect(Math.abs(pos[0]-target[0])).toBeLessThanOrEqual(2/scale);expect(pos[1]).toBe(0);expect(pos[2]).toBe(0);
  expect(after.segments.reduce((a,s)=>a+(s.properties.massKg||0),0)).toBeCloseTo(20,10);
  evidence.push({kind:'context-split',target,actual:pos,cycles:5});
  if(i===0||i===9)await testInfo.attach('MC02-split-'+i,{body:await page.screenshot(),contentType:'image/png'});
  await exactHistory(page,before,after,5);
 }
 for(let i=0;i<10;i++){
  const target=[0,200+i*60,0],a=await project(page,[0,0,0]),b=await project(page,target);
  await page.mouse.move(a.x,a.y);await page.mouse.down();await page.mouse.move(b.x,b.y,{steps:8});await page.mouse.up();
  const after=await readGraph(page);expect(after.segments).toEqual(before.segments);expect(after.nodes.A).toEqual(before.nodes.A);expect(after.nodes.C).toEqual(before.nodes.C);
  const actual=after.nodes.B.pos,scale=Math.abs((await project(page,[0,1000,0])).y-a.y)/1000;
  expect(Math.abs(actual[1]-target[1])).toBeLessThanOrEqual(2/scale);expect(Math.abs(actual[0])).toBeLessThanOrEqual(2/scale);expect(actual[2]).toBe(0);
  evidence.push({kind:'node-drag',target,actual,cycles:5});
  if(i===0||i===9)await testInfo.attach('MC02-drag-'+i,{body:await page.screenshot(),contentType:'image/png'});
  await exactHistory(page,before,after,5);
 }
 expect(errors).toEqual([]);expect(evidence).toHaveLength(20);
 await testInfo.attach('MC02-results',{body:JSON.stringify({edits:20,cycles:100,evidence},null,2),contentType:'application/json'});
 console.log('MC02_BROWSER_RESULT '+JSON.stringify({edits:20,undoRedoCycles:100,baselineRestored:true}));
});
test('MC03: actual ASIM import edit analysis save reopen',async({page},testInfo)=>{
 test.setTimeout(600000);await setup(page);const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.getByTestId('sketcher-source-import').setInputFiles(path.resolve('benchmarks/ATTRIBUTE-AML_ASIM-1835_managed_stage_enriched_stage.json'));
 await expect(page.getByTestId('sketcher-import-summary')).toContainText('4608 source records / 276 branches',{timeout:90000});
 const before=await readGraph(page);
 const sourceBefore=await page.evaluate(()=>{const s=window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__.getState();return JSON.stringify(s.sourceModel);});
 await page.getByTestId('sketcher-model-explorer').click();await page.getByLabel('Search branches').fill('B0');await page.getByTestId('sketcher-select-branch-B0').click();
 const summary=page.getByText(/Move selection \(/);if(!await page.getByRole('button',{name:'Preview translation'}).isVisible())await summary.click();
 for(const [axis,value] of [['X','10'],['Y','20'],['Z','30']])await page.getByLabel('Move '+axis+' mm').fill(value);
 await page.getByRole('button',{name:'Preview translation'}).click();await expect(page.getByTestId('sketcher-transform-preview')).toBeVisible();expect(await readGraph(page)).toEqual(before);
 await page.getByRole('button',{name:'Apply preview'}).click();
 const edited=await readGraph(page),revision=await readRevision(page);expect(edited).not.toEqual(before);expect(edited.segments).toEqual(before.segments);
 await testInfo.attach('MC03-edited-ASIM',{body:await page.screenshot(),contentType:'image/png'});
 const commands=page.getByRole('button',{name:'Commands',exact:true});if(await commands.getAttribute('aria-pressed')!=='true')await commands.click();
 await page.getByTestId('sketcher-push-to-3d-simplified').click();
 await expect(page.getByTestId('3d-simplified-analysis-tab')).toBeVisible({timeout:120000});
 await expect(page.getByTestId('3d-sketcher-revision')).toContainText('Sketch revision '+revision+' · FULL_MODEL');
 await expect.poll(()=>page.evaluate(()=>window.useAppStore.getState().activeReportContext?.input?.model?.segments?.length),{timeout:120000}).toBe(edited.segments.length);
 const analysis=await page.evaluate(()=>{const c=window.useAppStore.getState().activeReportContext;return {model:c.input.model,status:c.result.status,diagnostics:c.result.diagnostics};});
 expect(Object.keys(analysis.model.nodes)).toHaveLength(Object.keys(edited.nodes).length);
 for(const s of analysis.model.segments){const x=edited.nodes[s.startNode].pos,y=edited.nodes[s.endNode].pos;expect(s.length_mm).toBeCloseTo(Math.hypot(...x.map((v,i)=>v-y[i])),6);}
 expect(typeof analysis.status).toBe('string');expect(analysis.diagnostics.some(d=>d.code==='ANALYSIS_SOURCE_SUPPORT_CUSTODY'||d.code==='SOURCE_SUPPORT_FUNCTION_UNRESOLVED')).toBe(true);
 await testInfo.attach('MC03-analysis',{body:await page.screenshot(),contentType:'image/png'});
 await page.getByTestId('3d-simplified-edit-in-sketcher').click();expect(await readGraph(page)).toEqual(edited);
 const [download]=await Promise.all([page.waitForEvent('download'),page.getByTitle('Save Sketch to JSON').click()]);
 const saved=await download.path();const document=JSON.parse(readFileSync(saved,'utf8'));expect(document.nodes).toEqual(edited.nodes);expect(document.segments).toEqual(edited.segments);expect(JSON.stringify(document.sourceModel)).toBe(sourceBefore);
 await page.getByRole('button',{name:'Undo edit',exact:true}).click();expect(await readGraph(page)).toEqual(before);
 await page.getByTestId('sketcher-native-file-input').setInputFiles(saved);
 await expect(page.getByRole('status').filter({hasText:'Model loaded.'})).toBeVisible({timeout:120000});
 expect(await readGraph(page)).toEqual(edited);expect(await page.evaluate(()=>JSON.stringify(window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__.getState().sourceModel))).toBe(sourceBefore);
 expect(errors).toEqual([]);await testInfo.attach('MC03-native-reopened',{body:await page.screenshot(),contentType:'image/png'});
 const result={nodes:Object.keys(edited.nodes).length,segments:edited.segments.length,status:analysis.status,sourcePreserved:true,editPreserved:true,diagnosticCount:analysis.diagnostics.length};
 await testInfo.attach('MC03-results',{body:JSON.stringify(result,null,2),contentType:'application/json'});console.log('MC03_BROWSER_RESULT '+JSON.stringify(result));
});

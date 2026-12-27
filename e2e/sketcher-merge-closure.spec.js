import {test,expect} from '@playwright/test';
import path from 'node:path';
import {readFileSync} from 'node:fs';
import {openApp,openSketcher,open3DAnalysis} from './helpers/appNavigation.js';
import {chooseSolveMode} from './helpers/solveMode.js';
import {enableE2EMode} from './helpers/sketcherActions.js';
import {openToolGroup} from './calc3d-viewport-helpers.js';
const readGraph=page=>page.evaluate(()=>{const s=window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__.getState();return {nodes:s.nodes,segments:s.segments};});
const readRevision=page=>page.evaluate(()=>window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__.getState().modelRevision);
const project=(page,point)=>page.evaluate(p=>window.__SKETCHER_PROJECT_POINT__(p),point);
const frames=page=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
async function renderedNodeReady(page,id,pos){
 // Native history is synchronous, while the demand-rendered instance buffer
 // can restore on the next React/frame commit. Wait for the actual visible
 // node at its restored XYZ, not a sleep, click retry or relaxed tolerance.
 await page.waitForFunction(({id,pos})=>{const points=window.__SKETCHER_NODE_RENDER_WITNESS__?.(id);return points?.length===1&&points[0].every((v,i)=>Math.abs(v-pos[i])<1e-6);},{id,pos});
 await frames(page);
}
const setup=async page=>{await page.setViewportSize({width:1920,height:1080});await enableE2EMode(page);await openApp(page);await openSketcher(page);};
async function dragFrom(page,handle,dx,dy){
 await expect(handle).toBeVisible();
 const box=await handle.boundingBox();
 const x=box.x+Math.min(50,box.width/2),y=box.y+box.height/2;
 await page.mouse.move(x,y);
 await page.mouse.down();
 await page.mouse.move(x+dx,y+dy,{steps:6});
 await page.mouse.up();
}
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
  const split=page.getByRole('menuitem',{name:'Insert connection point here'});
  const hit=await page.evaluate(({x,y})=>{const element=document.elementFromPoint(x,y);return element?.outerHTML?.slice(0,240);},screen);
  await expect(split,`Split at ${JSON.stringify({target,screen,hit,menu:await page.getByRole('menuitem').allTextContents()})}`).toBeVisible();
  await split.click();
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
  const target=[0,200+i*60,0];await renderedNodeReady(page,'B',before.nodes.B.pos);
  const a=await project(page,[0,0,0]),b=await project(page,target);
  const startWitness=await page.evaluate(({x,y})=>{window.__SKETCHER_PICK_TRACE__=[];return {position:window.__SKETCHER_NODE_RENDER_WITNESS__('B'),element:document.elementFromPoint(x,y)?.outerHTML?.slice(0,240)};},a);
  expect(startWitness.element,JSON.stringify({i,target,a,b,startWitness})).toMatch(/^<canvas/i);
  await page.mouse.move(a.x,a.y);await page.mouse.down();
  const press=await page.evaluate(()=>({selected:window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__.getState().selectedNodeId,trace:window.__SKETCHER_PICK_TRACE__??[]}));
  expect(press.selected,JSON.stringify({i,target,startWitness,press})).toBe('B');expect(press.trace.some(e=>e.phase==='node-down'&&e.hit.some(h=>h.node==='B')),JSON.stringify({i,target,startWitness,press})).toBe(true);
  await page.mouse.move(b.x,b.y,{steps:8});await page.mouse.up();await frames(page);
  const after=await readGraph(page);expect(after.segments).toEqual(before.segments);expect(after.nodes.A).toEqual(before.nodes.A);expect(after.nodes.C).toEqual(before.nodes.C);
  const actual=after.nodes.B.pos,scale=Math.abs((await project(page,[0,1000,0])).y-a.y)/1000;
  const trace=await page.evaluate(()=>window.__SKETCHER_PICK_TRACE__??[]),diagnostic=JSON.stringify({i,target,actual,a,b,scale,startWitness,press,trace});
  expect(Math.abs(actual[1]-target[1]),diagnostic).toBeLessThanOrEqual(2/scale);expect(Math.abs(actual[0]),diagnostic).toBeLessThanOrEqual(2/scale);expect(actual[2],diagnostic).toBe(0);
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
 // MC03's original error/refusal contract is for the per-leg connected-route method.
 // The inherited default Full analysis permits separate systems at the frame stage,
 // so explicitly select Quick check on the empty Calc before transferring the model.
 await open3DAnalysis(page);
 await chooseSolveMode(page,'QUICK');
 await expect(page.getByTestId('3d-simplified-calc-method')).toHaveValue('PER_LEG');
 await openSketcher(page);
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
 await expect(page.getByTestId('3d-calc-import-preview')).toBeVisible();
 await expect(page.getByTestId('3d-simplified-calc-method')).toHaveValue('PER_LEG');
 await expect(page.getByTestId('3d-calc-viewport')).toHaveAttribute('data-batched','true');
 const viewport=page.getByTestId('3d-simplified-viewport');
 const modelBrowser=page.getByTestId('3d-simplified-model-browser');
 await expect(modelBrowser.getByRole('button',{name:/Nodes \(3955\)$/})).toBeVisible();
 await expect(modelBrowser.getByRole('button',{name:/Pipes \(3670\)$/})).toBeVisible();
 // Results live in the 3D Calc results drawer (#51; owner 2026-12-17: drawer only).
 const results=page.getByTestId('3d-simplified-results-drawer');
 await expect(results).toBeVisible();
 const checker=page.getByTestId('3d-calc-error-check-panel');
 const openChecker=page.getByRole('button',{name:'Error Check',exact:true});
 await openChecker.click();
 await expect(checker).toBeVisible();
 const workspace=await page.getByTestId('3d-calc-workspace').boundingBox();
 const originalWindow=await checker.boundingBox();
 const resize=checker.getByRole('button',{name:'Resize Engineering Error Check',exact:true});
 await dragFrom(page,resize,-100,-90);
 const resizedWindow=await checker.boundingBox();
 expect(resizedWindow.width).toBeLessThan(originalWindow.width-45);
 expect(resizedWindow.height).toBeLessThan(originalWindow.height-40);
 const move=checker.getByRole('button',{name:'Move Engineering Error Check',exact:true});
 const dx=resizedWindow.x-workspace.x>140?-120:120;
 const dy=resizedWindow.y-workspace.y>105?-80:80;
 await dragFrom(page,move,dx,dy);
 const movedWindow=await checker.boundingBox();
 expect(Math.abs(movedWindow.x-resizedWindow.x)).toBeGreaterThan(50);
 expect(Math.abs(movedWindow.y-resizedWindow.y)).toBeGreaterThan(35);
 expect(movedWindow.width).toBeCloseTo(resizedWindow.width,0);
 expect(movedWindow.height).toBeCloseTo(resizedWindow.height,0);
 const moveBox=await move.boundingBox();
 await dragFrom(page,move,workspace.x+2-moveBox.x-Math.min(50,moveBox.width/2),workspace.y+2-moveBox.y-moveBox.height/2);
 const edgeWindow=await checker.boundingBox();
 expect(edgeWindow.x).toBeGreaterThanOrEqual(workspace.x);
 expect(edgeWindow.y).toBeGreaterThanOrEqual(workspace.y);
 expect(edgeWindow.x+edgeWindow.width).toBeLessThanOrEqual(workspace.x+workspace.width);
 expect(edgeWindow.y+edgeWindow.height).toBeLessThanOrEqual(workspace.y+workspace.height);
 await expect(checker.getByRole('button',{name:'Close Error Check'})).toBeInViewport();
 await page.keyboard.press('Escape');
 await expect(checker).toBeHidden();
 await openChecker.click();
 await expect(checker).toBeVisible();
 const reopenedWindow=await checker.boundingBox();
 for(const key of ['x','y','width','height'])expect(reopenedWindow[key]).toBeCloseTo(edgeWindow[key],0);
 const disconnected=checker.getByRole('button',{name:/Disconnected piping systems/i});
 await expect(disconnected).toContainText('190 findings');
 await expect(checker.getByRole('button',{name:/No analysis restraints/i})).toBeVisible();
 await expect(checker.getByRole('button',{name:/Unresolved source connections/i})).toBeVisible();
 await disconnected.click();
 await checker.getByRole('button',{name:'Next findings'}).click();
 await expect(checker.getByText('41–80 of 190',{exact:true})).toBeVisible();
 const [checkerDownload]=await Promise.all([page.waitForEvent('download'),checker.getByRole('button',{name:'Export JSON'}).click()]);
 const diagnosticReport=JSON.parse(readFileSync(await checkerDownload.path(),'utf8'));
 expect(diagnosticReport.model.systems).toBe(190);
 expect(diagnosticReport.model.activeRestraints).toBe(0);
 expect(diagnosticReport.groups.some(group=>group.title==='Disconnected piping systems'&&group.level==='error')).toBe(true);
 expect(diagnosticReport.groups.some(group=>group.title==='Unresolved source connections'&&group.level==='warning')).toBe(true);
 await checker.getByRole('button',{name:/^Errors\b/}).click();
 await expect(checker.getByRole('button',{name:/Unresolved source connections/i})).toHaveCount(0);
 await checker.getByLabel('Search findings').fill('B0-C0');
 const sectionGroup=checker.getByTestId('3d-calc-error-group-GC3D_INVALID_PIPE_SECTION');
 const invalidSection=sectionGroup.getByRole('button',{name:/Invalid pipe section/i});
 await expect(invalidSection).toBeVisible();
 await invalidSection.click();
 await expect(sectionGroup.getByRole('button',{name:'Locate B0-C0',exact:true})).toBeVisible();
 await sectionGroup.getByRole('button',{name:'Focus wt_in',exact:true}).click();
 await expect(page.locator('#gc3d-segment-wall')).toBeFocused();
 await expect(checker).toBeHidden();
 await expect(page.getByTestId('3d-calc-import-preview')).toBeVisible();
 await modelBrowser.getByRole('searchbox').fill('B0-C0');
 await expect(modelBrowser.getByTestId('3d-simplified-browser-row-pipe-B0-C0')).toHaveAttribute('aria-pressed','true');
 await modelBrowser.getByRole('searchbox').fill('B0-C2');
 const flange=modelBrowser.getByTestId('3d-simplified-browser-row-pipe-B0-C2');
 await expect(flange).toContainText('FLANGE');
 await flange.click();
 await expect(flange).toHaveAttribute('aria-pressed','true');
 await openToolGroup(page,'camera');
 await viewport.getByRole('button',{name:'Persp',exact:true}).click();
 await viewport.getByRole('button',{name:'Top',exact:true}).click();
 await viewport.getByRole('button',{name:'Ortho',exact:true}).click();
 const geometryTable=page.getByTestId('3d-simplified-geometry-table');
 await expect(geometryTable.locator('tbody tr')).toHaveCount(0);
 await geometryTable.locator('summary').click();
 await expect(geometryTable.locator('tbody tr')).toHaveCount(100);
 await geometryTable.getByRole('button',{name:'Next geometry page'}).click();
 await expect(geometryTable.getByText(/101–200 of /)).toBeVisible();
 await geometryTable.locator('summary').click();
 await openToolGroup(page,'camera');
 await viewport.getByTestId('3d-simplified-tool-box-zoom').click();
 const canvasBounds=await viewport.locator('canvas').boundingBox();
 await page.mouse.move(canvasBounds.x+canvasBounds.width*0.3,canvasBounds.y+canvasBounds.height*0.3);
 await page.mouse.down();
 await page.mouse.move(canvasBounds.x+canvasBounds.width*0.7,canvasBounds.y+canvasBounds.height*0.7,{steps:4});
 const marquee=viewport.getByTestId('3d-calc-box-overlay');
 await expect(marquee).toBeVisible();
 await page.mouse.up();
 await expect(marquee).toBeHidden();
 await expect(page.getByText('Application panel error',{exact:true})).toHaveCount(0);
 const runButton=page.getByTestId('3d-simplified-run');
 await expect(runButton).toContainText('Run');
 await runButton.click();
 // Source-critical HOLD is persistent: manual Run must not publish even
 // an unqualified calculated report from unresolved imported source input.
 await expect(page.getByTestId('3d-calc-import-preview')).toBeVisible();
 await expect(page.getByTestId('3d-calc-model-disposition')).toHaveAttribute('data-model-state','HOLD');
 expect(await page.evaluate(()=>window.useAppStore.getState().activeReportContext??null)).toBeNull();
 await openChecker.click();
 await expect(checker.getByRole('button',{name:/Disconnected piping systems/i})).toBeVisible();
 await expect(checker.getByRole('button',{name:/No analysis restraints/i})).toBeVisible();
 await checker.getByRole('button',{name:'Close Error Check'}).click();
 const drawerToggle=results.getByTestId('3d-simplified-results-drawer-toggle');
 if(await drawerToggle.getAttribute('aria-expanded')!=='true')await drawerToggle.click();
 await results.getByTestId('3d-simplified-results-tab-supports').click();
 await expect(results.getByText('No matching results. Missing values are not zero.')).toBeVisible();
 const calcDownload=page.waitForEvent('download');await page.getByTestId('3d-simplified-save-project').click();
 const savedCalc=JSON.parse(readFileSync(await (await calcDownload).path(),'utf8'));
 expect(savedCalc.awaitingReview).toBe(true);
 expect(JSON.stringify(savedCalc.editableSource.document.sourceModel)).toBe(sourceBefore);
 expect(Object.keys(savedCalc.model.nodes)).toHaveLength(Object.keys(edited.nodes).length);
 expect(savedCalc.model.segments).toHaveLength(edited.segments.length);
 for(const s of savedCalc.model.segments){
  const x=edited.nodes[s.startNode].pos,y=edited.nodes[s.endNode].pos;
  expect(savedCalc.model.nodes[s.startNode].pos).toEqual(x);expect(savedCalc.model.nodes[s.endNode].pos).toEqual(y);
  expect(Math.hypot(...savedCalc.model.nodes[s.startNode].pos.map((v,i)=>v-savedCalc.model.nodes[s.endNode].pos[i]))).toBeCloseTo(Math.hypot(...x.map((v,i)=>v-y[i])),6);
 }
 expect(savedCalc.importDiagnostics.some(d=>d.code==='ANALYSIS_SOURCE_SUPPORT_CUSTODY'||d.code==='SOURCE_SUPPORT_FUNCTION_UNRESOLVED')).toBe(true);
 const analysis={status:'HOLD',diagnostics:savedCalc.importDiagnostics};
 await testInfo.attach('MC03-analysis',{body:await page.screenshot(),contentType:'image/png'});
 await page.getByTestId('3d-simplified-edit-in-sketcher').click();expect(await readGraph(page)).toEqual(edited);
 const [download]=await Promise.all([page.waitForEvent('download'),page.getByTitle('Save Sketch to JSON').click()]);
 const saved=await download.path();const document=JSON.parse(readFileSync(saved,'utf8'));
 // Native JSON writes signed zero as zero. Compare on the file's numeric representation.
 const serializedGraph=JSON.parse(JSON.stringify(edited));
 expect(document.nodes).toEqual(serializedGraph.nodes);expect(document.segments).toEqual(serializedGraph.segments);expect(JSON.stringify(document.sourceModel)).toBe(sourceBefore);
 await page.getByRole('button',{name:'Undo edit',exact:true}).click();expect(await readGraph(page)).toEqual(before);
 await page.getByTestId('sketcher-native-file-input').setInputFiles(saved);
 await expect(page.getByRole('status').filter({hasText:'Model loaded.'})).toBeVisible({timeout:120000});
 expect(await readGraph(page)).toEqual(serializedGraph);expect(await page.evaluate(()=>JSON.stringify(window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__.getState().sourceModel))).toBe(sourceBefore);
 expect(errors).toEqual([]);await testInfo.attach('MC03-native-reopened',{body:await page.screenshot(),contentType:'image/png'});
 const result={nodes:Object.keys(edited.nodes).length,segments:edited.segments.length,status:analysis.status,sourcePreserved:true,editPreserved:true,diagnosticCount:analysis.diagnostics.length};
 await testInfo.attach('MC03-results',{body:JSON.stringify(result,null,2),contentType:'application/json'});console.log('MC03_BROWSER_RESULT '+JSON.stringify(result));
});

// Existing journeys explicitly authorize their intended model replacements; SK18 tests cancellation separately.
test.beforeEach(async({page})=>{page.on('dialog',d=>/^Replace (current Sketcher model|without browser backup)\?/.test(d.message())?d.accept():d.dismiss());});

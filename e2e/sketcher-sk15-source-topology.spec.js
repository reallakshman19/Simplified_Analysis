import {test,expect} from '@playwright/test';
import {readFileSync} from 'node:fs';import path from 'node:path';
import {openApp,openSketcher} from './helpers/appNavigation.js';
import {enableE2EMode} from './helpers/sketcherActions.js';
const file=path.resolve('benchmarks/ATTRIBUTE-AML_ASIM-1835_managed_stage_enriched_stage.json');
const raw=JSON.parse(readFileSync(file,'utf8'));
const snap=page=>page.evaluate(async()=>{
 const s=window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__.getState(),hash=async a=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(a))))).map(x=>x.toString(16).padStart(2,'0')).join('');
 return {rev:s.modelRevision,past:s.history.past.length,nodeCount:Object.keys(s.nodes).length,segments:s.segments.length,graph:await hash({nodes:s.nodes,segments:s.segments,sourceModel:s.sourceModel}),raw:await hash({branches:s.sourceModel?.branches,records:s.sourceModel?.records?.map(r=>r.raw)}),selected:s.selectedItems.nodes,repairs:s.sourceModel?.topologyRepairs?.map(r=>({id:r.recordId,kind:r.kind,center:r.center,port:r.port,lengthMm:r.lengthMm,edges:r.edges.length})),support:s.nodes['B0-N0']?.meta?.sourceSupportRecords};
});
async function boot(page){
 await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await openApp(page);await openSketcher(page);
}
async function load(page,payload,full){
 const command=page.getByRole('button',{name:'Commands',exact:true});if(await command.getAttribute('aria-pressed')!=='true')await command.click();
 await page.getByTestId('sketcher-source-import').setInputFiles(payload);
 await expect(page.getByTestId('sketcher-import-summary')).toContainText(full?'4608 source records / 276 branches':'source records / 8 branches',{timeout:90000});
 const tree=page.getByTestId('sketcher-model-explorer');if(await tree.getAttribute('aria-pressed')!=='true')await tree.click();
 await page.getByRole('button',{name:'Source topology · generator review'}).click();return page.getByTestId('sk15-source-review');
}
test('SK15 actual ASIM source audit, three exact-type witnesses, full selected batch, undo redo and native reopen',async({page},info)=>{
 test.setTimeout(270000);await boot(page);const panel=await load(page,file,true);
 await expect(panel).toContainText('190 groups · 148 orphans · 74 close pairs · 369 ends');await expect(panel).toContainText('215 source-backed candidates.');
 const b=await snap(page);
 for(const [id,mm] of [['fitting:B0-C8','29.000'],['fitting:B4-C2','173.140'],['point:B6-C0','0.000']]){
  await panel.getByLabel('Find source topology row').fill(id);
  // Prefix search deliberately also returns B4-C21 for B4-C2. Match the exact
  // accessible source-row identity, not an arbitrary first matching checkbox.
  const checkbox=panel.getByRole('checkbox',{name:'Select '+id,exact:true});
  await expect(checkbox).toHaveCount(1);
  const sourceRow=checkbox.locator('..');
  await expect(sourceRow).toContainText(mm+' mm');
  if(id==='fitting:B4-C2')await expect(panel.getByRole('checkbox',{name:'Select fitting:B4-C21',exact:true})).toBeVisible();
  await checkbox.check();await expect(checkbox).toBeChecked();
  await sourceRow.getByRole('button',{name:'Focus',exact:true}).click();
  expect((await snap(page)).selected.length).toBeGreaterThan(0);
 }
 await panel.getByRole('button',{name:'Preview source projection (3)'}).click();await expect(panel.getByTestId('sk15-source-preview')).toContainText('3 source records');
 expect((await snap(page)).graph).toBe(b.graph);await info.attach('three-source-witness-preview',{body:await page.screenshot(),contentType:'image/png'});
 await panel.getByRole('button',{name:'Apply reviewed source projection'}).click();const three=await snap(page);
 expect(three.repairs).toHaveLength(3);expect(three.raw).toBe(b.raw);expect(three.segments).toBe(b.segments+3);expect(three.support).toEqual(b.support);
 expect(three.repairs.map(r=>[r.kind,r.edges])).toEqual([['TEE_THREE_PORT',3],['OLET_BRANCH_LEG',1],['POINT_INSTRUMENT_ATTACHMENT',0]]);
 expect(three.repairs[0].center).toEqual([133320.992,718875,1925.69]);expect(three.repairs[0].port).toEqual([133349.992,718875,1925.69]);
 await page.getByRole('button',{name:'Undo edit',exact:true}).click();expect((await snap(page)).graph).toBe(b.graph);
 await page.getByRole('button',{name:'Redo edit',exact:true}).click();expect((await snap(page)).graph).toBe(three.graph);
 await page.getByRole('button',{name:'Undo edit',exact:true}).click();expect((await snap(page)).graph).toBe(b.graph);
 await panel.getByLabel('Find source topology row').fill('');await panel.getByRole('button',{name:'Select filtered source rows (215)'}).click();
 await panel.getByRole('button',{name:'Preview source projection (215)'}).click();await expect(panel.getByTestId('sk15-source-preview')).toContainText('groups 190 → 23');await expect(panel.getByTestId('sk15-source-preview')).toContainText('143 remaining orphans');
 expect((await snap(page)).graph).toBe(b.graph);await info.attach('full-source-preview',{body:await page.screenshot(),contentType:'image/png'});
 await panel.getByRole('button',{name:'Apply reviewed source projection'}).click();await expect(panel).toContainText('23 groups · 143 orphans · 49 close pairs · 159 ends');await expect(panel).toContainText('0 source-backed candidates.');
 const after=await snap(page);expect(after.repairs).toHaveLength(215);expect(after.segments).toBe(4028);expect(after.nodeCount).toBe(4098);expect(after.raw).toBe(b.raw);expect(after.support).toEqual(b.support);expect(after.past).toBe(b.past+1);
 await info.attach('actual-source-after',{body:await page.screenshot(),contentType:'image/png'});
 await page.getByRole('button',{name:'Undo edit',exact:true}).click();expect((await snap(page)).graph).toBe(b.graph);await page.getByRole('button',{name:'Redo edit',exact:true}).click();expect((await snap(page)).graph).toBe(after.graph);
 const preReopen=(await snap(page)).rev;const save=page.waitForEvent('download');await page.getByTitle('Save Sketch to JSON').click();const downloaded=await save;const native=await downloaded.path();await page.getByTestId('sketcher-native-file-input').setInputFiles(native);
 await expect.poll(async()=>(await snap(page)).rev,{timeout:90000}).toBeGreaterThan(preReopen);await expect(page.getByText('Model loaded.',{exact:true})).toBeVisible({timeout:90000});expect((await snap(page)).graph).toBe(after.graph);
 await page.getByTestId('sketcher-push-to-3d-simplified').click();
 // The actual held geometry must load without producing a report. The
 // authored-mechanics guard deliberately refuses even manual Run, rather
 // than executing a solver and publishing a NOT_QUALIFIED report.
 const modelBrowser=page.getByRole('complementary',{name:'Model Browser'});
 await expect(modelBrowser.getByRole('button',{name:/Nodes \(4098\)$/})).toBeVisible({timeout:90000});
 await expect(modelBrowser.getByRole('button',{name:/Pipes \(4028\)$/})).toBeVisible();
 const hold=page.getByText('Reviewed authored geometry contains unresolved mechanics. Resolve in Sketcher and resend.',{exact:true});
 await expect(hold).toBeVisible();await expect(page.getByTestId('3d-calc-import-preview')).toBeVisible();
 await expect(modelBrowser.getByRole('button',{name:/Results \(0\)$/})).toBeVisible();
 expect(await page.evaluate(()=>window.useAppStore.getState().activeReportContext??null)).toBeNull();
 await page.getByTestId('3d-simplified-run').click();
 await expect(hold).toBeVisible();await expect(page.getByTestId('3d-calc-import-preview')).toBeVisible();
 await expect(modelBrowser.getByRole('button',{name:/Results \(0\)$/})).toBeVisible();
 expect(await page.evaluate(()=>window.useAppStore.getState().activeReportContext??null)).toBeNull();
 // Independently read actual saved Calc project, including persistent
 // geometry-only evidence; no solver result is manufactured to prove HOLD.
 const calcSave=page.waitForEvent('download');await page.getByTestId('3d-simplified-save-project').click();const savedCalc=JSON.parse(readFileSync(await (await calcSave).path(),'utf8'));
 const calc={status:'HOLD_NO_REPORT',hold:savedCalc.awaitingReview===true,heldLegs:savedCalc.model.segments.filter(m=>m.rawProperties?.componentMechanicsReview==='GEOMETRY_ONLY_UNQUALIFIED').length,diagnostics:savedCalc.importDiagnostics.filter(d=>d.code==='ANALYSIS_AUTHORED_FITTING_REVIEW').length,nodes:Object.keys(savedCalc.model.nodes).length,segments:savedCalc.model.segments.length,manualRunRefused:true};
 expect(calc).toEqual({status:'HOLD_NO_REPORT',hold:true,heldLegs:506,diagnostics:506,nodes:4098,segments:4028,manualRunRefused:true});
 expect(savedCalc.editableSource.document.sourceModel.topologyRepairs).toHaveLength(215);
 await info.attach('source-geometry-calc-hold',{body:await page.screenshot(),contentType:'image/png'});
 console.log('SK15_BROWSER_BATCH '+JSON.stringify({before:{nodes:b.nodeCount,segments:b.segments},after:{nodes:after.nodeCount,segments:after.segments,repairs:after.repairs.length},three:three.repairs,rawPreserved:after.raw===b.raw,exactUndoRedoNative:true,calc}));
});
test('SK15 actual missing reciprocal and view-mode stale preview refusal',async({page},info)=>{
 test.setTimeout(100000);await boot(page);const d={schema:raw.schema,objects:structuredClone(raw.objects.slice(0,8))};delete d.objects[7].attributes.HREF;
 const panel=await load(page,{name:'staged-source-missing-href.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(d))},false);
 const b=await snap(page);await panel.getByLabel('Source topology inventory kind').selectOption('crefs');await panel.getByLabel('Find source topology row').fill('B0-C8');await expect(panel).toContainText('HOLD_MISSING_RECIPROCAL');
 await panel.getByLabel('Source topology inventory kind').selectOption('candidates');await panel.getByLabel('Find source topology row').fill('fitting:B0-C8');await expect(panel.getByRole('checkbox',{name:'Select fitting:B0-C8',exact:true})).toHaveCount(0);
 await panel.getByLabel('Find source topology row').fill('fitting:B4-C2');await panel.getByRole('checkbox',{name:'Select fitting:B4-C2',exact:true}).check();await panel.getByRole('button',{name:'Preview source projection (1)'}).click();await expect(panel.getByTestId('sk15-source-preview')).toBeVisible();
 await page.getByTestId('sketcher-mode-view').click();await expect(panel.getByRole('button',{name:'Apply reviewed source projection'})).toBeDisabled();expect((await snap(page)).graph).toBe(b.graph);
 await page.getByTestId('sketcher-mode-edit').click();await panel.getByRole('button',{name:'Apply reviewed source projection'}).click();await expect(panel.getByRole('status')).toContainText('Stale or invalid');expect((await snap(page)).graph).toBe(b.graph);
 await info.attach('missing-reciprocal-stale-refusal',{body:await page.screenshot(),contentType:'image/png'});console.log('SK15_BROWSER_REFUSAL '+JSON.stringify({missingReciprocal:'B0-C8',stalePreview:true,unchanged:true}));
});

// Existing journeys explicitly authorize their intended model replacements; SK18 tests cancellation separately.
test.beforeEach(async({page})=>{page.on('dialog',d=>/^Replace (current Sketcher model|without browser backup)\?/.test(d.message())?d.accept():d.dismiss());});

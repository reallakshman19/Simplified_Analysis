import {test,expect} from '@playwright/test';import {openApp,openSketcher} from './helpers/appNavigation.js';import {enableE2EMode} from './helpers/sketcherActions.js';
const fixture={version:1,nodes:{A:{type:'free',pos:[0,0,0]},B:{type:'free',pos:[1000,0,0]},C:{type:'free',pos:[2000,0,0]}},segments:[{id:'P',startNode:'A',endNode:'B',properties:{type:'PIPE',lineId:'L1',operating:{designPressure_barg:0}}},{id:'Q',startNode:'B',endNode:'C',properties:{type:'PIPE',lineId:'L1'}}]};
const read=p=>p.evaluate(()=>{const s=window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__.getState();return {segments:s.segments,selected:s.selectedSegmentId};});
test('Engineering Table line fill preview preserves explicit zero and one undo restores both members',async({page},info)=>{
 await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await openApp(page);await openSketcher(page);
 await page.getByTestId('sketcher-native-file-input').setInputFiles({name:'engineering.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(fixture))});await expect(page.getByTestId('sketcher-view-hud')).toContainText('3 nodes / 2 segments');
 const before=await read(page);await page.getByTestId('sketcher-engineering-table-toggle').click();const table=page.getByTestId('engineering-table');await expect(table).toBeVisible();await table.getByTestId('engineering-row-P').getByRole('button',{name:'P',exact:true}).click();expect((await read(page)).selected).toBe('P');
 await table.getByLabel('Engineering table kind').selectOption('lines');await table.getByLabel('Check L1').check();await table.getByText('Stage checked member / line properties').click();await table.getByLabel('Stage Pressure bar(g)',{exact:true}).check();await table.getByLabel('Pressure bar(g)',{exact:true}).fill('12');await table.getByRole('button',{name:'Preview batch'}).click();await expect(table.getByTestId('engineering-batch-preview')).toContainText('Q');expect((await read(page)).segments).toEqual(before.segments);
 await table.getByRole('button',{name:'Apply reviewed batch'}).click();const a=await read(page);expect(a.segments[0].properties.operating.designPressure_barg).toBe(0);expect(a.segments[1].properties.operating.designPressure_barg).toBe(12);await info.attach('engineering-table',{body:await page.screenshot(),contentType:'image/png'});
 await page.getByRole('button',{name:'Undo edit'}).click();expect((await read(page)).segments).toEqual(before.segments);
});

test('SM07 indexed pages, exact focus and hidden checked rows retain original atomic selection',async({page})=>{
 await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await openApp(page);await openSketcher(page);
 const f={version:1,nodes:Object.fromEntries(Array.from({length:46},(_,i)=>['N'+i,{type:'free',pos:[i*100,0,0]}])),segments:Array.from({length:45},(_,i)=>({id:'S'+(i+1),startNode:'N'+i,endNode:'N'+(i+1),properties:{type:'PIPE',lineId:'L1',...(i===0?{operating:{designPressure_barg:0}}:{})}}))};
 await page.getByTestId('sketcher-native-file-input').setInputFiles({name:'engineering-pages.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(f))});
 await expect(page.getByTestId('sketcher-view-hud')).toContainText('46 nodes / 45 segments');const before=await read(page);
 await page.getByTestId('sketcher-engineering-table-toggle').click();const t=page.getByTestId('engineering-table'),rows=t.locator('[data-testid^="engineering-row-"]');
 await expect(rows).toHaveCount(20);await expect(t.getByTestId('engineering-row-S1')).toBeVisible();
 await t.getByLabel('Check S1',{exact:true}).check();await t.getByRole('button',{name:'Next',exact:true}).click();await expect(rows).toHaveCount(20);await expect(t.getByTestId('engineering-row-S21')).toBeVisible();
 await t.getByRole('button',{name:'Next',exact:true}).click();await expect(rows).toHaveCount(5);
 await t.getByLabel('Check S45',{exact:true}).check();await t.getByTestId('engineering-row-S45').getByRole('button',{name:'S45',exact:true}).click();expect((await read(page)).selected).toBe('S45');
 await t.getByLabel('Filter engineering rows').fill('S45');await expect(rows).toHaveCount(1);await expect(t).toContainText('2 checked (includes hidden rows)');
 await t.getByText('Stage checked member / line properties').click();await t.getByLabel('Stage Pressure bar(g)',{exact:true}).check();await t.getByLabel('Pressure bar(g)',{exact:true}).fill('9');
 await t.getByRole('button',{name:'Preview batch'}).click();await expect(t.getByTestId('engineering-batch-preview')).toContainText('S45');expect((await read(page)).segments).toEqual(before.segments);
 await t.getByRole('button',{name:'Apply reviewed batch'}).click();const after=await read(page);expect(after.segments[0].properties.operating.designPressure_barg).toBe(0);expect(after.segments.at(-1).properties.operating.designPressure_barg).toBe(9);
 await page.getByRole('button',{name:'Undo edit'}).click();expect((await read(page)).segments).toEqual(before.segments);
});

test('SM07A/B exact WT01 section, source corrosion and support evidence stay read-only and distinct from Calc screening',async({page})=>{
 await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await openApp(page);await openSketcher(page);
 await page.getByTestId('sketcher-source-import').setInputFiles('tests/fixtures/uxml/editor-wt01-c2.uxml');
 await expect(page.getByTestId('sketcher-view-hud')).toContainText('35 nodes / 34 segments');
 const before=await read(page);
 await page.getByTestId('sketcher-engineering-table-toggle').click();const t=page.getByTestId('engineering-table');
 await t.getByLabel('Engineering member sheet').selectOption('sections');
 const m=before.segments[0].id;await t.getByLabel('Filter engineering rows').fill(m);
 const r=t.getByTestId('engineering-row-'+m);await expect(r.locator('[data-evidence-field="OD mm"]')).toHaveText('219.1');await expect(r.locator('[data-evidence-field="Nominal wall mm"]')).toHaveText('8.18');
 await expect(r.locator('[data-evidence-field="Source pipeline"]')).toHaveText('WT01-A');await expect(r.locator('input[type="number"]')).toHaveCount(0);
 await t.getByLabel('Engineering member sheet').selectOption('wall & mass');await expect(r.locator('[data-evidence-field="Source corrosion mm"]')).toContainText('1.5');await expect(r.locator('[data-evidence-field="Calc corrosion / mill / effective wall"]')).toContainText('Unbound here');
 await t.getByLabel('Engineering table kind').selectOption('supports');await t.getByLabel('Filter engineering rows').fill('S-05');
 const g=t.getByTestId('engineering-row-U22');await expect(g.locator('[data-evidence-field="Source / authored law rows (read-only)"]')).toContainText('REST');await expect(g.locator('[data-evidence-field="Source / authored law rows (read-only)"]')).toContainText('GUIDE / PIPE / LATERAL / Two-way · gap 3 mm');
 await t.getByLabel('Filter engineering rows').fill('S-06');const spring=t.getByTestId('engineering-row-U24');
 await expect(spring.locator('[data-evidence-field="Working spring rate N/mm / preload N"]')).toHaveText('— / —');
 expect((await read(page)).segments).toEqual(before.segments);
 await page.getByTestId('sketcher-push-to-3d-simplified').click();
 await expect(page.getByTestId('3d-calc-import-preview')).toBeVisible();
 const geometry=page.getByTestId('3d-simplified-geometry-table');await geometry.locator('summary').first().click();
 await geometry.getByTestId('3d-simplified-geometry-view-pieces').click();await geometry.getByTestId('3d-geometry-wall-columns').check();
 await expect(geometry.getByTestId('3d-geometry-wall-note')).toContainText('Not the PCD case');
 await expect(geometry.getByTestId('3d-simplified-geometry-piece-'+m).locator('[data-wall-evidence="Source corrosion (mm)"]')).toHaveText('1.500');
});

test('SM07C exact linked issue, keyboard range, reviewed fill, Cancel, stale refusal and atomic undo',async({page})=>{
 await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await openApp(page);await openSketcher(page);
 const f={...fixture,nodes:{...fixture.nodes,D:{type:'free',pos:[3000,0,0]}},segments:[...fixture.segments,{id:'R',startNode:'C',endNode:'D',properties:{type:'PIPE',lineId:'L1'}}]};
 await page.getByTestId('sketcher-native-file-input').setInputFiles({name:'staging.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(f))});
 await expect(page.getByTestId('sketcher-view-hud')).toContainText('4 nodes / 3 segments');const before=await read(page);
 await page.getByTestId('sketcher-engineering-table-toggle').click();const t=page.getByTestId('engineering-table');
 const check=id=>t.getByLabel('Check '+id,{exact:true});
 await check('P').check();await check('R').focus();await page.keyboard.press('Shift+Space');
 for(const id of ['P','Q','R'])await expect(check(id)).toBeChecked();
 // Independent pointer-range path: Chromium's native checkbox change must
 // not double-toggle when Shift is held; both include and exclude are exact.
 await t.getByRole('button',{name:'Clear checked'}).click();await check('P').check();
 await check('R').click({modifiers:['Shift']});for(const id of ['P','Q','R'])await expect(check(id)).toBeChecked();
 await check('P').click({modifiers:['Shift']});for(const id of ['P','Q','R'])await expect(check(id)).not.toBeChecked();
 await check('P').check();await check('R').focus();await page.keyboard.press('Shift+Space');
 for(const id of ['P','Q','R'])await expect(check(id)).toBeChecked();
 await t.getByText('Stage checked member / line properties').click();await t.getByLabel('Stage Pressure bar(g)',{exact:true}).check();await t.getByLabel('Pressure bar(g)',{exact:true}).fill('-5');
 await t.getByRole('button',{name:'Preview batch'}).click();
 const ledger=t.getByTestId('engineering-batch-preview'),q=ledger.locator('[data-review-entity="Q"][data-review-field="pressure_barg"]');
 await expect(q).toContainText('invalid pressure_barg');await q.getByRole('button',{name:'Q',exact:true}).click();expect((await read(page)).selected).toBe('Q');
 await q.getByRole('button',{name:'Pressure bar(g)',exact:true}).click();await expect(t.getByLabel('Stage Pressure bar(g)',{exact:true})).toBeFocused();
 await expect(t.getByRole('button',{name:'Apply reviewed batch'})).toHaveCount(0);
 await t.getByLabel('Pressure bar(g)',{exact:true}).fill('12');await t.getByRole('button',{name:'Preview batch'}).click();await expect(ledger).toContainText('2 changed · 1 preserved');
 await t.getByRole('button',{name:'Cancel preview'}).click();await expect(ledger).toHaveCount(0);expect((await read(page)).segments).toEqual(before.segments);
 await t.getByRole('button',{name:'Preview batch'}).click();await page.evaluate(()=>window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__.getState().cancelActiveOperation());
 await expect(ledger).toContainText('STALE');await expect(t.getByRole('button',{name:'Apply reviewed batch'})).toBeDisabled();expect((await read(page)).segments).toEqual(before.segments);
 await t.getByRole('button',{name:'Preview batch'}).click();await t.getByRole('button',{name:'Apply reviewed batch'}).click();
 const after=await read(page);expect(after.segments.map(m=>m.properties.operating.designPressure_barg)).toEqual([0,12,12]);
 await page.getByRole('button',{name:'Undo edit'}).click();expect((await read(page)).segments).toEqual(before.segments);
});

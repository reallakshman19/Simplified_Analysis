import {test,expect} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {openApp,openSketcher} from './helpers/appNavigation.js';
import {enableE2EMode} from './helpers/sketcherActions.js';
const props={type:'PIPE',bore:100,od_mm:114.3,wall_mm:6.02,schedule:'STD',material:'A106-B'};
const fixture={version:1,projectFrame:{upAxis:'Z',lengthUnit:'mm'},nodes:{A:{pos:[0,0,0],type:'anchor'},B:{pos:[3000,0,0],type:'free'},C:{pos:[6000,0,0],type:'anchor'}},segments:[{id:'P',startNode:'A',endNode:'B',properties:{...props,lineId:'L1',operating:{designTemperature_C:77,designPressure_barg:0},sourceProcess:{format:'UXML',temperature_C:128,pressure_MPa:1.25}}},{id:'Q',startNode:'B',endNode:'C',properties:{...props,lineId:'L2'}}],sourceModel:null};
const read=page=>page.evaluate(()=>{const s=window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__.getState();return {profile:s.sketchCaseProfile,nodes:s.nodes,segments:s.segments,source:s.sourceModel,rev:s.modelRevision,past:s.history.past.length,selected:s.selectedItems};});
async function boot(page,data=fixture){
 await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await openApp(page);await openSketcher(page);
 if(data)await native(page,data);
 await page.getByTestId('sketcher-engineering-table-toggle').click();const table=page.getByTestId('engineering-table');await expect(table).toBeVisible();return table;
}
async function native(page,data){await page.getByTestId('sketcher-native-file-input').setInputFiles({name:'sk16.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});await expect(page.getByTestId('sketcher-view-hud')).toContainText('3 nodes / 2 segments');}
async function draft(table){
 await table.getByLabel('Installation °C',{exact:true}).fill('30');
 await table.getByLabel('Operating °C',{exact:true}).fill('10');
 await table.getByLabel('Pressure bar(g)',{exact:true}).fill('12');
 await table.getByLabel('Enable OCC',{exact:true}).check();
 await table.getByLabel('GX (g)',{exact:true}).fill('-0.25');
 await table.getByLabel('GZ (g)',{exact:true}).fill('0.4');
 await table.getByLabel('Case elbow representation').selectOption('CHORDS');
 await table.getByLabel('Include friction',{exact:true}).uncheck();
}
const selectCase=t=>t.getByLabel('Engineering table kind').selectOption('cases/settings');
const undo=p=>p.getByRole('button',{name:'Undo edit',exact:true}).click(),redo=p=>p.getByRole('button',{name:'Redo edit',exact:true}).click();
test('SK16 actual reviewed case profile, signed cooling, native reopen and actual Calc handoff',async({page},info)=>{
 const table=await boot(page);await selectCase(table);const before=await read(page);await draft(table);await table.getByRole('button',{name:'Preview case settings'}).click();
 await expect(table.getByTestId('case-profile-preview')).toContainText('"pressure_barg":12');expect((await read(page)).profile).toBeNull();
 await table.getByRole('button',{name:'Apply reviewed case settings'}).click();const applied=await read(page);expect(applied.profile).toEqual({install_C:30,operating_C:10,pressure_barg:12,useMemberProcess:false,occasional:true,gx:-.25,gy:0,gz:.4,elbows:'CHORDS',includeFriction:false});expect(applied.past).toBe(before.past+1);
 await expect(table.getByText('OCC',{exact:true})).toBeVisible();await info.attach('case-review',{body:await page.screenshot(),contentType:'image/png'});
 await undo(page);expect((await read(page)).profile).toBeNull();await redo(page);expect((await read(page)).profile).toEqual(applied.profile);
 const save=page.waitForEvent('download');await page.getByTitle('Save Sketch to JSON').click();const file=await(await save).path();const doc=JSON.parse(readFileSync(file,'utf8'));expect(doc.sketchCaseProfile).toEqual(applied.profile);
 const revision=(await read(page)).rev;await page.getByTestId('sketcher-native-file-input').setInputFiles(file);await expect.poll(async()=>(await read(page)).rev).toBeGreaterThan(revision);expect((await read(page)).profile).toEqual(applied.profile);
 await page.getByTestId('sketcher-push-to-3d-simplified').click();await expect(page.getByTestId('3d-simplified-analysis-tab')).toBeVisible();
 const calcSave=page.waitForEvent('download');await page.getByTestId('3d-simplified-save-project').click();const calc=JSON.parse(readFileSync(await(await calcSave).path(),'utf8'));
 expect(calc.params.installTemp_F).toBe(86);expect(calc.params.designTemp_F).toBe(50);expect(calc.params.deltaT_F).toBe(-36);expect(calc.loadCases.pressure).toEqual({value:12,unit:'barg'});expect(calc.loadCases.occasional).toEqual({enabled:true,gx:-.25,gy:0,gz:.4});expect(calc.loadCases.elbows).toBe('CHORDS');expect(calc.loadCases.includeFriction).toBe(false);expect(calc.editableSource.document.sketchCaseProfile).toEqual(applied.profile);
 console.log('SK16_BROWSER_CASE '+JSON.stringify({previewNoEdit:true,oneUndo:true,restore:true,calc:{params:[86,50,-36],pressure:12,occ:calc.loadCases.occasional,elbows:'CHORDS',friction:false}}));
});
test('SK16 actual source vs working vs effective values, exact group edits and source lock',async({page},info)=>{
 const withSource=structuredClone(fixture);withSource.segments[0].properties.sourceBranchId='B1';withSource.sketchCaseProfile={install_C:30,operating_C:10,pressure_barg:12,useMemberProcess:true,occasional:false,gx:0,gy:0,gz:0,elbows:'ARCS',includeFriction:true};
 const table=await boot(page,withSource);const before=await read(page);const p=table.getByTestId('engineering-row-P'),q=table.getByTestId('engineering-row-Q');
 await expect(p).toContainText('128 / 12.5 · PCD source member');await expect(q).toContainText('HOLD · missing qualified UXML T/P');
 await table.getByLabel('Engineering table kind').selectOption('sections');await expect(table.getByText('2 members',{exact:true})).toBeVisible();await table.getByRole('button',{name:'Check filtered'}).click();
 await table.getByText('Stage checked member / line properties').click();await table.getByLabel('Stage Temperature °C',{exact:true}).check();await table.getByLabel('Temperature °C',{exact:true}).fill('90');await table.getByLabel('Engineering batch mode').selectOption('overwrite');await table.getByRole('button',{name:'Preview batch'}).click();
 await expect(table.getByTestId('engineering-batch-preview')).toContainText('P');await expect(table.getByTestId('engineering-batch-preview')).toContainText('Q');expect((await read(page)).segments).toEqual(before.segments);
 await table.getByRole('button',{name:'Apply reviewed batch'}).click();const after=await read(page);expect(after.segments.map(s=>s.properties.operating.designTemperature_C)).toEqual([90,90]);expect(after.segments[0].properties.sourceProcess).toEqual(before.segments[0].properties.sourceProcess);
 await undo(page);expect((await read(page)).segments).toEqual(before.segments);await redo(page);expect((await read(page)).segments).toEqual(after.segments);
 // Current section is source-owned; source lock refuses entire batch.
 await table.getByRole('button',{name:'Check filtered'}).click();await table.getByLabel('Stage Temperature °C',{exact:true}).uncheck();await table.getByLabel('Stage Schedule',{exact:true}).check();await table.getByLabel('Schedule',{exact:true}).fill('XS');await table.getByRole('button',{name:'Preview batch'}).click();await expect(table.getByRole('status')).toContainText('source-owned');expect((await read(page)).segments).toEqual(after.segments);
 await table.getByLabel('Engineering table kind').selectOption('members');await expect(p).toContainText('128 / 12.5 · PCD source member');await info.attach('working-source-effective',{body:await page.screenshot(),contentType:'image/png'});
 await p.getByRole('button',{name:'P',exact:true}).click();await table.getByLabel('Selected scope',{exact:true}).check();await table.getByRole('button',{name:'Check filtered'}).click();
 const details=table.getByText('Stage checked member / line properties');if(!await table.getByLabel('Engineering batch source').isVisible())await details.click();
 await table.getByLabel('Engineering batch source').selectOption('file');await table.getByRole('button',{name:'Preview batch'}).click();await expect(table.getByTestId('engineering-batch-preview')).toContainText('P');await expect(table.getByTestId('engineering-batch-preview')).not.toContainText('Q');
 await table.getByRole('button',{name:'Apply reviewed batch'}).click();const f=await read(page);expect(f.segments[0].properties.operating.designTemperature_C).toBe(128);expect(f.segments[0].properties.operating.designPressure_barg).toBe(12.5);expect(f.segments[1]).toEqual(after.segments[1]);
 // Mixed invalid manual edit must not partially apply.
 await table.getByLabel('Engineering batch source').selectOption('manual');await table.getByLabel('Stage Schedule',{exact:true}).uncheck();await table.getByLabel('Stage Pressure bar(g)',{exact:true}).check();await table.getByLabel('Pressure bar(g)',{exact:true}).fill('-2');await table.getByRole('button',{name:'Preview batch'}).click();await expect(table.getByRole('status')).toContainText('invalid pressure_barg');expect((await read(page)).segments).toEqual(f.segments);
 console.log('SK16_BROWSER_GROUP '+JSON.stringify({sectionMembers:2,changed:[90,90],sourceUnchanged:true,holdMissing:true,sourceLock:true,undoRedo:true,selectedFile:{temperature_C:128,pressure_barg:12.5,otherUnchanged:true},invalidManualRefused:true}));
});
test('SK16 actual source support compound refusal and reviewed bulk accept/leave',async({page},info)=>{
 const table=await boot(page,null);const commands=page.getByRole('button',{name:'Commands',exact:true});if(await commands.getAttribute('aria-pressed')!=='true')await commands.click();await page.getByTestId('sketcher-source-import').setInputFiles('tests/fixtures/uxml/lfea-bm1-drawing.uxml');await expect(page.getByTestId('sketcher-import-summary')).toContainText('Imported 15 UXML pieces',{timeout:60000});
 await table.getByLabel('Engineering table kind').selectOption('support review');await table.getByLabel('Filter engineering rows').fill('S90');
 const before=await read(page);expect(before.source.schema).toBe('uxml-source/v1');expect(before.source.records).toHaveLength(27);expect(before.source.rawText).toBe(readFileSync('tests/fixtures/uxml/lfea-bm1-drawing.uxml','utf8'));expect(Object.keys(before.nodes)).toHaveLength(16);expect(before.segments).toHaveLength(15);await table.getByRole('checkbox',{name:'Check ["S90",0]',exact:true}).check();await table.getByRole('button',{name:'Preview support review'}).click();await expect(table.getByRole('status')).toContainText('compound');expect((await read(page)).source).toEqual(before.source);
 await table.getByRole('checkbox',{name:'Check ["S90",1]',exact:true}).check();await table.getByRole('button',{name:'Preview support review'}).click();await expect(table.locator('p[role="status"]')).toHaveText('2 source decisions staged; no edits yet.');const ledger=table.getByTestId('engineering-batch-preview'),decisions=ledger.locator('[data-review-field="source support law"]');await expect(decisions).toHaveCount(2);
 for(const i of [0,1]){const row=decisions.nth(i);await expect(row).toHaveAttribute('data-review-entity',JSON.stringify(['S90',i]));await expect(row).toHaveAttribute('data-source-record','S90');await expect(row).toHaveAttribute('data-source-row',String(i));await expect(row).toHaveAttribute('data-review-action','accept');await expect(row.getByRole('button',{name:'S90 · row '+(i+1),exact:true})).toBeVisible();await expect(row).toContainText('pending → accept');}expect((await read(page)).source).toEqual(before.source);
 await table.getByRole('button',{name:'Apply reviewed supports'}).click();const a=await read(page);expect(Object.values(a.source.supportMapping.decisions).map(d=>d.action)).toEqual(['accept','accept']);expect(a.source.records).toEqual(before.source.records);expect(a.nodes).toEqual(before.nodes);
 await undo(page);expect((await read(page)).source).toEqual(before.source);await redo(page);expect((await read(page)).source).toEqual(a.source);
 await table.getByLabel('Filter engineering rows').fill('S80');await table.getByRole('button',{name:'Check filtered'}).click();await table.getByLabel('Bulk support review action').selectOption('leave');await table.getByRole('button',{name:'Preview support review'}).click();await expect(table.locator('p[role="status"]')).toHaveText('1 source decisions staged; no edits yet.');await expect(decisions).toHaveCount(1);const left=decisions.first();await expect(left).toHaveAttribute('data-review-entity',JSON.stringify(['S80',0]));await expect(left).toHaveAttribute('data-source-record','S80');await expect(left).toHaveAttribute('data-source-row','0');await expect(left).toHaveAttribute('data-review-action','leave');await expect(left.getByRole('button',{name:'S80 · row 1',exact:true})).toBeVisible();await expect(left).toContainText('pending → leave');expect((await read(page)).source).toEqual(a.source);await table.getByRole('button',{name:'Apply reviewed supports'}).click();const b=await read(page);expect(b.source.supportMapping.decisions['["S80",0]'].action).toBe('leave');expect(b.source.records).toEqual(before.source.records);
 await info.attach('bulk-source-support',{body:await page.screenshot(),contentType:'image/png'});
 console.log('SK16_BROWSER_SUPPORT '+JSON.stringify({partialRefused:true,accepted:2,left:1,rawUnchanged:true,undoRedo:true}));
});
test('SK16 actual invalid values, view mode and stale case preview cannot apply',async({page},info)=>{
 const table=await boot(page);await selectCase(table);await draft(table);await table.getByLabel('Pressure bar(g)',{exact:true}).fill('-1');await table.getByRole('button',{name:'Preview case settings'}).click();await expect(table.getByRole('status')).toContainText('Invalid gauge pressure');expect((await read(page)).profile).toBeNull();
 await table.getByLabel('Pressure bar(g)',{exact:true}).fill('0');await table.getByRole('button',{name:'Preview case settings'}).click();await expect(table.getByTestId('case-profile-preview')).toBeVisible();await page.getByTestId('sketcher-mode-view').click();await expect(table.getByRole('button',{name:'Apply reviewed case settings'})).toHaveCount(0);await page.getByTestId('sketcher-mode-edit').click();await table.getByRole('button',{name:'Apply reviewed case settings'}).click();await expect(table.getByRole('status')).toContainText('Stale preview');expect((await read(page)).profile).toBeNull();
 await table.getByRole('button',{name:'Preview case settings'}).click();await table.getByRole('button',{name:'Apply reviewed case settings'}).click();expect((await read(page)).profile.pressure_barg).toBe(0);
 await info.attach('case-zero-valid',{body:await page.screenshot(),contentType:'image/png'});console.log('SK16_BROWSER_REFUSAL '+JSON.stringify({invalidRefused:true,viewProtected:true,staleRefused:true,zeroPreserved:true}));
});
test('SK16 actual fill down from exact selected working member, zero and source provenance',async({page},info)=>{
 const table=await boot(page);const b=await read(page);await table.getByTestId('engineering-row-P').getByRole('button',{name:'P',exact:true}).click();await table.getByLabel('Check Q',{exact:true}).check();await table.getByText('Stage checked member / line properties').click();
 await table.getByLabel('Engineering batch source').selectOption('row');await table.getByRole('button',{name:'Use selected member'}).click();await expect(table.getByLabel('Working source member ID')).toHaveValue('P');
 await table.getByLabel('Stage Temperature °C',{exact:true}).check();await table.getByLabel('Stage Pressure bar(g)',{exact:true}).check();await table.getByRole('button',{name:'Preview batch'}).click();await expect(table.getByTestId('engineering-batch-preview')).toContainText('Q');expect((await read(page)).segments).toEqual(b.segments);
 await table.getByRole('button',{name:'Apply reviewed batch'}).click();const a=await read(page);expect(a.segments[1].properties.operating).toEqual({designTemperature_C:77,designPressure_barg:0});expect(a.segments[1].properties.engineeringTableProvenance.pressure_barg.sourceMemberId).toBe('P');expect(a.segments[0]).toEqual(b.segments[0]);await undo(page);expect((await read(page)).segments).toEqual(b.segments);
 await info.attach('working-row-fill-down',{body:await page.screenshot(),contentType:'image/png'});console.log('SK16_BROWSER_FILL '+JSON.stringify({from:'P',to:'Q',temperature_C:77,pressure_barg:0,sourceUnchanged:true,undo:true}));
});

// Existing journeys explicitly authorize their intended model replacements; SK18 tests cancellation separately.
test.beforeEach(async({page})=>{page.on('dialog',d=>/^Replace (current Sketcher model|without browser backup)\?/.test(d.message())?d.accept():d.dismiss());});

test('original process painter picks committed donor, reference fields and working values staged separately, exact target warning and Undo',async({page})=>{
 const data=structuredClone(fixture);Object.assign(data.segments[0].properties.sourceProcess,{temperatureInstall_C:20,externalPressure_MPa:.2,pressureAxialBasis:'CLOSED_END_EXTENSION',corrosion_mm:2});data.segments[1].properties.manualLocks={};const t=await boot(page,data),before=await read(page);
 await t.getByTestId('engineering-row-P').getByRole('button',{name:'P',exact:true}).click();await t.getByLabel('Check Q',{exact:true}).check();await t.getByText('Stage checked member / line properties').click();await t.getByLabel('Engineering batch source').selectOption('paint');
 await t.getByRole('button',{name:'Pick selected process donor'}).click();await expect(t.getByTestId('process-painter-donor')).toContainText('From P');await t.getByLabel('Engineering batch mode').selectOption('overwrite');
 await t.getByRole('button',{name:'Preview batch'}).click();const ledger=t.getByTestId('engineering-batch-preview');await expect(ledger.locator('[data-review-entity="Q"][data-review-field="externalPressure_MPa"]')).toContainText('reference only, not solver input');expect((await read(page)).segments).toEqual(before.segments);
 await t.getByRole('button',{name:'Apply reviewed batch'}).click();const after=await read(page);expect(after.segments[0]).toEqual(before.segments[0]);expect(after.segments[1].properties.operating).toEqual({designTemperature_C:77,designPressure_barg:0});expect(after.segments[1].properties.processPaintReview.reference).toMatchObject({installation_C:20,externalPressure_MPa:.2,axialBasis:'CLOSED_END_EXTENSION',corrosion_mm:2});expect(after.segments[1].properties.sourceProcess).toBeUndefined();expect(after.nodes).toEqual(before.nodes);
 await expect(t.getByTestId('process-paint-reference-Q')).toContainText('Donor reference · not solver/code authority');
 await undo(page);expect((await read(page)).segments).toEqual(before.segments);
});

test('ISO Draw group fill exact line, preserved working zero and source, preview/cancel and atomic Undo',async({page},info)=>{
 const data=structuredClone(fixture);
 data.segments[0].properties={...data.segments[0].properties,lineId:'BULK-A'};
 data.segments[1].properties={...data.segments[1].properties,lineId:'BULK-A'};
 const t=await boot(page,data),before=await read(page);await selectCase(t);
 const group=t.getByTestId('group-process-fill');await group.locator('summary').click();
 await group.getByLabel('Bulk process group').selectOption(JSON.stringify(['line','BULK-A']));
 await group.getByLabel('Group Operating °C').fill('100');await group.getByLabel('Group Pressure bar(g)').fill('15');
 await group.getByRole('button',{name:'Preview group blank fill'}).click();await expect(group.getByRole('status')).toContainText('2 changes');
 await expect(group.getByTestId('group-process-ledger')).toContainText('Existing working value retained. (0)');
 expect((await read(page)).segments).toEqual(before.segments);
 await group.getByRole('button',{name:'Cancel group preview'}).click();expect((await read(page)).segments).toEqual(before.segments);
 await group.getByRole('button',{name:'Preview group blank fill'}).click();await group.getByRole('button',{name:'Apply group fill'}).click();
 const after=await read(page);expect(after.segments[0]).toEqual(before.segments[0]);expect(after.segments[1].properties.operating).toEqual({designTemperature_C:100,designPressure_barg:15});
 expect(after.segments[1].properties.engineeringTableProvenance.temperature_C.basis).toBe('REVIEWED_GROUP_BLANK_FILL');expect(after.profile).toEqual(before.profile);expect(after.nodes).toEqual(before.nodes);expect(after.past).toBe(before.past+1);
 await undo(page);expect((await read(page)).segments).toEqual(before.segments);await info.attach('group-process-review',{body:await page.screenshot(),contentType:'image/png'});
});

test('identical source restraint groups check full stations, preserve unknown contact fields and one Undo',async({page},info)=>{
 const t=await boot(page,null);const commands=page.getByRole('button',{name:'Commands',exact:true});if(await commands.getAttribute('aria-pressed')!=='true')await commands.click();
 await page.getByTestId('sketcher-source-import').setInputFiles('tests/fixtures/uxml/lfea-bm1-drawing.uxml');await expect(page.getByTestId('sketcher-import-summary')).toContainText('Imported 15 UXML pieces',{timeout:60000});await t.getByLabel('Engineering table kind').selectOption('support review');
 const before=await read(page),select=t.getByLabel('Identical source restraint group');const anchor=await select.locator('option').filter({hasText:'ANCHOR · 2 stations'}).getAttribute('value');await select.selectOption(anchor);
 await expect(t.getByRole('button',{name:'Check exact group'})).toBeEnabled();await t.getByRole('button',{name:'Check exact group'}).click();await t.getByRole('button',{name:'Preview support review'}).click();await expect(t.getByTestId('engineering-batch-preview').locator('[data-source-record="S10"]')).toHaveCount(1);await expect(t.getByTestId('engineering-batch-preview').locator('[data-source-record="S150"]')).toHaveCount(1);expect((await read(page)).source).toEqual(before.source);
 await t.getByRole('button',{name:'Apply reviewed supports'}).click();expect(Object.values((await read(page)).source.supportMapping.decisions)).toHaveLength(2);await undo(page);expect((await read(page)).source).toEqual(before.source);
 const held=await select.locator('option').filter({hasText:'REST · 2 stations · gap unknown/μ 0.3'}).getAttribute('value');await select.selectOption(held);await expect(t.getByTestId('source-restraint-group-basis')).toContainText('unknown is not zero');await expect(t.getByRole('button',{name:'Check exact group'})).toBeDisabled();await info.attach('source-restraint-group-hold',{body:await page.screenshot(),contentType:'image/png'});
});

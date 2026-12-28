import {test,expect} from '@playwright/test';import {openApp,openSketcher} from './helpers/appNavigation.js';import {enableE2EMode} from './helpers/sketcherActions.js';
const p={type:'PIPE',od_mm:114.3,wall_mm:6.02,material:'A106-B',bore:100,operating:{designTemperature_C:100,designPressure_barg:1}},fixture={version:1,projectFrame:{upAxis:'Z',lengthUnit:'mm'},nodes:{A:{pos:[0,0,0],type:'anchor'},B:{pos:[3000,0,0],type:'free'},C:{pos:[3000,3000,0],type:'anchor'}},segments:[{id:'P',startNode:'A',endNode:'B',properties:p},{id:'Q',startNode:'B',endNode:'C',properties:p}],sourceModel:null};
test('real readiness input handoff, result-to-node navigation and stale refusal on XYZ edit',async({page},info)=>{
 await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await openApp(page);await openSketcher(page);
 await page.getByTestId('sketcher-native-file-input').setInputFiles({name:'readiness.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(fixture))});await expect(page.getByTestId('sketcher-view-hud')).toContainText('3 nodes / 2 segments');
 await page.getByTestId('sketcher-readiness-toggle').click();let tray=page.getByTestId('sketch-readiness-tray');await expect(tray).toContainText('GEOMETRY_READY · REVIEW');await expect(tray).toContainText('FITTING_CORNER_REVIEW');await tray.getByRole('button',{name:'Send reviewed input to 3D Calc'}).click();await expect(page.getByTestId('3d-simplified-analysis-tab')).toBeVisible();
 await page.getByTestId('nav-tab-sketcher').click();if(await page.getByTestId('sketcher-readiness-toggle').getAttribute('aria-pressed')!=='true')await page.getByTestId('sketcher-readiness-toggle').click();
 tray=page.getByTestId('sketch-readiness-tray');await tray.getByRole('button',{name:'Mapped results (5)'}).click();await expect(tray).toContainText('CURRENT_METHOD_RESULTS');await tray.getByRole('button',{name:'B',exact:true}).click();await tray.getByLabel('Canvas method-result labels').check();await info.attach('current-results',{body:await page.screenshot(),contentType:'image/png'});
 await page.getByLabel('Node X coordinate mm').fill('3100');await page.getByRole('button',{name:'Apply XYZ'}).click();await expect(tray).toContainText('STALE_OR_HELD');await expect(tray.getByRole('button',{name:'Mapped results (0)'})).toBeVisible();
});

test('SM08 typed issue scope and owner links preserve HOLD and existing model',async({page})=>{
 await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await openApp(page);await openSketcher(page);
 const incomplete={...fixture,segments:[{...fixture.segments[0],properties:{type:'PIPE'}},fixture.segments[1]]};
 await page.getByTestId('sketcher-native-file-input').setInputFiles({name:'issue-inventory.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(incomplete))});
 await expect(page.getByTestId('sketcher-view-hud')).toContainText('3 nodes / 2 segments');
 const model=()=>page.evaluate(()=>{const s=window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__.getState();return {nodes:s.nodes,segments:s.segments,revision:s.modelRevision};});
 const before=await model();await page.getByTestId('sketcher-readiness-toggle').click();
 const tray=page.getByTestId('sketch-readiness-tray');await expect(tray.getByTestId('sketch-model-readiness')).toContainText('HOLD');
 await tray.getByLabel('Readiness issue severity').selectOption('BLOCK');
 await tray.getByRole('button',{name:'Sketcher Engineering Table · od_mm / wall_mm',exact:true}).click();
 const row=page.getByTestId('engineering-row-P');await expect(row.locator('[data-issue-highlight="true"]')).toHaveCount(2);
 expect(await model()).toEqual(before);
 await tray.getByRole('button',{name:'Send geometry preview (HOLD)'}).click();await expect(page.getByTestId('3d-calc-import-preview')).toBeVisible();
 await page.getByRole('button',{name:'Error Check',exact:true}).click();const panel=page.getByTestId('3d-calc-error-check-panel');
 await expect(panel.getByTestId('calc-typed-issue-totals')).toContainText('BLOCK');
 await panel.getByLabel('Issue authority severity').selectOption('BLOCK');
 await expect(panel.getByTestId('3d-calc-error-check-counts')).toBeVisible();
});

test('SM08B reviewed Bulk Fix candidate, exact topology diff, cancel and stale guard, one Undo',async({page})=>{
 await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await openApp(page);await openSketcher(page);
 const m={version:1,nodes:{A:{pos:[0,0,0],type:'free'},B:{pos:[1000,0,0],type:'free'},C:{pos:[1001,0,0],type:'free'},D:{pos:[2000,0,0],type:'free'}},segments:[{id:'P',startNode:'A',endNode:'B',properties:{type:'PIPE',bore:100,od_mm:114.3}},{id:'Q',startNode:'C',endNode:'D',properties:{type:'PIPE',bore:100,od_mm:114.3}}]};
 await page.getByTestId('sketcher-native-file-input').setInputFiles({name:'bulk-fix.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(m))});
 await expect(page.getByTestId('sketcher-view-hud')).toContainText('4 nodes / 2 segments');
 const read=()=>page.evaluate(()=>{const s=window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__.getState();return {nodes:s.nodes,segments:s.segments,sourceModel:s.sourceModel};});const before=await read();
 await page.getByTestId('sketcher-readiness-toggle').click();const tray=page.getByTestId('sketch-readiness-tray');await tray.getByRole('button',{name:'Bulk Fix',exact:true}).click();
 const bulk=tray.getByTestId('sketch-bulk-fix-center');await bulk.getByLabel('Bulk Fix owner').selectOption('topology');await bulk.getByRole('button',{name:'Scan candidates'}).click();
 await expect(bulk.locator('[data-eligible="true"]')).toHaveCount(1);await bulk.getByRole('button',{name:'Check page'}).click();
 await bulk.getByRole('button',{name:'Preview selected fixes'}).click();const preview=bulk.getByTestId('bulk-fix-preview');await expect(preview).toContainText('connected groups: 2 → 1');expect(await read()).toEqual(before);
 await bulk.getByRole('button',{name:'Cancel fixes'}).click();await expect(preview).toHaveCount(0);expect(await read()).toEqual(before);
 await bulk.getByRole('button',{name:'Preview selected fixes'}).click();await page.evaluate(()=>window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__.getState().cancelActiveOperation());await expect(bulk.getByRole('button',{name:'Apply reviewed fixes'})).toBeDisabled();
 await bulk.getByRole('button',{name:'Scan candidates'}).click();await bulk.getByRole('button',{name:'Check page'}).click();await bulk.getByRole('button',{name:'Preview selected fixes'}).click();await bulk.getByRole('button',{name:'Apply reviewed fixes'}).click();
 await expect(page.getByTestId('sketcher-view-hud')).toContainText('3 nodes / 2 segments');await expect(tray.getByTestId('sketch-model-readiness')).toContainText('HOLD');
 await page.getByRole('button',{name:'Undo edit'}).click();expect(await read()).toEqual(before);
});

test('exact declared catalogue missing section and existing authored spring bulk fixes through readiness tray',async({page})=>{
 await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await openApp(page);await openSketcher(page);
 const {previewAuthoredSupport,commitAuthoredSupport}=await import('../src/sketcher/commands/authoredSupport.js');
 const data={version:1,nodes:{A:{type:'free',pos:[0,0,0]},B:{type:'free',pos:[1000,0,0]},C:{type:'free',pos:[2000,0,0]}},segments:[{id:'P',startNode:'A',endNode:'B',properties:{type:'PIPE',bore:100,od_mm:114.3,schedule:'40'}},{id:'Q',startNode:'B',endNode:'C',properties:{type:'PIPE',bore:100,od_mm:114.3,schedule:'BOGUS'}}],sourceModel:null};
 const s={...data,interactionMode:'edit',modelRevision:1,interactionEpoch:1,history:{past:[],future:[]}},pr=previewAuthoredSupport(s,{nodeId:'A'},{tag:'SPR-A',rows:[{id:'R1',kind:'SPRING',axis:'Z',rate:null,preload:120}],nextRowNumber:2},'Z');expect(pr.review.status).toBe('HOLD');data.nodes=commitAuthoredSupport(s,pr).nodes;
 await page.getByTestId('sketcher-native-file-input').setInputFiles({name:'bulk-missing.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});await expect(page.getByTestId('sketcher-view-hud')).toContainText('3 nodes / 2 segments');
 const read=()=>page.evaluate(()=>{const s=window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__.getState();return {nodes:s.nodes,segments:s.segments,past:s.history.past.length};});const before=await read();
 await page.getByTestId('sketcher-readiness-toggle').click();const tray=page.getByTestId('sketch-readiness-tray');await tray.getByRole('button',{name:'Bulk Fix',exact:true}).click();const bulk=tray.getByTestId('sketch-bulk-fix-center');
 await bulk.getByLabel('Bulk Fix owner').selectOption('missingSections');await bulk.getByRole('button',{name:'Scan candidates'}).click();await expect(bulk.getByTestId('bulk-fix-candidate-P')).toHaveAttribute('data-eligible','true');await expect(bulk.getByTestId('bulk-fix-candidate-Q')).toHaveAttribute('data-eligible','false');await bulk.getByRole('button',{name:'Check page'}).click();await bulk.getByRole('button',{name:'Preview selected fixes'}).click();await expect(bulk.getByTestId('bulk-fix-preview')).toContainText('wall_mm: blank → 6.02');expect(await read()).toEqual(before);
 await bulk.getByRole('button',{name:'Apply reviewed fixes'}).click();const a=await read();expect(a.segments[0].properties.wall_mm).toBe(6.02);expect(a.segments[1]).toEqual(before.segments[1]);expect(a.past).toBe(before.past+1);
 await bulk.getByLabel('Bulk Fix owner').selectOption('springs');await bulk.getByLabel('Bulk spring rate N/mm').fill('500');await bulk.getByRole('button',{name:'Scan candidates'}).click();await expect(bulk.getByTestId('bulk-fix-candidate-A')).toHaveAttribute('data-eligible','true');await bulk.getByRole('button',{name:'Check page'}).click();await bulk.getByRole('button',{name:'Preview selected fixes'}).click();await expect(bulk.getByTestId('bulk-fix-preview')).toContainText('spring_N_per_mm: blank → 500');expect(await read()).toEqual(a);
 await bulk.getByRole('button',{name:'Apply reviewed fixes'}).click();const b=await read();expect(b.nodes.A.spring_N_per_mm).toBe(500);expect(b.nodes.A.spring_preload_N).toBe(120);expect(b.past).toBe(a.past+1);await page.getByRole('button',{name:'Undo edit'}).click();expect(await read()).toEqual(a);
});

test('EF06 exact missing operating issue opens staged engineering correction, preview/cancel/apply/recheck/Undo',async({page},info)=>{
 await page.setViewportSize({width:1440,height:900});await openApp(page);await openSketcher(page);
 const edit=page.getByTestId('sketcher-mode-edit');if(await edit.getAttribute('aria-pressed')!=='true')await edit.click();
 const incomplete={...fixture,segments:[{...fixture.segments[0],properties:{...p,operating:{}}},fixture.segments[1]]};
 await page.getByTestId('sketcher-native-file-input').setInputFiles({name:'engineering-correction.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(incomplete))});
 await expect(page.getByTestId('sketcher-view-hud')).toContainText('3 nodes / 2 segments');
 await page.getByTestId('sketcher-readiness-toggle').click();const tray=page.getByTestId('sketch-readiness-tray');
 await page.getByLabel('Filter readiness rows').fill('OPERATING_REVIEW');await tray.getByRole('button',{name:'Sketcher Engineering Table · temperature_C / pressure_barg',exact:true}).click();
 const card=page.getByTestId('engineering-issue-correction');await expect(card).toContainText('Review issue · P');
 await card.getByLabel('Verified Temperature °C').fill('120');await card.getByLabel('Verified Pressure bar(g)').fill('3');
 await card.getByRole('button',{name:'Preview verified correction'}).click();await expect(card.getByTestId('engineering-issue-preview')).toContainText('Missing → 120');
 await expect(tray).toContainText('OPERATING_REVIEW');
 await info.attach('engineering-correction-preview',{body:await page.screenshot(),contentType:'image/png'});
 await card.getByRole('button',{name:'Cancel correction preview'}).click();await expect(card.getByTestId('engineering-issue-preview')).toHaveCount(0);await expect(tray).toContainText('OPERATING_REVIEW');
 await card.getByRole('button',{name:'Preview verified correction'}).click();await card.getByRole('button',{name:'Apply reviewed correction'}).click();await expect(tray.getByText('OPERATING_REVIEW',{exact:false})).toHaveCount(0);
 await page.getByRole('button',{name:'Undo edit',exact:true}).click();await expect(tray).toContainText('OPERATING_REVIEW');
});

import {test,expect} from '@playwright/test';
import {openApp,openSketcher} from './helpers/appNavigation.js';
import {enableE2EMode} from './helpers/sketcherActions.js';
import {chooseSolveMode} from './helpers/solveMode.js';
const p={type:'PIPE',od_mm:100,wall_mm:5,material:'A106-B',materialDensity_kg_m3:7850,insulation:{thickness_mm:0},contents:{fluidDensity_kg_m3:0},operating:{designTemperature_C:100,designPressure_barg:1}};
async function boot(page,doc,count){
 await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await openApp(page);
 await page.getByTestId('nav-tab-3d-analysis').click();await chooseSolveMode(page,'FULL');await openSketcher(page);
 await page.getByTestId('sketcher-native-file-input').setInputFiles({name:'iso01.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(doc))});
 await expect(page.getByText('Model loaded.',{exact:true})).toBeVisible({timeout:20000});await expect(page.getByTestId('sketcher-view-hud')).toContainText(count);
 if(await page.getByTestId('sketcher-readiness-toggle').getAttribute('aria-pressed')!=='true')await page.getByTestId('sketcher-readiness-toggle').click();
 return page.getByTestId('sketch-readiness-tray');
}
const main={version:1,projectFrame:{upAxis:'Z',lengthUnit:'mm'},nodes:{A:{pos:[0,0,0],type:'anchor'},B:{pos:[3000,0,0],type:'free'},C:{pos:[3000,3000,0],type:'anchor'}},segments:[{id:'P',startNode:'A',endNode:'B',properties:p},{id:'Q',startNode:'B',endNode:'C',properties:p}],sourceModel:null};
test('ISO01 actual native case review signed limits, exact field focus and stale withdrawal',async({page},info)=>{
 test.setTimeout(120000);let tray=await boot(page,main,'3 nodes / 2 segments');
 await tray.getByRole('button',{name:'Send reviewed input to 3D Calc'}).click();
 await expect(page.getByTestId('3d-simplified-analysis-tab')).toBeVisible();
 await expect.poll(()=>page.evaluate(()=>window.useAppStore.getState().activeReportContext?.result?.supportLoads?.loadCases?.status),{timeout:30000}).toBe('CALCULATED');
 await page.getByTestId('nav-tab-sketcher').click();if(await page.getByTestId('sketcher-readiness-toggle').getAttribute('aria-pressed')!=='true')await page.getByTestId('sketcher-readiness-toggle').click();
 tray=page.getByTestId('sketch-readiness-tray');await tray.getByRole('button',{name:'Results review',exact:true}).click();
 const r=page.getByTestId('sketch-results-review');await r.getByLabel('X limit mm').fill('0');await r.getByLabel('Y limit mm').fill('0');await r.getByLabel('Z limit mm').fill('0');
 await r.getByRole('button',{name:'Apply review'}).click();await expect(r.getByTestId('review-status')).toContainText('3/3 evaluated');
 const row=r.getByTestId('review-row').first();await expect(row).toBeVisible();await row.getByRole('button').click();
 await expect(r.getByRole('button',{name:'Review CSV'})).toBeEnabled();
 await info.attach('current-review',{body:await page.screenshot(),contentType:'image/png'});
 await page.evaluate(()=>window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__.getState().updateNode('B',{pos:[3100,0,0]}));
 await expect(r.getByRole('button',{name:'Review CSV'})).toBeDisabled();await expect(r.getByTestId('review-row')).toHaveCount(0);
 await r.getByRole('button',{name:'Apply review'}).click();await expect(r.getByTestId('review-status')).toContainText('NOT_ASSESSED');
});
test('ISO01 actual worker geometry clearance, exact pair and changed model withdraws available CSV',async({page},info)=>{
 test.setTimeout(120000);
 const doc={...main,nodes:{A:{pos:[0,0,0],type:'free'},B:{pos:[1000,0,0],type:'free'},C:{pos:[0,110,0],type:'free'},D:{pos:[1000,110,0],type:'free'}},segments:[{id:'P',startNode:'A',endNode:'B',properties:p},{id:'Q',startNode:'C',endNode:'D',properties:p}]};
 const tray=await boot(page,doc,'4 nodes / 2 segments');await tray.getByRole('button',{name:'Results review',exact:true}).click();
 const r=page.getByTestId('sketch-results-review');await r.getByRole('button',{name:'3D clearance'}).click();await r.getByLabel('Required clearance mm').fill('20');await r.getByRole('button',{name:'Apply review'}).click();
 await expect(r.getByTestId('review-status')).toContainText('2/2 evaluated',{timeout:20000});await expect(r.getByTestId('review-row')).toHaveCount(1);await expect(r.getByTestId('review-row')).toContainText('10 mm');
 await r.getByTestId('review-row').getByRole('button').click();
 expect(await page.evaluate(()=>window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__.getState().selectedItems.segments.slice().sort())).toEqual(['P','Q']);
 await info.attach('exact-clearance',{body:await page.screenshot(),contentType:'image/png'});
 await page.evaluate(()=>window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__.getState().updateNode('D',{pos:[1000,500,0]}));
 await expect(r.getByRole('button',{name:'Review CSV'})).toBeDisabled();
});
test('ISO01B actual native curved corner solved stations mapped to original node, stale withheld',async({page})=>{
 test.setTimeout(120000);const model={...main,segments:main.segments.map(s=>({...s,properties:{...s.properties,od_mm:114.3,wall_mm:6.02}}))};let tray=await boot(page,model,'3 nodes / 2 segments');
 await tray.getByRole('button',{name:'Send reviewed input to 3D Calc'}).click();await expect.poll(()=>page.evaluate(()=>window.useAppStore.getState().activeReportContext?.result?.supportLoads?.loadCases?.status),{timeout:30000}).toBe('CALCULATED');
 await page.getByTestId('nav-tab-sketcher').click();if(await page.getByTestId('sketcher-readiness-toggle').getAttribute('aria-pressed')!=='true')await page.getByTestId('sketcher-readiness-toggle').click();
 tray=page.getByTestId('sketch-readiness-tray');await tray.getByRole('button',{name:'Results review',exact:true}).click();const r=page.getByTestId('sketch-results-review');
 await r.getByRole('button',{name:'Elbow movement'}).click();await r.getByRole('button',{name:'Apply review'}).click();
 const row=r.locator('[data-review-id="B"]');await expect(row).toContainText('19 actual solved stations');await expect(row).toContainText('Native assumed LR corner');
 await row.getByRole('button',{name:'B',exact:true}).click();await expect.poll(()=>page.evaluate(()=>window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__.getState().selectedNodeId)).toBe('B');
 await page.evaluate(()=>window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__.getState().updateNode('B',{pos:[3100,0,0]}));await expect(r.getByRole('button',{name:'Review CSV'})).toBeDisabled();
});

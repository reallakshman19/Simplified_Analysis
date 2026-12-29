import {test,expect} from '@playwright/test';
import {openApp,openSketcher} from './helpers/appNavigation.js';import {enableE2EMode} from './helpers/sketcherActions.js';
const p={type:'PIPE',od_mm:114.3,wall_mm:6.02,material:'A106-B',lineId:'L1',ratingClass:'150'};
const doc={version:1,projectFrame:{upAxis:'Z',lengthUnit:'mm'},nodes:{A:{pos:[0,0,0],type:'anchor'},B:{pos:[1000,0,0],type:'free'},C:{pos:[2000,0,0],type:'free'},D:{pos:[3000,0,0],type:'free'}},segments:[{id:'P',startNode:'A',endNode:'B',properties:p},{id:'Q',startNode:'B',endNode:'C',properties:p},{id:'R',startNode:'C',endNode:'D',properties:{...p,lineId:'L2'}}],sourceModel:null};
test('ISO04 exact line cascade preview stops at boundary and one Undo',async({page})=>{
 test.setTimeout(120000);await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await openApp(page);await openSketcher(page);
 await page.getByTestId('sketcher-native-file-input').setInputFiles({name:'ISO04.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(doc))});await expect(page.getByText('Model loaded.',{exact:true})).toBeVisible({timeout:20000});await expect(page.getByTestId('sketcher-view-hud')).toContainText('4 nodes / 3 segments');
 await page.getByTestId('sketcher-engineering-table-toggle').click();await page.getByTestId('engineering-row-P').getByRole('button',{name:'P',exact:true}).click();
 const d=page.getByTestId('designation-review');await d.locator('summary').click();await d.getByLabel('Edit Line No').check();await d.getByLabel('Reviewed Line No').fill('L9');await d.getByLabel('Edit Class').check();await d.getByLabel('Reviewed rating Class').fill('600');await d.getByLabel('Cascade downstream within same line').check();await d.getByRole('button',{name:'Preview designations'}).click();await expect(d.getByTestId('designation-preview')).toContainText('R retained');await d.getByRole('button',{name:'Apply designations'}).click();
 const read=()=>page.evaluate(()=>window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__.getState().segments.map(x=>[x.properties.lineId,x.properties.ratingClass]));expect(await read()).toEqual([['L9','600'],['L9','600'],['L2','150']]);
 await page.getByRole('button',{name:'Undo edit'}).click();expect(await read()).toEqual([['L1','150'],['L1','150'],['L2','150']]);
});

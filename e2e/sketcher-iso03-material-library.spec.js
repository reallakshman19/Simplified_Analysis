import {test,expect} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {openApp,openSketcher} from './helpers/appNavigation.js';
import {enableE2EMode} from './helpers/sketcherActions.js';
const pack=JSON.parse(readFileSync('public/iso-materials/v1/code-3.json','utf8')),record=pack.materials.find(r=>r.number===106);
const doc={version:1,projectFrame:{upAxis:'Z',lengthUnit:'mm'},nodes:{A:{pos:[0,0,0],type:'anchor'},B:{pos:[1000,0,0],type:'free'}},segments:[{id:'P',startNode:'A',endNode:'B',properties:{type:'PIPE',pipe:{od_mm:114.3,wall_mm:6.02,material:'A106-B',dn_mm:100}}}],sourceModel:null};
test('ISO03 lazy exact source material shard, provisional two temperatures and reviewed authored apply/undo',async({page},info)=>{
 test.setTimeout(120000);const requests=[];page.on('request',r=>{if(r.url().includes('/iso-materials/v1/'))requests.push(r.url());});
 await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await openApp(page);await openSketcher(page);
 await page.getByTestId('sketcher-native-file-input').setInputFiles({name:'iso03.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(doc))});
 await expect(page.getByText('Model loaded.',{exact:true})).toBeVisible({timeout:20000});await expect(page.getByTestId('sketcher-view-hud')).toContainText('2 nodes / 1 segments');
 await page.getByTestId('sketcher-engineering-table-toggle').click();await page.getByTestId('engineering-row-P').getByRole('button',{name:'P',exact:true}).click();
 const panel=page.getByTestId('iso-material-library');await expect(panel).toBeVisible();expect(requests).toEqual([]);
 await panel.locator('summary').click();await expect(panel.getByTestId('iso-material-result')).toContainText('MAPPED_PROVISIONAL',{timeout:20000});
 await panel.getByLabel('INSTALL material temperature C').fill('21');await panel.getByLabel('OPE1 material temperature C').fill('204');await panel.getByLabel('OPE2 material temperature C').fill('260');
 await expect(panel).toContainText('137.895');await expect(panel).toContainText('137.206');await expect(panel).toContainText('131');await expect(panel).toContainText('188920');
 await panel.getByLabel('Declared material code edition').fill('Edition unresolved');await panel.getByLabel('Declared material reference').fill('Explicit provisional source control');await panel.getByRole('button',{name:'Preview case material evidence'}).click();await panel.getByRole('button',{name:'Save case material evidence'}).click();await expect(panel.getByTestId('material-case-receipt')).toContainText('137.895 / 137.206 / 131 MPa');await expect(panel.getByTestId('material-case-receipt')).toContainText('NOT solver authority');await page.getByRole('button',{name:'Undo edit'}).click();
 // Undo deliberately clears entity selection. Verify actual receipt removal, then
 // reselect the same owner through the engineering table before the next edit.
 expect(await page.evaluate(()=>{const s=window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__.getState();return {selection:s.selectedSegmentId,receipt:s.segments.find(x=>x.id==='P').properties.reviewedMaterialCases??null};})).toEqual({selection:null,receipt:null});
 await page.getByTestId('engineering-row-P').getByRole('button',{name:'P',exact:true}).click();
 await expect(panel).toBeVisible();if(!await panel.evaluate(el=>el.open))await panel.locator('summary').click();
 await expect(panel.getByTestId('iso-material-result')).toContainText('MAPPED_PROVISIONAL');
 await expect(panel.getByTestId('material-case-receipt')).toHaveCount(0);

 await panel.getByLabel('Library grade').selectOption(String(record.ordinal));await panel.getByRole('button',{name:'Preview material',exact:true}).click();
 await expect(panel.getByTestId('material-preview')).toBeVisible();expect(await page.evaluate(()=>window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__.getState().segments[0].properties.materialLibraryIdentity??null)).toBeNull();
 await panel.getByRole('button',{name:'Apply material',exact:true}).click();expect(await page.evaluate(()=>window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__.getState().segments[0].properties.materialLibraryIdentity.number)).toBe(106);
 await page.getByRole('button',{name:'Undo edit'}).click();expect(await page.evaluate(()=>window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__.getState().segments[0].properties.materialLibraryIdentity??null)).toBeNull();
 expect(requests.filter(x=>x.includes('code-3.json'))).toHaveLength(1);await info.attach('material-reviewed',{body:await page.screenshot(),contentType:'image/png'});
});

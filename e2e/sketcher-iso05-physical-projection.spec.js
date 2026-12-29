import {test,expect} from '@playwright/test';
import {openApp,openSketcher} from './helpers/appNavigation.js';import {enableE2EMode} from './helpers/sketcherActions.js';
test('ISO05 actual WT01 physical projection, unchanged source and one undo, native reopen and Calc HOLD',async({page},info)=>{
 test.setTimeout(120000);await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await openApp(page);await openSketcher(page);
 const command=page.getByRole('button',{name:'Commands',exact:true});if(await command.getAttribute('aria-pressed')!=='true')await command.click();
 await page.getByTestId('sketcher-source-import').setInputFiles('tests/fixtures/uxml/editor-wt01-c2.uxml');await expect(page.getByTestId('sketcher-view-hud')).toContainText('35 nodes / 34 segments',{timeout:60000});
 const tree=page.getByTestId('sketcher-model-explorer');if(await tree.getAttribute('aria-pressed')!=='true')await tree.click();
 const panel=page.getByTestId('iso05-source-physical');await panel.locator('summary').click();
 const snap=()=>page.evaluate(()=>{const s=window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__.getState();return {raw:s.sourceModel.rawText,edges:s.segments.map(x=>[x.id,x.properties.type]),count:Object.keys(s.nodes).length,proof:s.sourceModel.physicalProjection?.receipts??[],past:s.history.past.length};});
 const before=await snap();await panel.getByRole('button',{name:'Preview physical source fittings'}).click();await expect(panel.getByTestId('iso05-preview')).toContainText('35 → 40 nodes');expect(await snap()).toEqual(before);
 await panel.getByRole('button',{name:'Apply physical source fittings'}).click();await expect(page.getByTestId('sketcher-view-hud')).toContainText('40 nodes / 39 segments');const after=await snap();expect(after.raw).toBe(before.raw);expect(after.proof).toHaveLength(7);expect(after.past).toBe(before.past+1);await info.attach('WT01-physical',{body:await page.screenshot(),contentType:'image/png'});
 await page.getByRole('button',{name:'Undo edit',exact:true}).click();expect((await snap()).edges).toEqual(before.edges);await page.getByRole('button',{name:'Redo edit',exact:true}).click();expect((await snap()).edges).toEqual(after.edges);
 const pending=page.waitForEvent('download');await page.getByTitle('Save Sketch to JSON').click();const downloaded=await pending;page.once('dialog',async d=>{expect(d.message()).toMatch(/^Replace current Sketcher model\?/);await d.accept();});await page.getByTestId('sketcher-native-file-input').setInputFiles(await downloaded.path());await expect(page.getByText('Model loaded.',{exact:true})).toBeVisible({timeout:20000});expect((await snap()).proof).toEqual(after.proof);
 await page.getByTestId('sketcher-push-to-3d-simplified').click();await expect(page.getByTestId('3d-calc-model-disposition')).toHaveAttribute('data-model-state','HOLD');await expect(page.getByTestId('3d-calc-import-preview')).toBeVisible();
});

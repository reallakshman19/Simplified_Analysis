import {readFileSync} from 'node:fs';
import {test,expect} from '@playwright/test';import {openApp,openSketcher} from './helpers/appNavigation.js';import {enableE2EMode} from './helpers/sketcherActions.js';import {authorWt01} from '../tests/helpers/authorWt01.js';
test('WT01 2x authored model export and reopen through actual production controls',async({page},info)=>{
 const s=authorWt01(2),fixture={version:1,projectFrame:{upAxis:'Z',lengthUnit:'mm'},nodes:s.nodes,segments:s.segments,sourceModel:null};
 await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await openApp(page);await openSketcher(page);
 await page.getByTestId('sketcher-native-file-input').setInputFiles({name:'wt01-authored-2x.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(fixture))});await expect(page.getByTestId('sketcher-view-hud')).toContainText('39 nodes / 38 segments');
 const pending=page.waitForEvent('download');await page.getByTestId('sketcher-export-authored-uxml').click();const download=await pending;expect(download.suggestedFilename()).toBe('authored-sketch.uxml');const path=await download.path();await info.attach('wt01-authored-2x.uxml',{path,contentType:'application/xml'});
 await page.getByTestId('sketcher-source-import').setInputFiles({name:'wt01-authored-2x.uxml',mimeType:'application/xml',buffer:readFileSync(path)});await expect(page.getByTestId('sketcher-import-summary')).toContainText('Reopened authored UXML');
 const actual=await page.evaluate(()=>{const s=window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__.getState();return {nodes:s.nodes,segments:s.segments,sourceModel:s.sourceModel};});expect(actual.nodes).toEqual(JSON.parse(JSON.stringify(fixture.nodes)));expect(actual.segments).toEqual(JSON.parse(JSON.stringify(fixture.segments)));expect(actual.sourceModel).toBeNull();
 await page.getByTestId('sketcher-view-ISO').click();await page.getByTestId('sketcher-fit-all').click();await info.attach('wt01-authored-2x-desktop',{body:await page.screenshot(),contentType:'image/png'});
 // The direct Calc file path must not invent a source archive for authored
 // UXML. It retains the editable model and its authored mechanical HOLD.
 await page.getByTestId('nav-tab-3d-analysis').click();
 await page.getByTestId('3d-simplified-import-uxml-input').setInputFiles({name:'authored-2x.uxml',mimeType:'application/xml',buffer:readFileSync(path)});
 await expect(page.getByTestId('3d-simplified-project-message')).toContainText('Imported authored-2x.uxml');
 await expect(page.getByTestId('3d-calc-model-disposition')).toHaveAttribute('data-model-state','HOLD');
 const calcDownload=page.waitForEvent('download');await page.getByTestId('3d-simplified-save-project').click();
 const saved=JSON.parse(readFileSync(await (await calcDownload).path(),'utf8'));expect(saved.editableSource.document.sourceModel).toBeNull();expect(saved.model.segments).toHaveLength(38);
 await page.getByTestId('3d-simplified-open-project-input').setInputFiles({name:'authored-2x-calc.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(saved))});
 await expect(page.getByTestId('3d-simplified-project-message')).toContainText('Opened authored-2x-calc.json');
 await expect(page.getByTestId('3d-calc-model-disposition')).toHaveAttribute('data-model-state','HOLD');
});

// Existing journeys explicitly authorize their intended model replacements; SK18 tests cancellation separately.
test.beforeEach(async({page})=>{page.on('dialog',d=>/^Replace (current Sketcher model|without browser backup)\?/.test(d.message())?d.accept():d.dismiss());});

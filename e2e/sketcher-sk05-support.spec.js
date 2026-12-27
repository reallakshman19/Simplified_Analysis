import {test,expect} from '@playwright/test';
import {openApp,openSketcher} from './helpers/appNavigation.js';import {enableE2EMode} from './helpers/sketcherActions.js';
const fixture={version:1,workingPlane:'XY',workingElevation:0,nodes:{A:{type:'free',pos:[-5000,0,0]},B:{type:'free',pos:[5000,0,0]}},segments:[{id:'P',startNode:'A',endNode:'B',properties:{type:'PIPE',massKg:10}}]};
const read=page=>page.evaluate(()=>{const s=window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__.getState();return {nodes:s.nodes,segments:s.segments,selected:s.selectedNodeId};});
test('click pipe, exact support station and reviewed anchor in one edit',async({page},info)=>{
 await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await openApp(page);await openSketcher(page);
 await page.getByTestId('sketcher-native-file-input').setInputFiles({name:'support.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(fixture))});await expect(page.getByTestId('sketcher-view-hud')).toContainText('2 nodes / 1 segments');
 await page.getByTestId('sketcher-view-XY').click();await page.getByTestId('sketcher-fit-all').click();await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
 const before=await read(page);await page.waitForFunction(()=>typeof window.__SKETCHER_PROJECT_POINT__==='function');const p=await page.evaluate(()=>window.__SKETCHER_PROJECT_POINT__([0,0,0]));await page.mouse.click(p.x,p.y);
 await page.getByTestId('sketcher-context-support').click();const ruler=page.getByTestId('sketcher-station-ruler');await ruler.getByLabel('Exact station distance mm').fill('3000');await ruler.getByRole('button',{name:'Preview station'}).click();
 await ruler.getByText('Place physical support in one edit').click();const panel=ruler.getByTestId('sketcher-support-placement');await panel.getByLabel('New support tag').fill('S-01');await panel.getByRole('button',{name:'Preview support'}).click();await expect(panel.getByTestId('support-law-preview')).toContainText('NATIVE_MAPPING');expect((await read(page)).nodes).toEqual(before.nodes);
 await panel.getByRole('button',{name:'Apply reviewed support'}).click();const after=await read(page);expect(after.segments).toHaveLength(2);expect(after.nodes[after.selected].pos).toEqual([-2000,0,0]);expect(after.nodes[after.selected].type).toBe('anchor');expect(after.nodes[after.selected].meta.authoredSupport.law.tag).toBe('S-01');await expect(page.getByTestId('authored-support-receipt')).toBeVisible();await info.attach('reviewed-support',{body:await page.screenshot(),contentType:'image/png'});
 await page.getByRole('button',{name:'Undo edit'}).click();expect((await read(page)).nodes).toEqual(before.nodes);expect((await read(page)).segments).toEqual(before.segments);
});

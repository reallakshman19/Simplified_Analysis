import {test,expect} from '@playwright/test';
import {openApp,openSketcher} from './helpers/appNavigation.js';
import {enableE2EMode} from './helpers/sketcherActions.js';
const pipe={type:'PIPE',nps:4,schedule:'STD',od_mm:114.3,bore:100,wall_mm:6.02,massKg:10};
const fixture={version:1,workingPlane:'XY',workingElevation:0,nodes:{A:{type:'free',pos:[-1000,0,0]},B:{type:'free',pos:[0,0,0]},C:{type:'free',pos:[1000,1000,0]}},segments:[{id:'P',startNode:'A',endNode:'B',properties:pipe},{id:'Q',startNode:'B',endNode:'C',properties:pipe}]};
const read=page=>page.evaluate(()=>{const s=window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__.getState();return {nodes:s.nodes,segments:s.segments};});
async function pick(page,point){await page.waitForFunction(()=>typeof window.__SKETCHER_PROJECT_POINT__==='function');const p=await page.evaluate(x=>window.__SKETCHER_PROJECT_POINT__(x),point);await page.mouse.click(p.x,p.y);}
test('approved 45 degree elbow exact catalogue geometry preview, apply and undo',async({page},info)=>{
 await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await openApp(page);await openSketcher(page);
 await page.getByTestId('sketcher-native-file-input').setInputFiles({name:'fittings.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(fixture))});
 await expect(page.getByTestId('sketcher-view-hud')).toContainText('3 nodes / 2 segments');await page.getByTestId('sketcher-view-XY').click();await page.getByTestId('sketcher-fit-all').click();
 await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
 const before=await read(page);await pick(page,[0,0,0]);await page.getByTestId('sketcher-context-fitting').click();
 const cat=page.getByTestId('sketcher-catalogue-panel');await cat.getByLabel('Catalogue type').selectOption('ELBOW_45');await cat.getByLabel('Catalogue NPS').fill('4');await cat.getByLabel('Catalogue schedule').fill('STD');
 await cat.getByRole('button',{name:'Find exact record'}).click();await expect(cat.getByText(/Catalogue match:/)).toBeVisible();
 await cat.getByRole('button',{name:'Preview physical elbow at selected corner'}).click();await expect(cat.getByTestId('catalogue-placement-preview')).toBeVisible();expect(await read(page)).toEqual(before);
 await cat.getByTestId('catalogue-apply-placement').click();const after=await read(page);const e=after.segments.find(s=>s.type==='ELBOW'||s.properties.type==='ELBOW');
 expect(e).toBeTruthy();expect(e.length).toBeCloseTo(64/Math.tan(Math.PI/8)*Math.PI/4,6);
 await info.attach('physical-45-elbow',{body:await page.screenshot(),contentType:'image/png'});
 await page.getByRole('button',{name:'Undo edit'}).click();expect(await read(page)).toEqual(before);
});

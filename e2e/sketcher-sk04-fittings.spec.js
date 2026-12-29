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

test('row elbow warning focuses exact corner, Skip/Reopen keeps geometry, line owner required before exact fit',async({page})=>{
 const data=structuredClone(fixture);data.segments=data.segments.map((s,i)=>({...s,properties:{...s.properties,material:'Carbon Steel',lineId:i?'RUN-B':'RUN-A'}}));data.nodes.A.type='anchor';
 await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await openApp(page);await openSketcher(page);
 await page.getByTestId('sketcher-native-file-input').setInputFiles({name:'row-elbow.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});await expect(page.getByTestId('sketcher-view-hud')).toContainText('3 nodes / 2 segments');
 if(await page.getByTestId('sketcher-readiness-toggle').getAttribute('aria-pressed')!=='true')await page.getByTestId('sketcher-readiness-toggle').click();const tray=page.getByTestId('sketch-readiness-tray');await tray.getByRole('button',{name:'Sketcher Fitting review',exact:true}).click();
 const table=page.getByTestId('engineering-table');await expect(table.getByLabel('Engineering table kind')).toHaveValue('fittings');const row=table.getByTestId('fitting-row-B');await expect(row).toContainText('Local fitting stress unassessed');await expect(row).toContainText('RUN-A / RUN-B');
 const before=await read(page);await row.getByRole('button',{name:'Skip B'}).click();await table.getByLabel('Keep corner reason').fill('Reviewed routing only');expect(await read(page)).toEqual(before);await table.getByRole('button',{name:'Apply fitting review'}).click();
 await expect(row).toContainText('KEPT AS DRAWN');const kept=await read(page);expect(kept.segments).toEqual(before.segments);expect(kept.nodes.B.pos).toEqual(before.nodes.B.pos);
 await row.getByRole('button',{name:'Reopen B'}).click();await table.getByRole('button',{name:'Apply fitting review'}).click();await expect(row).toContainText('NEEDS REVIEW');
 await row.getByRole('button',{name:'Fit elbow at B'}).click();await table.getByRole('button',{name:'Preview exact elbow'}).click();await expect(table.getByRole('status')).toContainText('Line No changes');await table.getByLabel('Elbow Line No. owner').selectOption('Q');await table.getByRole('button',{name:'Preview exact elbow'}).click();await expect(table.getByTestId('fitting-row-preview')).toContainText('takeout 64.000 mm');expect((await read(page)).segments).toEqual(before.segments);
 await table.getByRole('button',{name:'Apply fitting review'}).click();const r=await read(page),bend=r.segments.find(x=>x.properties.type==='ELBOW');expect(bend.properties.lineId).toBe('RUN-B');expect(bend.properties.cornerLineOwnerId).toBe('Q');expect(r.segments.find(x=>x.id==='P').properties.lineId).toBe('RUN-A');
 await page.getByRole('button',{name:'Undo edit'}).click();expect((await read(page)).segments).toEqual(before.segments);await expect(row).toContainText('NEEDS REVIEW');
});

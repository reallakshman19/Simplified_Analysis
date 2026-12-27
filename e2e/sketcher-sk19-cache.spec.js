import {test,expect} from '@playwright/test';
import {openApp,openSketcher} from './helpers/appNavigation.js';import {enableE2EMode} from './helpers/sketcherActions.js';
const fixture={version:1,projectFrame:{upAxis:'Z',lengthUnit:'mm'},nodes:{A0:{pos:[0,0,0],type:'free',meta:{sourceBranchId:'A'}},A1:{pos:[5000,0,0],type:'free',meta:{sourceBranchId:'A'}},A2:{pos:[10000,0,0],type:'free',meta:{sourceBranchId:'A'}},B0:{pos:[0,1800,0],type:'free',meta:{sourceBranchId:'B'}},B1:{pos:[5000,1800,0],type:'free',meta:{sourceBranchId:'B'}},B2:{pos:[10000,1800,0],type:'free',meta:{sourceBranchId:'B'}}},segments:[{id:'PA0',startNode:'A0',endNode:'A1',properties:{type:'PIPE',sourceBranchId:'A'}},{id:'PA1',startNode:'A1',endNode:'A2',properties:{type:'PIPE',sourceBranchId:'A'}},{id:'PB0',startNode:'B0',endNode:'B1',properties:{type:'PIPE',sourceBranchId:'B'}},{id:'PB1',startNode:'B1',endNode:'B2',properties:{type:'PIPE',sourceBranchId:'B'}}],sourceModel:{schema:'generated-stress-benchmark/v1',branches:[{id:'A',name:'A branch'},{id:'B',name:'B branch'}],records:[],links:[]}};
const layers=(p,id='PA0')=>p.evaluate(id=>window.__SKETCHER_LAYER_WITNESS__?.(id)??[],id);
const frames=p=>p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
const selected=p=>p.evaluate(()=>{const s=window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__.getState();return [s.selectedNodeId,s.selectedSegmentId]});
const graph=p=>p.evaluate(()=>{const s=window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__.getState();return {nodes:s.nodes,segments:s.segments,history:s.history.past.length};});
async function pick(p,xyz){const v=await p.evaluate(x=>window.__SKETCHER_PROJECT_POINT__(x),xyz);await p.mouse.click(v.x,v.y);}
test('SK19 actual full layer retained on isolate, hidden branch cannot pick, reveal refits moved pipe and Undo preserves exact geometry',async({page},info)=>{
 await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await openApp(page);await openSketcher(page);
 await page.getByTestId('sketcher-native-file-input').setInputFiles({name:'sk19-cache.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(fixture))});await expect(page.getByTestId('sketcher-view-hud')).toContainText('6 nodes / 4 segments');
 await page.getByTestId('sketcher-model-explorer').click();await page.getByTestId('sketcher-view-XY').click();await page.getByTestId('sketcher-fit-all').click();await frames(page);
 await expect.poll(async()=> (await layers(page)).length).toBe(1);
 const initial=(await layers(page))[0],before=await graph(page);expect(initial.kind).toBe('full');expect(initial.pipe.center).toEqual([2500,0,0]);
 await page.getByTestId('sketcher-isolate-branch-A').click();await expect.poll(async()=> (await layers(page)).length).toBe(2);await frames(page);
 let hidden=(await layers(page)).find(l=>l.kind==='full'),isolated=(await layers(page)).find(l=>l.kind==='isolated');
 expect(hidden.visible).toBe(false);expect(hidden.uuid).toBe(initial.uuid);expect(hidden.meshes).toEqual(initial.meshes);expect(isolated.visible).toBe(true);
 // The hidden parallel branch is in the same fitted camera volume; its real
 // node location is deliberately clicked. It must not consume the pick.
 await pick(page,[5000,1800,0]);await expect.poll(()=>selected(page)).toEqual([null,null]);
 await pick(page,[5000,0,0]);await expect.poll(()=>selected(page)).toEqual(['A1',null]);
 await page.getByLabel('Node X coordinate mm').fill('5200');await page.getByRole('button',{name:'Apply XYZ'}).click();await expect.poll(async()=> (await graph(page)).nodes.A1.pos[0]).toBe(5200);
 await expect.poll(async()=> (await layers(page)).find(l=>l.kind==='isolated')?.pipe.center[0]).toBeCloseTo(2600,5);
 await page.getByTestId('sketcher-show-all-branches').click();await expect.poll(async()=> (await layers(page)).length).toBe(1);
 await expect.poll(async()=> (await layers(page))[0].pipe.center[0]).toBeCloseTo(2600,5);const scene=(await layers(page))[0];expect(scene.uuid).toBe(initial.uuid);expect(scene.meshes).toEqual(initial.meshes);
 await page.getByRole('button',{name:'Undo edit',exact:true}).click();await expect.poll(async()=> (await layers(page))[0].pipe.center[0]).toBeCloseTo(2500,5);expect(await graph(page)).toEqual(before);
 // Unknown OD uses the same drawing radius in both view styles. View-only
 // colour changes need not replace pipe GPU instances.
 await page.getByTestId('sketcher-view-ISO').click();await frames(page);expect((await layers(page))[0].pipe.uuid).toBe(initial.pipe.uuid);
 await page.getByTestId('sketcher-view-XY').click();await frames(page);expect((await layers(page))[0].pipe.uuid).toBe(initial.pipe.uuid);
 await page.getByTestId('sketcher-fit-all').click();await frames(page);await pick(page,[5000,1800,0]);await expect.poll(()=>selected(page)).toEqual(['B1',null]);expect(await graph(page)).toEqual(before);
 await info.attach('SK19 retained full layer after reveal and undo',{body:await page.screenshot(),contentType:'image/png'});
 console.log('SK19_RENDER_CACHE '+JSON.stringify({fullLayerRetained:true,pipeInstancesRetained:true,hiddenPickRefused:true,visiblePickRestored:true,coordinateRefit:2600,undoExact:true,styleColorOnlyRetained:true}));
});

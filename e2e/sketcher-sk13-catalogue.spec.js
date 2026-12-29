import {test,expect} from '@playwright/test';
import {openApp,openSketcher} from './helpers/appNavigation.js';
import {enableE2EMode} from './helpers/sketcherActions.js';
const f={version:1,workingPlane:'XY',workingElevation:0,nodes:{A:{type:'free',pos:[0,0,0]},B:{type:'free',pos:[3000,0,0]}},segments:[{id:'P',startNode:'A',endNode:'B',properties:{type:'PIPE',nps:4,schedule:'STD',od_mm:114.3,wall_mm:6.02,bore:100,massKg:30}}]};
const read=p=>p.evaluate(()=>{const s=window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__.getState();return {nodes:s.nodes,segments:s.segments,revision:s.modelRevision,history:s.history.past.length,selectedNodeId:s.selectedNodeId,selectedSegmentId:s.selectedSegmentId}});
const graph=s=>({nodes:s.nodes,segments:s.segments});const frames=p=>p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
async function boot(page){await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await openApp(page);await openSketcher(page);}
async function load(page,terminal=false){
 const rev=(await read(page)).revision;await page.getByTestId('sketcher-native-file-input').setInputFiles({name:'catalogue-sk13.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(f))});
 await expect.poll(async()=>(await read(page)).revision).toBeGreaterThan(rev);await expect(page.getByText('Model loaded.',{exact:true})).toBeVisible();await page.getByRole('button',{name:'Select / Edit',exact:true}).click();await page.getByTestId('sketcher-view-XY').click();await page.getByTestId('sketcher-fit-all').click();await frames(page);
 const before=await read(page);
 await page.waitForFunction(()=>typeof window.__SKETCHER_PROJECT_POINT__==='function');const pt=await page.evaluate(p=>window.__SKETCHER_PROJECT_POINT__(p),terminal?[3000,0,0]:[1500,0,0]);await page.mouse.click(pt.x,pt.y);
 await expect.poll(async()=>terminal?(await read(page)).selectedNodeId:(await read(page)).selectedSegmentId).toBe(terminal?'B':'P');
 await page.getByTestId('sketcher-context-fitting').click();return {before,cat:page.getByTestId('sketcher-catalogue-panel')};
}
async function lookup(cat,{family,nps=4,rating,schedule,facing='RF'}){
 await cat.getByLabel('Catalogue type').selectOption(family);await cat.getByLabel('Catalogue NPS').fill(String(nps));if(rating!==undefined){await cat.getByLabel('Catalogue rating').fill(String(rating));await cat.getByLabel('Catalogue facing').selectOption(facing);}else if(schedule!==undefined)await cat.getByLabel('Catalogue schedule').fill(String(schedule));
 await cat.getByRole('button',{name:'Find exact record'}).click();
}
test('SK13 exact public geometry placements with independent source dimensions, port coordinates and history',async({page},info)=>{
 test.setTimeout(120000);const loaded=new Set();page.on('request',req=>{const m=req.url().match(/\/data\/sk13\/([^/?]+\.json)/);if(m&&m[1]!=='manifest.json')loaded.add(m[1]);});await boot(page);
 expect([...loaded]).toEqual([]);
 for(const [family,rating,L,weight] of [['FLANGE_WN',400,89,16],['FLANGE_BLIND',400,35,15],['VALVE_GATE',1500,546,277]]){
  const {before,cat}=await load(page,family==='FLANGE_BLIND');await lookup(cat,{family,rating});await expect(cat.getByTestId('sk13-geometry-only')).toBeVisible();expect(graph(await read(page))).toEqual(graph(before));
  if(family==='FLANGE_BLIND')await cat.getByRole('button',{name:'Preview source blind flange at terminal'}).click();
  else{await cat.getByLabel('Inline placement datum').selectOption('start');await cat.getByLabel('Component station mm').fill('1000');if(family==='FLANGE_WN')await cat.getByLabel('Weld neck face direction').selectOption('start');await cat.getByRole('button',{name:'Preview inline catalogue length'}).click();}
  await expect(cat.getByTestId('catalogue-placement-preview')).toBeVisible();expect(graph(await read(page))).toEqual(graph(before));
  await info.attach(family+'-public-geometry',{body:await page.screenshot(),contentType:'image/png'});
  await cat.getByTestId('catalogue-apply-placement').click();const after=await read(page),part=after.segments.find(s=>s.properties?.catalogueQuery?.componentType===family);expect(part).toBeTruthy();expect(part.length).toBeCloseTo(L,8);expect(part.properties.componentWeight_kg).toBe(weight);expect(part.properties.componentMechanicsReview).toBe('GEOMETRY_ONLY_UNQUALIFIED');expect(part.properties.catalogueRecord.upstreamCommit).toBe('622edddc88d560f0228f4f19c3757c55ec352f67');
  expect(after.nodes[part.startNode].pos).toEqual([family==='FLANGE_BLIND'?3000-L:1000,0,0]);expect(after.nodes[part.endNode].pos).toEqual([family==='FLANGE_BLIND'?3000:1000+L,0,0]);expect(after.history).toBe(before.history+1);
  await page.getByRole('button',{name:'Undo edit',exact:true}).click();expect(graph(await read(page))).toEqual(graph(before));await page.getByRole('button',{name:'Redo edit',exact:true}).click();expect(graph(await read(page))).toEqual(graph(after));
  console.log('SK13_GEOMETRY '+JSON.stringify({family,rating,L,weight,exactUndoRedo:true,geometryOnly:true}));
 }
 expect([...loaded].sort()).toEqual(['FLANGE_BLIND.json','FLANGE_WN.json','VALVE_GATE.json']);console.log('SK13_LAZY '+JSON.stringify([...loaded].sort()));
});
test('SK13 reference-only and source-conflict rows refuse physical edits',async({page},info)=>{
 test.setTimeout(120000);await boot(page);const {before,cat}=await load(page);
 await cat.getByText('Approved source inventory',{exact:true}).click();await expect(cat.getByTestId('sk13-catalogue-coverage')).toContainText('7519 normalized rows; 9799 non-listed rows held');
 const refs=[{family:'OLET_SOCKOLET',nps:.25,schedule:3000},{family:'OLET_THREDOLET',nps:.25,schedule:3000},{family:'OLET_ELBOLET',nps:.25,schedule:3000},{family:'FLANGE_SO',nps:2,rating:600},{family:'VALVE_GATE',nps:.5,rating:1500}];
 for(const r of refs){
  await lookup(cat,r);await expect(cat.getByTestId('sk13-reference-only')).toBeVisible();await expect(cat.getByTestId('sk13-unavailable-fields')).toBeVisible();await expect(cat.getByRole('button',{name:'Preview inline catalogue length'})).toHaveCount(0);await expect(cat.getByRole('button',{name:'Attach to selected segment'})).toHaveCount(0);expect(graph(await read(page))).toEqual(graph(before));expect((await read(page)).history).toBe(before.history);console.log('SK13_REFERENCE '+JSON.stringify({...r,unchanged:true}));
 }
 await info.attach('reference-no-placement',{body:await page.screenshot(),contentType:'image/png'});
 for(const [nps,a,b] of [[2,73,110],[4,102,145],[6,117,170],[8,133,190],[10,152,215]]){
  await lookup(cat,{family:'FLANGE_WN',nps,rating:600});const status=cat.getByRole('status');await expect(status).toContainText('Source conflict');await expect(status).toContainText(a+' mm');await expect(status).toContainText(b+' mm');await expect(cat.getByRole('button',{name:'Preview inline catalogue length'})).toHaveCount(0);expect(graph(await read(page))).toEqual(graph(before));expect((await read(page)).history).toBe(before.history);console.log('SK13_CONFLICT '+JSON.stringify({nps,a,b,unchanged:true}));
 }
 await info.attach('source-conflict-refusal',{body:await page.screenshot(),contentType:'image/png'});
 await lookup(cat,{family:'FLANGE_WN',nps:4,rating:401});await expect(cat.getByRole('status')).toContainText('No unique source-backed');expect(graph(await read(page))).toEqual(graph(before));console.log('SK13_NO_MATCH '+JSON.stringify({family:'FLANGE_WN',rating:401,unchanged:true}));
 await lookup(cat,{family:'OLET_SOCKOLET',nps:.25,schedule:3001});await expect(cat.getByRole('status')).toContainText('No unique exact');expect(graph(await read(page))).toEqual(graph(before));console.log('SK13_NO_MATCH '+JSON.stringify({family:'OLET_SOCKOLET',schedule:3001,unchanged:true}));
});

// Existing journeys explicitly authorize their intended model replacements; SK18 tests cancellation separately.
test.beforeEach(async({page})=>{page.on('dialog',d=>/^Replace (current Sketcher model|without browser backup)\?/.test(d.message())?d.accept():d.dismiss());});

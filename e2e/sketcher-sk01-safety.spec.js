import {test,expect} from '@playwright/test';
import {openApp,openSketcher} from './helpers/appNavigation.js';
import {enableE2EMode} from './helpers/sketcherActions.js';
const n=(x,y=0,extra={})=>({pos:[x,y,0],type:'free',...extra});
const p=(id,a,b)=>({id,startNode:a,endNode:b,properties:{type:'PIPE',od_mm:114.3,wall_mm:6.02,material:'A106'}});
const gap=()=>({version:1,nodes:{A:n(0),B:n(100),C:n(100.5),D:n(200)},segments:[p('P','A','B'),p('Q','C','D')]});
const read=page=>page.evaluate(()=>{const s=window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__.getState();return {nodes:s.nodes,segments:s.segments,sourceModel:s.sourceModel,revision:s.modelRevision,past:s.history.past.length,future:s.history.future.length,diagnostics:s.topologyDiagnostics,plan:s.repairPreview?{eligible:s.repairPreview.pairs.length,rejected:s.repairPreview.rejected.length}:null};});
const invariant=({nodes,segments,sourceModel,revision,past,future})=>({nodes,segments,sourceModel,revision,past,future});
const geometry=({nodes,segments,sourceModel})=>({nodes,segments,sourceModel});
async function boot(page,graph){
 await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await openApp(page);await openSketcher(page);
 await page.getByTestId('sketcher-native-file-input').setInputFiles({name:'p0.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(graph))});
 await expect.poll(async()=>Object.keys((await read(page)).nodes).length).toBe(Object.keys(graph.nodes).length);
}
test('actual P0 toolbar refusal retains protected anchor and source support',async({page},info)=>{
 const graph=gap();graph.nodes.C=n(100.5,0,{type:'anchor',supportType:'anchor',restraint:{x:true,y:true,z:true},meta:{sourceSupportRecords:['R1']}});
 await boot(page,graph);const before=await read(page);
 await page.getByTestId('sketcher-auto-connect').click();await expect(page.getByTestId('sketcher-repair-preview')).toContainText('PROTECTED_OR_NONPIPE');
 const after=await read(page);expect(invariant(after)).toEqual(invariant(before));expect(after.plan.eligible).toBe(0);
 await expect(page.getByTestId('sketcher-apply-repair')).toBeDisabled();await info.attach('protected-support',{body:await page.screenshot(),contentType:'image/png'});
});
test('actual P0 tiny pipe survives preview and false bend refuses',async({page})=>{
 const graph={version:1,nodes:{A:n(0),B:n(.5),C:n(200)},segments:[p('P','A','B'),p('Q','B','C')]};
 await boot(page,graph);let before=await read(page);
 await page.getByTestId('sketcher-auto-connect').click();await expect(page.getByTestId('sketcher-repair-preview')).toContainText('0 eligible');expect(invariant(await read(page))).toEqual(invariant(before));
 await page.getByRole('button',{name:'Cancel repair'}).click();
 // Deterministic selection seed; the actual production button dispatches command.
 await page.evaluate(()=>window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__.getState().setSelectedNodeId('B'));
 before=await read(page);await page.getByTestId('sketcher-convert-bend').click();await expect(page.getByTestId('topology-diagnostics-panel')).toContainText('PHYSICAL_FITTING_REQUIRED');expect(invariant(await read(page))).toEqual(invariant(before));
});
test('actual valid reviewed repair: no change on preview, selected apply, exact undo and redo',async({page},info)=>{
 await boot(page,gap());const before=await read(page);
 await page.getByTestId('sketcher-auto-connect').click();const preview=page.getByTestId('sketcher-repair-preview');
 await expect(preview).toContainText('1 eligible');expect(invariant(await read(page))).toEqual(invariant(before));
 await preview.getByRole('checkbox').check();await info.attach('reviewed-free-end-preview',{body:await page.screenshot(),contentType:'image/png'});
 await page.getByTestId('sketcher-apply-repair').click();const after=await read(page);expect(after.nodes.C).toBeUndefined();expect(after.segments).toHaveLength(2);expect(after.revision).toBe(before.revision+1);expect(after.past).toBe(before.past+1);
 await page.getByRole('button',{name:'Undo edit'}).click();expect(geometry(await read(page))).toEqual(geometry(before));
 await page.getByRole('button',{name:'Redo edit'}).click();expect(geometry(await read(page))).toEqual(geometry(after));
});
test('failed candidate payload via production commit action is diagnostics-only',async({page})=>{
 await boot(page,gap());const before=await read(page);
 await page.evaluate(()=>{const s=window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__.getState();s.applyDraftingCommandResult({ok:false,command:'CONVERT_BEND',nodes:{...s.nodes,B:{...s.nodes.B,type:'elbow'}},segments:[],diagnostics:[{severity:'error',code:'ADVERSE_FIXTURE',message:'Failed candidate'}]});});
 await expect(page.getByTestId('topology-diagnostics-panel')).toContainText('ADVERSE_FIXTURE');expect(invariant(await read(page))).toEqual(invariant(before));
});

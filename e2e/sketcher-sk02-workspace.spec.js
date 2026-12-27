import {test,expect} from '@playwright/test';
import {openApp,openSketcher} from './helpers/appNavigation.js';
import {enableE2EMode} from './helpers/sketcherActions.js';
const graph={version:1,nodes:{N1:{pos:[0,0,0],type:'free'},N2:{pos:[100,0,0],type:'free'},N10:{pos:[200,0,0],type:'free'}},segments:[{id:'P1',startNode:'N1',endNode:'N2',properties:{type:'PIPE'}},{id:'P2',startNode:'N2',endNode:'N10',properties:{type:'PIPE'}}]};
const read=page=>page.evaluate(()=>{const s=window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__.getState();return {nodes:s.nodes,segments:s.segments,revision:s.modelRevision,past:s.history.past.length,mode:s.interactionMode,selected:s.selectedNodeId,tool:s.activeTool,drawing:s.draftingState.isDrawing,preview:s.transformPreview};});
const immutable=s=>({nodes:s.nodes,segments:s.segments,revision:s.revision,past:s.past});
test('View mode protects production state, keyboard works, Escape cancels input draft',async({page},info)=>{
 await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await openApp(page);await openSketcher(page);
 await page.getByTestId('sketcher-native-file-input').setInputFiles({name:'workspace.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(graph))});
 await expect.poll(async()=>Object.keys((await read(page)).nodes).length).toBe(3);
 const base=await read(page);
 await page.getByTestId('sketcher-mode-view').click();
 await expect(page.getByRole('button',{name:'Draw Pipe',exact:true})).toBeDisabled();
 await page.getByTestId('sketcher-main-canvas').focus();await page.keyboard.press('Home');expect((await read(page)).selected).toBe('N1');
 await page.keyboard.press('PageDown');expect((await read(page)).selected).toBe('N2');
 await page.keyboard.press('End');expect((await read(page)).selected).toBe('N10');
 await page.keyboard.press('PageUp');expect((await read(page)).selected).toBe('N2');await page.keyboard.press('Delete');
 await page.evaluate(()=>{const st=window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__;st.getState().deleteNode('N2');st.setState({nodes:{},segments:[]});});
 expect(immutable(await read(page))).toEqual(immutable(base));await info.attach('read-only',{body:await page.screenshot(),contentType:'image/png'});
 await page.getByTestId('sketcher-mode-edit').click();await page.getByRole('button',{name:'Draw Pipe',exact:true}).click();
 await page.getByTestId('sketcher-typed-coordinate').fill('10,20,30');await page.getByTestId('sketcher-typed-coordinate').press('Escape');
 expect((await read(page)).tool).toBe('select');expect((await read(page)).drawing).toBe(false);expect(immutable(await read(page))).toEqual(immutable(base));
 await page.getByTestId('sketcher-main-canvas').focus();await page.keyboard.press('Home');expect((await read(page)).selected).toBe('N1');
 await page.keyboard.press('End');expect((await read(page)).selected).toBe('N10');await page.keyboard.press('Delete');expect((await read(page)).nodes.N10).toBeUndefined();
 await page.getByRole('button',{name:'Undo edit'}).click();expect((await read(page)).nodes).toEqual(base.nodes);
 for(const viewport of [{width:1920,height:1080},{width:1152,height:720},{width:960,height:600}]){
   await page.setViewportSize(viewport);const work=page.getByTestId('sketcher-workspace');
   const fits=await work.evaluate(el=>el.scrollWidth<=el.clientWidth+2);expect(fits).toBeTruthy();
   await expect(page.getByTestId('sketcher-mode-edit')).toBeVisible();
   await info.attach('workspace-'+viewport.width,{body:await page.screenshot(),contentType:'image/png'});
 }
});

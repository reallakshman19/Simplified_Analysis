import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { openApp, openSketcher } from './helpers/appNavigation.js';
import { enableE2EMode } from './helpers/sketcherActions.js';

// Real-source viewport exercise, not the production staged JSON import benchmark.
// All nonzero APOS/LPOS records are represented directly, without assuming cross-branch topology.
const fixture=JSON.parse(readFileSync(new URL('../benchmarks/ATTRIBUTE-AML_ASIM-1835_managed_stage_enriched_stage.json',import.meta.url),'utf8'));
const graph=()=>{
  const nodes={},segments=[];
  for(const [bi,b] of fixture.objects.entries())for(const [ci,c] of b.children.entries()){
    const id='A'+bi+'-'+ci;
    const a=c.attributes.APOS,bp=c.attributes.LPOS;
    if(!a||!bp)continue;
    const p=[a.x,a.y,a.z],q=[bp.x,bp.y,bp.z];
    nodes[id+'a']={pos:p,type:'free'};
    if(p.every((v,i)=>v===q[i]))continue;
    nodes[id+'b']={pos:q,type:'free'};
    segments.push({id,startNode:id+'a',endNode:id+'b',properties:{type:c.type,bore:c.enrichedAttributes?.nominalBoreMm,od_mm:c.enrichedAttributes?.pipeOdMm}});
  }
  return {nodes,segments};
};
for(const viewport of [{width:1366,height:768},{width:1920,height:1080}]){
  test('ASIM real-source viewport operations '+viewport.width,async({page},testInfo)=>{
    test.setTimeout(180000);
    await page.setViewportSize(viewport);
    await enableE2EMode(page);await openApp(page);await openSketcher(page);
    const data=graph();
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    const loadStart=Date.now();
    await page.evaluate(g=>{const s=window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__;s.setState(g);s.getState().triggerAutoCenter();},data);
    const hud=page.getByTestId('sketcher-view-hud');
    await expect(hud).toContainText(Object.keys(data.nodes).length+' nodes / '+data.segments.length+' segments');
    await page.locator('canvas').first().evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    const times={projectionLoadMs:Date.now()-loadStart,views:[]};
    const snapshot=()=>page.evaluate(()=>{const s=window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__.getState();return JSON.stringify([s.nodes,s.segments]);});
    const before=await snapshot();
    for(const v of ['XY','XZ','YZ','ISO','Perspective']){
      const t=Date.now();await page.getByTestId('sketcher-view-'+v).click();await expect(hud).toContainText(v);
      await page.locator('canvas').first().evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
      times.views.push({view:v,ms:Date.now()-t});
      await testInfo.attach('asim-'+viewport.width+'-'+v,{body:await page.screenshot(),contentType:'image/png'});
    }
    await page.getByTestId('sketcher-fit-all').click();
    await page.getByTestId('sketcher-orbit-mode').click();
    const canvas=page.locator('canvas').first();const r=await canvas.boundingBox();
    await page.mouse.move(r.x+r.width/2,r.y+r.height/2);await page.mouse.down();await page.mouse.move(r.x+r.width/2+60,r.y+r.height/2+40,{steps:8});await page.mouse.up();
    await page.getByTestId('sketcher-orbit-mode').click();
    await page.getByTestId('sketcher-box-select').click();
    await page.mouse.move(r.x+20,r.y+100);await page.mouse.down();await page.mouse.move(r.x+r.width-20,r.y+r.height-70,{steps:8});await page.mouse.up();
    const selected=await page.evaluate(()=>window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__.getState().selectedItems);
    expect(selected.nodes.length+selected.segments.length).toBeGreaterThan(0);
    await page.getByTestId('sketcher-fit-selection').click();
    expect(await snapshot()).toEqual(before);
    expect(errors).toEqual([]);
    await testInfo.attach('asim-sk01-viewport-timings',{body:JSON.stringify({viewport,...times,scope:'real source projection; excludes staged import'},null,2),contentType:'application/json'});
    await testInfo.attach('asim-sk01-viewport',{body:await page.screenshot(),contentType:'image/png'});
  });
}

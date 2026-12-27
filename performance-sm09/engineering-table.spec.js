import {test,expect} from '@playwright/test';
import {writeFileSync,mkdirSync} from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {enableE2EMode} from '../e2e/helpers/sketcherActions.js';
import {openSketcher} from '../e2e/helpers/appNavigation.js';
import {SIZES,COMMON_HEADERS,tableFixture,operationPlan,summary} from './tableFixture.mjs';
const size=Number(process.env.SM09_SIZE),baseline=process.env.SM09_BASELINE_URL,candidate=process.env.SM09_CANDIDATE_URL,out=process.env.SM09_OUTPUT??'sm09-table-perf';
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const metricNames=['TaskDuration','ScriptDuration','LayoutDuration','RecalcStyleDuration','JSHeapUsedSize','Nodes','LayoutCount','RecalcStyleCount'];
const metrics=async cdp=>Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m=>[m.name,m.value]));
const heap=async cdp=>(await cdp.send('Runtime.getHeapUsage')).usedSize;
const frames=page=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(a=>requestAnimationFrame(b=>resolve(b-a)))));
const modelHash=page=>page.evaluate(async()=>{
 const s=window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__.getState(),text=JSON.stringify({nodes:s.nodes,segments:s.segments,sourceModel:s.sourceModel,sketchCaseProfile:s.sketchCaseProfile});
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
 return {sha256:Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join(''),revision:s.modelRevision,members:s.segments.length,nodes:Object.keys(s.nodes).length};
});
const pinModel=page=>page.evaluate(()=>{
 const s=window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__.getState();window.__SM09_MODEL__={nodes:s.nodes,segments:s.segments,sourceModel:s.sourceModel,sketchCaseProfile:s.sketchCaseProfile,history:s.history,modelRevision:s.modelRevision};
});
const resetRender=page=>page.evaluate(()=>{window.__SM09_RENDER__={batches:0,records:0,addedRows:0,removedRows:0};});
const observe=page=>page.evaluate(()=>{
 const table=document.querySelector('[data-testid="engineering-table"] table');
 if(!table)throw Error('Missing engineering table');
 window.__SM09_RENDER__={batches:0,records:0,addedRows:0,removedRows:0};
 const trCount=n=>n.nodeType===1?(n.matches('tr')?1:n.querySelectorAll('tr').length):0;
 new MutationObserver(records=>{
  const body=table.tBodies[0],events=records.filter(r=>body&&(r.target===body||body.contains(r.target)));
  if(!events.length)return;
  const counts=window.__SM09_RENDER__;counts.batches++;counts.records+=events.length;
  for(const r of events){for(const n of r.addedNodes)counts.addedRows+=trCount(n);for(const n of r.removedNodes)counts.removedRows+=trCount(n);}
 }).observe(table,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['class','data-testid']});
});
const capture=page=>page.evaluate(headers=>{
 const section=document.querySelector('[data-testid="engineering-table"]'),table=section?.querySelector('table');
 if(!table)throw Error('Engineering table not rendered');
 const text=x=>x.textContent.trim().replace(/\s+/g,' ');
 const names=Array.from(table.querySelectorAll('thead th'),text).map(n=>n.startsWith('Effective ')?'Effective input':n);
 const indices=headers.map(h=>{const i=names.indexOf(h);if(i<0||names.lastIndexOf(h)!==i)throw Error('Missing/ambiguous common column: '+h);return i;});
 const rows=Array.from(table.querySelectorAll('tbody tr')).map(r=>({id:r.getAttribute('data-testid').replace('engineering-row-',''),cells:indices.map(i=>text(r.cells[i]))}));
 const spans=Array.from(section.querySelectorAll('span'),text),counter=spans.find(x=>/^\d+ rows · \d+ checked/.test(x)),pageCounter=spans.find(x=>/^\d+\/\d+$/.test(x));
 if(!counter||!pageCounter)throw Error('Missing actual table count/page witness');
 const [page,pages]=pageCounter.split('/').map(Number);
 const s=window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__.getState(),pin=window.__SM09_MODEL__;
 return {rows,total:Number(counter.split(' ')[0]),page,pages,selected:s.selectedSegmentId??null,render:{...window.__SM09_RENDER__},modelRefsUnchanged:Object.entries(pin).every(([k,v])=>s[k]===v)};
},COMMON_HEADERS);
function verify(snapshot,expected,label){
 expect(snapshot.rows.map(r=>r.id),label+' ordered IDs').toEqual(expected.ids);
 expect(snapshot.total,label+' row count').toBe(expected.total);expect(snapshot.page,label+' current page').toBe(expected.page);expect(snapshot.pages,label+' pages').toBe(expected.pages);
 expect(snapshot.selected,label+' exact selection').toBe(expected.selected);expect(snapshot.modelRefsUnchanged,label+' unchanged model/history references').toBe(true);
 expect(snapshot.rows.length,label+' DOM row cap').toBeLessThanOrEqual(20);
}
async function drive(table,step){
 if(step.action==='sort')return table.getByLabel('Engineering sort').selectOption(step.value);
 if(step.action==='filter')return table.getByLabel('Filter engineering rows').fill(step.value);
 if(step.action==='page')return table.getByRole('button',{name:step.value==='next'?'Next':'Previous',exact:true}).click();
 if(step.action==='pick')return table.getByTestId('engineering-row-'+step.value).getByRole('button',{name:step.value,exact:true}).click();
 throw Error('Unknown action '+step.action);
}
async function variant(browser,url,name,fixture,plan,info){
 const context=await browser.newContext({viewport:{width:1440,height:900}}),page=await context.newPage();
 const errors=[],rows=[];let cdp;page.on('pageerror',e=>errors.push(e.message));await enableE2EMode(page);
 try{
  await page.goto(url);await openSketcher(page);const begin=performance.now();
  await page.getByTestId('sketcher-native-file-input').setInputFiles({name:'sm09-'+size+'.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(fixture))});
  await expect(page.getByTestId('sketcher-view-hud')).toContainText(size+' segments',{timeout:120000});await frames(page);
  const importMs=performance.now()-begin,initialModel=await modelHash(page);expect(initialModel.members).toBe(size);expect(initialModel.nodes).toBe(size+size/50);
  await pinModel(page);cdp=await context.newCDPSession(page);await cdp.send('Performance.enable');await cdp.send('HeapProfiler.collectGarbage');const heapBeforeOpen=await heap(cdp);
  const start=performance.now();await page.getByTestId('sketcher-engineering-table-toggle').click();const table=page.getByTestId('engineering-table');await expect(table).toBeVisible({timeout:120000});const actionMs=performance.now()-start;
  const raf=await frames(page),settledMs=performance.now()-start;await observe(page);const first=await capture(page);verify(first,plan.initial,name+' opening table');
  const mount={actionMs,settledMs,rafMs:raf,heapBeforeOpen,heapAfterOpen:await heap(cdp),rowCount:first.rows.length,rows:first.rows,orderedIdSha256:hash(first.rows.map(r=>r.id)),commonCellSha256:hash(first.rows)};
  for(const step of plan.steps){
   await resetRender(page);const prev=await metrics(cdp),t=performance.now();
   await drive(table,step);const actionMs=performance.now()-t,rafMs=await frames(page),settledMs=performance.now()-t;
   const snapshot=await capture(page);verify(snapshot,step.expected,name+' operation '+step.index);
   const next=await metrics(cdp),heapBytes=await heap(cdp);
   rows.push({index:step.index,action:step.action,value:step.value,actionKey:step.actionKey,phase:step.phase,actionMs,settledMs,rafMs,heapBytes,rowCount:snapshot.rows.length,total:snapshot.total,page:snapshot.page,pages:snapshot.pages,selected:snapshot.selected,render:snapshot.render,delta:Object.fromEntries(metricNames.map(n=>[n,(next[n]??0)-(prev[n]??0)])),orderedIdSha256:hash(snapshot.rows.map(r=>r.id)),commonCellSha256:hash(snapshot.rows),commonRows:snapshot.rows});
  }
  const finalModel=await modelHash(page);expect(finalModel).toEqual(initialModel);expect(rows).toHaveLength(100);expect(errors).toEqual([]);
  await info.attach(name+'-final-table',{body:await page.screenshot(),contentType:'image/png'});
  return {name,size,browser:browser.version(),viewport:{width:1440,height:900},fixtureSha256:hash(fixture),commonHeaders:COMMON_HEADERS,importMs,mount,initialModel,finalModel,modelUnchanged:true,errors,summary:summary(rows),rows};
 }finally{
  mkdirSync(out,{recursive:true});
  // Preserve partial actual measurements on failure, never fabricate a pair.
  writeFileSync(path.join(out,name+'-partial.json'),JSON.stringify({name,size,completedOperations:rows.length,rows,errors},null,2));
  if(cdp)await cdp.detach().catch(()=>{});await context.close();
 }
}
test('SM09 exact SM06 vs SM07 same-runner production Engineering Table pair',async({browser},info)=>{
 test.setTimeout(50*60*1000);if(!SIZES.includes(size)||!baseline||!candidate)throw Error('Pinned pair URLs and supported size required');
 mkdirSync(out,{recursive:true});const fixture=tableFixture(size),plan=operationPlan(fixture),order=size===10000?['candidate','baseline']:['baseline','candidate'],results={};
 for(const name of order){results[name]=await variant(browser,name==='baseline'?baseline:candidate,name,fixture,plan,info);writeFileSync(path.join(out,name+'.json'),JSON.stringify(results[name],null,2));}
 const b=results.baseline,c=results.candidate;expect(b.browser).toBe(c.browser);expect(b.fixtureSha256).toBe(c.fixtureSha256);expect(b.initialModel.sha256).toBe(c.initialModel.sha256);expect(b.initialModel.members).toBe(c.initialModel.members);expect(b.initialModel.nodes).toBe(c.initialModel.nodes);expect(b.mount.rows).toEqual(c.mount.rows);
 const compare=r=>r.rows.map(x=>({index:x.index,action:x.action,value:x.value,selected:x.selected,total:x.total,page:x.page,pages:x.pages,commonRows:x.commonRows,orderedIdSha256:x.orderedIdSha256,commonCellSha256:x.commonCellSha256}));
 expect(compare(c)).toEqual(compare(b));
 const pair={size,order,sourcePair:{baseline:'24d1772fa2b3617e22765231794471311567c1fe',candidate:'7f6bed545539a4264d1b2afb5dcf3ffcd3fa8307'},fixtureSha256:b.fixtureSha256,browser:b.browser,initialModels:{baseline:b.initialModel,candidate:c.initialModel},exactModelRestoration:true,orderedIdsAndCommonCellsParity:true,independentExpectedIdPages:101,commonHeaders:COMMON_HEADERS,baseline:{mount:b.mount,summary:b.summary},candidate:{mount:c.mount,summary:c.summary},notes:['First-use is first occurrence of an action key in a newly mounted table; warm is repeat. Cold mount separately measured; not a claim about disk-cache/startup beyond this paired context.','Action latency includes Playwright transport; settled latency includes two requestAnimationFrame callbacks. DOM mutation batches and rendered rows are observed, not internal React render counts. Heap is sampled CDP JS heap, not whole-process peak.','One sequential pair per size, no browser execution outside these pinned builds, no engineering release inference.']};
 writeFileSync(path.join(out,'pair.json'),JSON.stringify(pair,null,2));console.log('SM09_PAIR '+JSON.stringify({...pair,baseline:{summary:b.summary,mount:{...b.mount,rows:undefined}},candidate:{summary:c.summary,mount:{...c.mount,rows:undefined}}}));
});

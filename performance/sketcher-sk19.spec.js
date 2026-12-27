import {test,expect} from '@playwright/test';
import {enableE2EMode} from '../e2e/helpers/sketcherActions.js';
import {openSketcher} from '../e2e/helpers/appNavigation.js';
import {writeFileSync,mkdirSync} from 'node:fs';
import path from 'node:path';
const size=Number(process.env.SK19_SIZE),baseline=process.env.SK19_BASELINE_URL,candidate=process.env.SK19_CANDIDATE_URL;
const out=process.env.SK19_OUTPUT??'sk19-perf';
const percentile=(xs,p)=>xs.slice().sort((a,b)=>a-b)[Math.ceil(xs.length*p)-1];
function stressGraph(count){
 const nodes={},segments=[],branches=[];
 for(let i=0;i<count;i++){
  const branch=Math.floor(i/50),k=i%50,id='ST'+branch;
  if(k===0){branches.push({id,name:'Generated stress route '+branch});nodes[id+'-N0']={pos:[0,(branch%50)*1000,Math.floor(branch/50)*1000],type:'free',meta:{sourceBranchId:id}};}
  nodes[id+'-N'+(k+1)]={pos:[(k+1)*1000,(branch%50)*1000,Math.floor(branch/50)*1000],type:'free',meta:{sourceBranchId:id}};
  segments.push({id:'S'+i,startNode:id+'-N'+k,endNode:id+'-N'+(k+1),properties:{type:'PIPE',sourceBranchId:id}});
 }
 return {version:1,nodes,segments,sourceModel:{schema:'generated-stress-benchmark/v1',branches,records:[],links:[]}};
}
const metrics=async cdp=>Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m=>[m.name,m.value]));
const metricNames=['TaskDuration','ScriptDuration','LayoutDuration','RecalcStyleDuration','JSHeapUsedSize','Nodes','LayoutCount','RecalcStyleCount'];
const frameSample=page=>page.locator('canvas').first().evaluate(()=>new Promise(resolve=>{const values=[];let prev;const frame=t=>{if(prev!==undefined)values.push(t-prev);prev=t;if(values.length===3)resolve(values);else requestAnimationFrame(frame);};requestAnimationFrame(frame);}));
const modelMatches=page=>page.evaluate(()=>{const s=window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__.getState();return JSON.stringify({nodes:s.nodes,segments:s.segments})===window.__SK19_ORIGINAL__;});
function summarize(rows){
 const all={operations:rows.length,wallP50Ms:percentile(rows.map(r=>r.wallMs),.5),wallP95Ms:percentile(rows.map(r=>r.wallMs),.95),rafP95Ms:percentile(rows.flatMap(r=>r.raf),.95),heapPeakBytes:Math.max(...rows.map(r=>r.heapBytes))};
 const actions=Object.fromEntries([...new Set(rows.map(r=>r.action))].map(name=>{const rs=rows.filter(r=>r.action===name);return [name,{count:rs.length,wallP95Ms:percentile(rs.map(r=>r.wallMs),.95),rafP95Ms:percentile(rs.flatMap(r=>r.raf),.95),taskMs:rs.reduce((a,r)=>a+(r.delta.TaskDuration??0)*1000,0),scriptMs:rs.reduce((a,r)=>a+(r.delta.ScriptDuration??0)*1000,0)}];}));
 return {...all,actions};
}
async function runVariant(browser,variant,url,fixture,info){
 const ctx=await browser.newContext({viewport:{width:1440,height:900}}),page=await ctx.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));await enableE2EMode(page);
 let cdp,profileStarted=false;const rows=[],supplement=[];
 try{
  await page.goto(url);await openSketcher(page);const t0=Date.now();
  await page.getByTestId('sketcher-native-file-input').setInputFiles({name:'sk19-'+size+'.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(fixture))});
  await expect(page.getByTestId('sketcher-view-hud')).toContainText(size+' segments',{timeout:120000});
  await page.getByLabel('Viewport spatial batch size').fill('1024');await frameSample(page);
  const importMs=Date.now()-t0;
  await page.evaluate(()=>{const s=window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__.getState();window.__SK19_ORIGINAL__=JSON.stringify({nodes:s.nodes,segments:s.segments});});
  const tree=page.getByTestId('sketcher-model-explorer');if(await tree.getAttribute('aria-pressed')!=='true')await tree.click();await page.getByLabel('Search branches').fill('ST0');const select=page.getByTestId('sketcher-select-branch-ST0');
  cdp=await ctx.newCDPSession(page);await cdp.send('Performance.enable');await cdp.send('Profiler.enable');await cdp.send('Profiler.setSamplingInterval',{interval:2000});await cdp.send('Profiler.start');profileStarted=true;
  async function measure(action,run,target=rows,viewport=page.viewportSize().width){
   const previous=await metrics(cdp),start=Date.now();await run();const raf=await frameSample(page),wallMs=Date.now()-start,next=await metrics(cdp),heap=await cdp.send('Runtime.getHeapUsage');
   const delta=Object.fromEntries(metricNames.map(n=>[n,(next[n]??0)-(previous[n]??0)]));target.push({action,viewport,wallMs,raf,heapBytes:heap.usedSize,delta});
  }
  const move=async()=>{const summary=page.getByText(/Move selection \(/);if(!(await page.getByRole('button',{name:'Preview translation'}).isVisible()))await summary.click();for(const [axis,value] of [['X','10'],['Y','20'],['Z','30']])await page.getByLabel('Move '+axis+' mm').fill(value);await page.getByRole('button',{name:'Preview translation'}).click();await expect(page.getByTestId('sketcher-transform-preview')).toBeVisible();};
  const views=['XY','XZ','YZ','ISO','Perspective'];
  for(const viewport of [{width:1440,height:900},{width:1920,height:1080}]){
   await page.setViewportSize(viewport);
   for(let i=0;i<5;i++){
    const actions=[['view',()=>page.getByTestId('sketcher-view-'+views[i]).click()],['select',()=>select.click()],['isolate',()=>page.getByTestId('sketcher-isolate-branch-ST0').click()],['show-all',()=>page.getByTestId('sketcher-show-all-branches').click()],['select',()=>select.click()],['preview-translate',move],['apply',()=>page.getByRole('button',{name:'Apply preview'}).click()],['undo',()=>page.getByRole('button',{name:'Undo edit'}).click()],['redo',()=>page.getByRole('button',{name:'Redo edit'}).click()],['undo',()=>page.getByRole('button',{name:'Undo edit'}).click()]];
    for(const [action,run] of actions){await measure(action,run,rows,viewport.width);if(action==='apply'||action==='redo'){expect(await page.evaluate(()=>window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__.getState().nodes['ST0-N0'].pos)).toEqual([10,20,30]);expect(await modelMatches(page)).toBe(false);}}
    expect(await modelMatches(page)).toBe(true);
   }
   await info.attach(variant+'-'+viewport.width,{body:await page.screenshot(),contentType:'image/png'});
  }
  expect(rows).toHaveLength(100);expect(await modelMatches(page)).toBe(true);
  // Supplemental, separately reported: actual capped all-label renderer and
  // raycast picks on visible isolated branch. No inferred geometry or click retries.
  await page.getByTestId('sketcher-view-XY').click();await page.getByTestId('sketcher-fit-all').click();await frameSample(page);
  for(let i=0;i<3;i++){
   await measure('labels-all',()=>page.getByRole('button',{name:'Labels: selected',exact:true}).click(),supplement);
   await measure('labels-view',()=>page.getByTestId('sketcher-view-'+(i%2?'XY':'ISO')).click(),supplement);
   await measure('labels-selected',()=>page.getByRole('button',{name:'Labels: all',exact:true}).click(),supplement);
  }
  await page.getByTestId('sketcher-isolate-branch-ST0').click();await page.getByTestId('sketcher-view-XY').click();await page.getByTestId('sketcher-fit-all').click();await frameSample(page);
  await page.waitForFunction(()=>typeof window.__SKETCHER_PROJECT_POINT__==='function');
  for(const n of [10,20,30,40,45]){
   const xy=await page.evaluate(pos=>window.__SKETCHER_PROJECT_POINT__(pos),[n*1000,0,0]);
   await measure('isolated-pick',()=>page.mouse.click(xy.x,xy.y),supplement);
   await expect.poll(()=>page.evaluate(()=>window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__.getState().selectedNodeId),{timeout:3000}).toBe('ST0-N'+n);
  }
  expect(await modelMatches(page)).toBe(true);await info.attach(variant+'-isolation-pick',{body:await page.screenshot(),contentType:'image/png'});
  const {profile}=await cdp.send('Profiler.stop');profileStarted=false;
  const record={variant,size,importMs,summary:summarize(rows),supplement:summarize(supplement),exactRestoration:true,errors,rows,supplementRows:supplement,browser:browser.version()};
  mkdirSync(out,{recursive:true});writeFileSync(path.join(out,variant+'.json'),JSON.stringify(record,null,2));writeFileSync(path.join(out,variant+'.cpuprofile'),JSON.stringify(profile));expect(errors).toEqual([]);
  console.log('SK19_TIMING '+JSON.stringify({...record,rows:undefined,supplementRows:undefined}));return record;
 }finally{if(cdp){if(profileStarted)await cdp.send('Profiler.stop').catch(()=>{});await cdp.detach().catch(()=>{});}await ctx.close();}
}
test('SK19 same-runner matched production browsers',async({browser},info)=>{
 test.setTimeout(45*60*1000);if(![1000,10000,50000].includes(size)||!baseline||!candidate)throw Error('Pinned pair URLs and supported size required.');
 const fixture=stressGraph(size),order=size===10000?['candidate','baseline']:['baseline','candidate'],results={};
 for(const v of order)results[v]=await runVariant(browser,v,v==='baseline'?baseline:candidate,fixture,info);
 expect(results.baseline.browser).toBe(results.candidate.browser);expect(results.baseline.summary.operations).toBe(100);expect(results.candidate.summary.operations).toBe(100);
 const paired={size,order,baseline:results.baseline.summary,candidate:results.candidate.summary,baselineSupplement:results.baseline.supplement,candidateSupplement:results.candidate.supplement,exactRestoration:true};
 writeFileSync(path.join(out,'pair.json'),JSON.stringify(paired,null,2));console.log('SK19_PAIR '+JSON.stringify(paired));
});

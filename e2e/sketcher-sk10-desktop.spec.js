import {test,expect,chromium} from '@playwright/test';import {mkdtemp,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import path from 'node:path';import {openApp,openSketcher} from './helpers/appNavigation.js';import {enableE2EMode} from './helpers/sketcherActions.js';
const fixture={version:1,projectFrame:{upAxis:'Z',lengthUnit:'mm'},nodes:{A:{pos:[-5000,0,0],type:'free'},B:{pos:[0,0,0],type:'free'},C:{pos:[5000,0,0],type:'free'}},segments:[{id:'P',startNode:'A',endNode:'B',properties:{type:'PIPE'}},{id:'Q',startNode:'B',endNode:'C',properties:{type:'PIPE'}}]};
async function importNative(page){await page.getByTestId('sketcher-native-file-input').setInputFiles({name:'zoom.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(fixture))});await expect(page.getByTestId('sketcher-view-hud')).toContainText('3 nodes / 2 segments');}
test('true browser tab zoom 100/125/150 and offline native recovery',async({baseURL},info)=>{
 test.setTimeout(180000);
 const profile=await mkdtemp(path.join(tmpdir(),'sa-qualification-')),ext=path.resolve('e2e/fixtures/zoom-extension');
 const context=await chromium.launchPersistentContext(profile,{channel:'chromium',headless:true,viewport:{width:1440,height:900},args:['--disable-extensions-except='+ext,'--load-extension='+ext]});
 try{const worker=context.serviceWorkers()[0]??await context.waitForEvent('serviceworker',{timeout:15000});const page=context.pages()[0]??await context.newPage();await enableE2EMode(page);await page.goto(baseURL);await openSketcher(page);await importNative(page);
  const witness=[],dpr0=await page.evaluate(()=>devicePixelRatio);
  for(const [width,height] of [[1440,900],[1920,1080]]){await page.setViewportSize({width,height});for(const z of [1,1.25,1.5]){
   const actual=await worker.evaluate(async factor=>{const tabs=await chrome.tabs.query({active:true});const tab=tabs.find(t=>t.url?.startsWith('http://localhost:'));if(!tab)throw Error('qualification tab unavailable');await chrome.tabs.setZoom(tab.id,factor);return chrome.tabs.getZoom(tab.id);},z);expect(actual).toBeCloseTo(z,5);
   await expect.poll(()=>page.evaluate(()=>devicePixelRatio),{timeout:10000,message:'Wait for true Chrome zoom renderer DPR to settle'}).toBeCloseTo(dpr0*z,2);await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));const m=await page.evaluate(()=>({dpr:devicePixelRatio,innerWidth,innerHeight,scrollWidth:document.documentElement.scrollWidth}));expect(m.dpr/dpr0).toBeCloseTo(z,2);
   await expect(page.getByTestId('sketcher-mode-view')).toBeVisible();await page.getByTestId('sketcher-mode-view').click();await page.getByTestId('sketcher-main-canvas').focus();await page.keyboard.press('Home');expect(await page.evaluate(()=>window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__.getState().selectedNodeId)).toBe('A');await page.getByTestId('sketcher-mode-edit').click();
   witness.push({width,height,requested:z,actual,...m});await info.attach('zoom-'+width+'-'+z,{body:await page.screenshot(),contentType:'image/png'});
  }}
  for(const colorScheme of ['light','dark']){await page.emulateMedia({colorScheme});await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));await info.attach('browser-prefers-'+colorScheme,{body:await page.screenshot(),contentType:'image/png'});}
  // No network is needed for a previously loaded native JSON file / local recovery.
  await context.setOffline(true);await page.getByText(/Local recovery/).click();await page.getByRole('button',{name:'Save recovery checkpoint'}).click();await expect(page.getByText('Recovery checkpoint saved on this device.')).toBeVisible();
  await page.getByRole('button',{name:'Preview recovery restore'}).click();await page.getByRole('button',{name:'Restore reviewed checkpoint'}).click();await expect(page.getByText('Recovered checkpoint; previous model remains in Undo.')).toBeVisible();
  await info.attach('true-zoom-evidence',{body:JSON.stringify(witness,null,2),contentType:'application/json'});console.log('SK10_TRUE_ZOOM '+JSON.stringify(witness));
 }finally{await context.close();await rm(profile,{recursive:true,force:true});}
});
test('paired baseline and candidate exact extension pointer paths, first and repeat',async({browser,baseURL},info)=>{
 test.skip(!process.env.SKETCHER_BASELINE_URL,'Requires pinned baseline URL');test.setTimeout(120000);const results=[];
 for(const [name,url] of [['baseline',process.env.SKETCHER_BASELINE_URL],['candidate',baseURL]]){const ctx=await browser.newContext({viewport:{width:1440,height:900}});const page=await ctx.newPage();await enableE2EMode(page);await page.goto(url);await openSketcher(page);await importNative(page);await page.getByTestId('sketcher-view-XY').click();await page.getByTestId('sketcher-fit-all').click();await page.waitForFunction(()=>typeof window.__SKETCHER_PROJECT_POINT__==='function');await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  for(let i=0;i<2;i++){await page.evaluate(()=>{window.sk10Counts={pointer:0,key:0};if(!window.sk10Bound){document.addEventListener('pointerdown',()=>window.sk10Counts.pointer++,true);document.addEventListener('keydown',()=>window.sk10Counts.key++,true);window.sk10Bound=true;}});
   const pickEnd=async()=>{await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));const point=await page.evaluate(()=>window.__SKETCHER_PROJECT_POINT__([5000,0,0]));await page.mouse.click(point.x,point.y);};
   let recovered=false;
   if(name==='baseline'){await page.getByRole('button',{name:'Draw Pipe',exact:true}).click();await pickEnd();}
   else{await pickEnd();const actions=page.getByTestId('sketcher-context-actions');if(!(await actions.isVisible())){recovered=true;await pickEnd();}await expect(actions).toContainText('C');await page.getByTestId('sketcher-context-pipe').click();}
   const field=page.getByTestId('sketcher-typed-coordinate');await field.click();await field.fill('7000,0,0');await page.getByRole('button',{name:'Commit point'}).click();await page.keyboard.press('Escape');
   const state=await page.evaluate(()=>{const s=window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__.getState();return {count:s.segments.length,end:Object.values(s.nodes).some(n=>n.pos[0]===7000&&n.pos[1]===0&&n.pos[2]===0),counts:window.sk10Counts};});expect(state.count).toBe(3);expect(state.end).toBe(true);results.push({name,session:i?'repeat':'first',recovered,...state.counts});await page.getByRole('button',{name:'Undo edit'}).click();await page.getByTestId('sketcher-fit-all').click();await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  }await ctx.close();}
 // Both paths genuinely perform identical geometry. Report measured improvement, even if zero/negative.
 await info.attach('paired-pointer-counts',{body:JSON.stringify(results,null,2),contentType:'application/json'});console.log('SK10_POINTER '+JSON.stringify(results));
});

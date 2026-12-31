import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';

const origin = process.env.ISO_PREVIEW_URL;
const out=process.env.ISO_STAGE_EVIDENCE || '/tmp/iso-parent-evidence';
if(!origin) throw Error('Set ISO_PREVIEW_URL to the opt-in SA dev server or served build.');
await mkdir(out,{recursive:true});
const browser = await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']}:{});
const results=[];
try {
 for(const [width,height] of [[1366,768],[390,844]]){
  const p=await browser.newPage({viewport:{width,height}});
  const errors=[],requestErrors=[],isoRequests=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.on('request',r=>{if(r.url().includes('/iso-draw-runtime/'))isoRequests.push(r.url())});
  p.on('response',r=>{if(r.status()>=400&&r.url().includes('/iso-draw-runtime/'))requestErrors.push([r.status(),r.url()])});
  await p.goto(origin);
  const nav=p.getByTestId('nav-tab-iso-draw-preview');
  await nav.waitFor();
  assert.equal(isoRequests.length,0,'Iso Draw assets must not load before selection.');
  await nav.click();
  const f=p.frameLocator('iframe[title="3D Iso Draw engineering migration preview"]');
  const loc=s=>f.locator(s);
  await loc('#iso3d-svg').waitFor();
  assert.equal(await loc('#iso3d-svg [data-seg-id]').count(),0);
  await loc('[data-iso-strip] [data-iso-toggle-edit-mode]').click();
  for (const [axis,len] of [['+X','3000'],['+Z','2000'],['+Y','2500']]) {
    if (!await loc('[data-iso-bottom-hud][data-iso-hud-state="route"]').count()) await loc('[data-iso-mode="DRAW"]').click();
    await loc('[data-iso-route-direction]').selectOption(axis);
    await loc('[data-iso-range-len]').fill(len);
    await loc('[data-iso-add-leg]').click();
  }
  assert.equal(await loc('#iso3d-svg [data-seg-id]').count(),5);
  const canvas=await loc('#iso3d-canvas-host').boundingBox();
  assert.ok(canvas.width>200 && canvas.height>100);
  await loc('#iso-focus-canvas').click();
  await p.waitForFunction(()=>{const f=document.querySelector('iframe[title="3D Iso Draw engineering migration preview"]');return f?.contentDocument?.body?.dataset.isoCanvasFocus==='true';});
  const focused=await loc('#iso3d-canvas-host').boundingBox();
  assert.ok(focused.height>canvas.height, 'Focus mode must reclaim real canvas height');
  if(width<500)assert.ok(focused.height>=400,'Mobile focus canvas must provide at least 400px height');
  await p.screenshot({path:out+'/'+width+'-focus-canvas.png'});
  assert.equal(await loc('[data-iso-action="save-project"]').isVisible(),false);
  await loc('#iso-focus-canvas').click();
  await loc('[data-iso-action="save-project"]').waitFor();
  await p.getByTestId('nav-tab-pcf').click();
  await p.getByTestId('tab-panel-pcf').waitFor();
  await p.locator('iframe[title="3D Iso Draw engineering migration preview"]').waitFor({state:'detached'});
  assert.equal(await p.locator('iframe[title="3D Iso Draw engineering migration preview"]').count(),0);
  await nav.click();
  await loc('#iso3d-svg [data-seg-id]').first().waitFor({state:'attached'});
  assert.equal(await loc('#iso3d-svg [data-seg-id]').count(),5);
  assert.deepEqual(errors,[]);assert.deepEqual(requestErrors,[]);
  await p.screenshot({path:out+'/'+width+'-sa-iso-tab.png'});
  results.push({width,height,canvas,focused,segments:5,switchedTabs:true,restored:true,isoRequests:isoRequests.length,errors,requestErrors});
  await p.close();
 }
} finally {await browser.close();await writeFile(out+'/parent-results.json',JSON.stringify(results,null,2));}
console.log(JSON.stringify(results,null,2));

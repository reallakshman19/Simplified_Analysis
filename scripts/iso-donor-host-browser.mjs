import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const origin=process.env.ISO_STAGE_URL;
if (!origin) throw Error('Set ISO_STAGE_URL to locally served donor staging host.');
const out=process.env.ISO_STAGE_EVIDENCE || '/tmp/iso-host-evidence';
await mkdir(out,{recursive:true});
const browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']}:{});
const results=[];
try {
  for (const [width,height] of [[1366,768],[390,844]]) {
    const context=await browser.newContext({viewport:{width,height},hasTouch:width<768});
    const p=await context.newPage(), errors=[], failed=[];
    p.on('pageerror',e=>errors.push(e.message));
    p.on('response',r=>{if(r.status()>=400)failed.push([r.status(),r.url()]);});
    const loc=s=>p.locator(s);
    await p.goto(origin);
    await loc('#iso3d-svg').waitFor();
    assert.equal(await loc('#iso3d-svg [data-seg-id]').count(),0);
    const blank=await loc('#iso3d-canvas-host').boundingBox();
    assert.ok(blank?.width>200 && blank?.height>100);
    await loc('[data-iso-strip] [data-iso-toggle-edit-mode]').click();
    for (const [axis,len] of [['+X','3000'],['+Z','2000'],['+Y','2500']]) {
      if (!await loc('[data-iso-bottom-hud][data-iso-hud-state="route"]').count()) await loc('[data-iso-mode="DRAW"]').click();
      await loc('[data-iso-route-direction]').selectOption(axis);
      await loc('[data-iso-range-len]').fill(len);
      await loc('[data-iso-add-leg]').click();
    }
    assert.equal(await loc('#iso3d-svg [data-seg-id]').count(),5);
    assert.equal(await loc('#iso3d-svg path.iso-elbow-arc').count(),2);
    const before = await p.evaluate(()=>JSON.parse(localStorage.getItem('simplified-analysis:iso-draw:session:v1')).doc);
    const download=p.waitForEvent('download');
    await loc('[data-iso-action="save-project"]').click();
    const saved=await download;
    await saved.saveAs(out+'/'+width+'-project.json');
    const project=JSON.parse(await readFile(out+'/'+width+'-project.json','utf8'));
    assert.equal(project.doc.segments.length,5);
    await p.reload();
    await loc('#iso3d-svg [data-seg-id]').first().waitFor({state:'attached'});
    assert.equal(await loc('#iso3d-svg [data-seg-id]').count(),5);
    const after=await p.evaluate(()=>JSON.parse(localStorage.getItem('simplified-analysis:iso-draw:session:v1')).doc);
    assert.deepEqual(after.nodes,before.nodes);
    assert.deepEqual(after.segments,before.segments);
    assert.deepEqual(errors,[]);assert.deepEqual(failed,[]);
    await p.screenshot({path:out+'/'+width+'-reopened.png'});
    results.push({width,height,blank,segments:5,elbows:2,saveReload:'PASS',errors,failed});
    await context.close();
  }
} finally {
  await browser.close();
  await writeFile(out+'/results.json',JSON.stringify(results,null,2));
}
console.log(JSON.stringify(results,null,2));

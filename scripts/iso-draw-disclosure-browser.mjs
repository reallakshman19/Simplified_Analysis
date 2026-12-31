import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
const url=process.env.ISO_STAGE_URL,out=process.env.ISO_STAGE_EVIDENCE??'/tmp/sa-disclosure';
if(!url)throw Error('Set ISO_STAGE_URL');
await mkdir(out,{recursive:true});
const b=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']}:{});
const page=await b.newPage({viewport:{width:390,height:844},hasTouch:true});
const errors=[];page.on('pageerror',e=>errors.push(e.message));
let release,seen;const held=new Promise(r=>release=r),routed=new Promise(r=>seen=r);
await page.route('**/data/db-index.json',async route=>{seen();await held;await route.continue();});
const loc=s=>page.locator(s).first();
try{
 await page.goto(url,{waitUntil:'domcontentloaded'});await loc('#iso3d-svg').waitFor();
 await routed;
 await loc('[data-iso-strip] [data-iso-toggle-edit-mode]').tap();
 await loc('[data-iso-mode="DRAW"]').tap();await loc('[data-iso-route-direction]').selectOption('+X');
 await loc('[data-iso-range-len]').fill('3000');await loc('[data-iso-add-leg]').tap();
 await loc('[data-iso-open="support"]').tap();
 await loc('[data-iso-sup-node]').selectOption('N2');
 const combo=loc('details:has([data-iso-support-preset="REST_GUIDE"])'),split=loc('details:has([data-iso-apply-split])');
 if(!await combo.evaluate(e=>e.open))await combo.locator('summary').tap();
 if(!await split.evaluate(e=>e.open))await split.locator('summary').tap();
 assert.equal(await combo.evaluate(e=>e.open),true);assert.equal(await split.evaluate(e=>e.open),true);
 const old=await combo.elementHandle();
 const response=page.waitForResponse(r=>r.url().includes('/data/db-index.json'));release();await response;
 await page.waitForFunction(e=>!e.isConnected,old);
 const a=await combo.evaluate(e=>e.open),c=await split.evaluate(e=>e.open);
 await page.screenshot({path:out+'/after-async-rerender.png'});
 await writeFile(out+'/disclosure.json',JSON.stringify({specialtyRetained:a,splitRetained:c,errors},null,2));
 if(process.env.ISO_EXPECT_LOST==='1'){assert.equal(a,false);assert.equal(c,false);console.log('Baseline loses both disclosures on asynchronous rerender');}
 else {
  assert.equal(a,true);assert.equal(c,true);
  // Actual user's next touch: apply selected specialty support.
  await loc('[data-iso-support-preset="REST_GUIDE"]').tap();
  assert.equal(await page.locator('#iso3d-svg [data-node-support="N2"][data-iso-vertical-lock="unilateral"]').count(),1);
  assert.deepEqual(errors,[]);console.log('Same-node async redraw retains disclosure and actual specialty support applies');
 }
}finally{release();await b.close();}

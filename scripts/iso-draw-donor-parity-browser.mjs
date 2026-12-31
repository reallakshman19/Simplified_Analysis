import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {exerciseIsoPlacement} from '../vendor/iso-draw/tests/iso-draw-placement-browser.mjs';
import {exerciseWt01FileJourney} from '../vendor/iso-draw/tests/iso-draw-browser-journeys.mjs';
import {mkdir,writeFile} from 'node:fs/promises';

const url=process.env.ISO_STAGE_URL,out=process.env.ISO_STAGE_EVIDENCE||'/tmp/iso-donor-parity';
if(!url)throw Error('Set ISO_STAGE_URL');
await mkdir(out,{recursive:true});
const browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']}:{});
const results=[];
try{
 for(const [width,height] of [[1366,768],[390,844]]){
  const context=await browser.newContext({viewport:{width,height},hasTouch:width<480});
  const p=await context.newPage(),errors=[],failed=[];
  p.on('pageerror',e=>errors.push(e.message));p.on('response',r=>{if(r.status()>=400&&r.url().includes('/iso-draw-runtime/'))failed.push([r.status(),r.url()]);});
  p.on('dialog',d=>/will replace your 3D Iso Draw sketch/.test(d.message())?d.accept():d.dismiss());
  await p.goto(url);await p.locator('#iso3d-svg').waitFor();
  try{
   // The donor exercise begins with Clear; load its own sample so Clear is
   // enabled. All subsequent test geometry is authored from the blank canvas.
   await p.locator('[data-iso-action="sample"]').click();
   await p.locator('#iso3d-svg [data-seg-id]').first().waitFor({state:'attached'});
   await exerciseIsoPlacement(p,out,width);
   assert.deepEqual(errors,[]);assert.deepEqual(failed,[]);
   results.push({journey:'donor placement',width,status:'PASS',errors,failed});
  }catch(e){await p.screenshot({path:out+'/'+width+'-placement-failure.png'});results.push({journey:'donor placement',width,status:'FAIL',error:e.message,errors,failed});}
  await context.close();
 }
 const p=await browser.newPage({viewport:{width:1366,height:768},hasTouch:true}),errors=[],failed=[];
 p.on('pageerror',e=>errors.push(e.message));p.on('response',r=>{if(r.status()>=400&&r.url().includes('/iso-draw-runtime/'))failed.push([r.status(),r.url()]);});
 p.on('dialog',d=>/will replace your 3D Iso Draw sketch/.test(d.message())?d.accept():d.dismiss());
 await p.goto(url);await p.locator('#iso3d-svg').waitFor();
 try{
   await exerciseWt01FileJourney(p,out);
   assert.deepEqual(errors,[]);assert.deepEqual(failed,[]);
   results.push({journey:'donor WT01 scoped edit roundtrip',status:'PASS',errors,failed});
 }catch(e){await p.screenshot({path:out+'/wt01-failure.png'});results.push({journey:'donor WT01 scoped edit roundtrip',status:'FAIL',error:e.message,errors,failed});}
}finally{await browser.close();console.log(JSON.stringify(results,null,2));await writeFile(out+'/donor-parity-results.json',JSON.stringify(results,null,2));}
assert.equal(results.filter(r=>r.status==='PASS').length,3);

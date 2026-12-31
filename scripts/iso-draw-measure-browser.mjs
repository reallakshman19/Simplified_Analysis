import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
const url=process.env.ISO_STAGE_URL,out=process.env.ISO_STAGE_EVIDENCE||'/tmp/iso-measure';
if(!url)throw Error('Set ISO_STAGE_URL');
await mkdir(out,{recursive:true});
const browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']}:{});
try{
 const p=await browser.newPage({viewport:{width:1366,height:768}});
 const errors=[],failed=[],solve=[];
 p.on('pageerror',e=>errors.push(e.message));
 p.on('response',r=>{if(r.status()>=400&&r.url().includes('/iso-draw-runtime/'))failed.push([r.status(),r.url()]);});
 p.on('request',r=>{if(r.url().includes('/isoSolveWorker.js'))solve.push(r.url());});
 const loc=s=>p.locator(s);
 await p.goto(url);await loc('#iso3d-svg').waitFor();
 assert.equal(await loc('#iso-measure').isDisabled(),true);
 await loc('[data-iso-strip] [data-iso-toggle-edit-mode]').click();
 for(const [axis,len] of [['+X','3000'],['+Y','4000']]){
   if(!await loc('[data-iso-bottom-hud][data-iso-hud-state="route"]').count())await loc('[data-iso-mode="DRAW"]').click();
   await loc('[data-iso-route-direction]').selectOption(axis);
   await loc('[data-iso-range-len]').fill(len);
   await loc('[data-iso-add-leg]').click();
 }
 async function save(name){
   const d=p.waitForEvent('download');await loc('[data-iso-action="save-project"]').click();
   await (await d).saveAs(out+'/'+name);return JSON.parse(await readFile(out+'/'+name,'utf8'));
 }
 const before=await save('before.json'),end=before.doc.nodes.find(n=>n.id===before.doc.activeNodeId);
 assert.deepEqual([end.x,end.y,end.z],[3000,4000,0]);
 await loc('#iso-measure').click();
 await loc('#iso3d-svg [data-iso-hit="node"][data-iso-hit-id="N1"]').first().click();
 await loc('#iso-measure-output').filter({hasText:'First node N1'}).waitFor();
 await loc('#iso-measure-id').fill(end.id);await loc('#iso-measure-pick').click();
 const text=await loc('#iso-measure-output').innerText();
 assert.match(text,/5000 mm chord/);assert.match(text,/ΔX 3000 · ΔY 4000 · ΔZ 0/);
 assert.equal(await loc('.sa-iso-measure-overlay line').count(),1);
 await p.screenshot({path:out+'/measure.png'});
 await loc('#iso-measure').click();
 assert.equal(await loc('.sa-iso-measure-overlay').count(),0);
 const after=await save('after.json');
 assert.deepEqual(after.doc,before.doc);
 assert.deepEqual(errors,[]);assert.deepEqual(failed,[]);
 await writeFile(out+'/measure-receipt.json',JSON.stringify({status:'PASS',nodePair:['N1',end.id],expectedChordMm:5000,readout:text,unchangedDoc:true,errors,failed,solverRequestsDuringTool:solve},null,2));
}finally{await browser.close();}

import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
const count=2400,out=resolve(process.env.ISO_STAGE_EVIDENCE??'iso-catalog-graph-evidence'),root=process.env.ISO_VIEWPORT_PAIR_URL;
if(!root&&!process.env.ISO_STAGE_URL)throw Error('Set ISO_STAGE_URL or ISO_VIEWPORT_PAIR_URL');
await mkdir(out,{recursive:true});
const nodes=[],segments=[];
for(let i=0;i<=count;i++){
 const r=Math.floor(i/60),c=i%60,x=(r%2===0?c:59-c)*1400,y=r*1800;
 nodes.push({id:'N'+i,x,y,z:0,meta:{}});
 if(i)segments.push({id:'S'+i,startNodeId:'N'+(i-1),endNodeId:'N'+i,type:'PIPE',diameter:114.3,thickness:6,material:'Carbon Steel',meta:i%7===0?{manualLock:true}:{}});
}
const doc={schema:'pipetools-iso3d-sketch/v1',unit:'mm',nextNodeSeq:count+1,nextSegSeq:count+1,nodes,segments,activeNodeId:'N0',selectedNodeId:null,selectedSegmentId:null,activeDefaults:{diameter:null,thickness:null,schedule:null,catalogRowId:null,material:null,process:{}},history:{past:[],future:[]}};
const file=out+'/fixture.json';await writeFile(file,JSON.stringify({schema:'pipetools-iso3d-project/v1',doc,drawingUpAxis:'Z',solverMode:'AUTO'}));
const browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox','--disable-backgrounding-occluded-windows']});
const pages={},results={},errors=[],exports={};
const sides=process.env.ISO_STAGE_URL?['candidate']:['baseline','candidate'];
const targets=page=>page.evaluate(()=>{
 const h=document.querySelector('#iso3d-canvas-host');const found=[];
 for(const item of h._isoProj.segProj){
  const g=h.querySelector('[data-seg-id="'+item.id+'"]'),l=g?.querySelector('line');if(!l?.getTotalLength)continue;
  const p=l.getPointAtLength(l.getTotalLength()*.5).matrixTransform(l.getScreenCTM());
  if(document.elementFromPoint(p.x,p.y)?.closest('[data-iso-hit]')?.dataset.isoHitId===item.id)found.push({id:item.id,x:p.x,y:p.y});
  if(found.length>=15)break;
 }return found;
});
try{
 for(const side of sides){
  const p=pages[side]=await browser.newPage({viewport:{width:1440,height:900},acceptDownloads:true});
  p.on('pageerror',e=>errors.push(side+':'+e.message));
  await p.goto(process.env.ISO_STAGE_URL??root+'/'+side+'/pipetools/index.html');await p.locator('#iso3d-svg').waitFor();
  const ch=p.waitForEvent('filechooser');await p.locator('[data-iso-action="import-uxml"]').first().click();await (await ch).setFiles(file);
  await p.waitForFunction(n=>document.querySelector('#iso3d-canvas-host')._isoProj?.segProj.length===n,count,{timeout:120000});
  for(let i=0;i<4;i++)await p.locator('[data-iso-zoom="in"]').click();
 }
 const cand=await targets(pages.candidate),base=sides.length===2?new Map((await targets(pages.baseline)).map(x=>[x.id,x])):null;
 const common=cand.filter(x=>!base||base.has(x.id)).slice(0,6);assert.equal(common.length,6);
 for(const side of sides){
  const p=pages[side];await p.bringToFront();results[side]=[];
  for(const t of common){
   const point=side==='baseline'?base.get(t.id):t;
   await p.mouse.click(point.x,point.y);
   await p.locator('[data-iso-line-properties="'+t.id+'"]').waitFor({timeout:30000});
   const cascade=p.locator('[data-iso-toggle-cascade]');
   if(await cascade.getAttribute('aria-pressed')!=='true')await cascade.click();
   const n=Number(t.id.slice(1));let expected=0;for(let j=n+1;j<=count;j++)if(j%7!==0)expected++;
   assert.equal((await cascade.innerText()).trim(),'Cascade +'+expected+'*');
   results[side].push({id:t.id,expected,actual:await cascade.innerText()});
  }
  exports[side]=await p.evaluate(async()=>{const {serializeIsoCanvasSvg}=await import('./js/iso3d/isoSvgDownload.js');return serializeIsoCanvasSvg(document.querySelector('#iso3d-svg'))});
  const dl=p.waitForEvent('download');await p.locator('[data-iso-action="save-project"]').first().click();const saved=out+'/'+side+'-saved.json';await (await dl).saveAs(saved);const actual=JSON.parse(await readFile(saved,'utf8'));
  assert.deepEqual(actual.doc.nodes,doc.nodes);assert.deepEqual(actual.doc.segments,doc.segments);
 }
 if(exports.baseline)assert.equal(exports.baseline,exports.candidate);
 assert.deepEqual(errors,[]);console.log('PASS',JSON.stringify({results,exactSvg:Boolean(exports.baseline),exactPhysical:true,errors}));
}finally{await writeFile(out+'/receipt.json',JSON.stringify({results,errors},null,2));await browser.close();}

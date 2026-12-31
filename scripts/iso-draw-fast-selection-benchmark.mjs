import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';

const root=process.env.ISO_FAST_URL;
const n=Number(process.env.ISO_FAST_MEMBERS??1000),count=Number(process.env.ISO_FAST_PICKS??100);
const out=resolve(process.env.ISO_STAGE_EVIDENCE??'iso-fast-selection-evidence');
if(!root||n<128||count<2||count%2)throw Error('Set ISO_FAST_URL to paired asset root; even pick count.');
await mkdir(out,{recursive:true});
const nodes=[],segments=[],cols=Math.ceil(Math.sqrt(n*1.5));
for(let i=0;i<n;i++){
 const row=Math.floor(i/cols),col=i%cols,a='N'+(2*i+1),b='N'+(2*i+2);
 nodes.push({id:a,x:col*1600,y:row*2200,z:0,meta:{}},{id:b,x:col*1600+1100,y:row*2200,z:0,meta:{}});
 const [diameter,thickness]=[[114.3,6],[60.3,3.91],[219.1,8.18]][i%3];
 segments.push({id:'S'+(i+1),startNodeId:a,endNodeId:b,type:'PIPE',diameter,thickness,material:i%2?'Carbon Steel':'Stainless Steel',meta:{}});
}
const doc={schema:'pipetools-iso3d-sketch/v1',unit:'mm',nextNodeSeq:nodes.length+1,nextSegSeq:segments.length+1,nodes,segments,activeNodeId:'N1',selectedNodeId:null,selectedSegmentId:null,activeDefaults:{diameter:null,thickness:null,schedule:null,catalogRowId:null,material:null,process:{}},history:{past:[],future:[]}};
const fixture=JSON.stringify({schema:'pipetools-iso3d-project/v1',doc,drawingUpAxis:'Z',solverMode:'AUTO'});
const file=out+'/fixture.json';await writeFile(file,fixture);
const browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox','--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows']});
const pages={},receipts={baseline:[],candidate:[]},errors={baseline:[],candidate:[]};

const scan=page=>page.evaluate(()=>{
 const seen=[];for(const g of document.querySelectorAll('#iso3d-svg [data-seg-id]')){
  const line=g.querySelector('line,path');if(!line?.getTotalLength)continue;
  for(const fraction of [.5,.35,.65]){
   const p=line.getPointAtLength(line.getTotalLength()*fraction).matrixTransform(line.getScreenCTM());
   const h=document.elementFromPoint(p.x,p.y)?.closest('[data-iso-hit]');
   if(h?.dataset.isoHit==='segment'&&h.dataset.isoHitId===g.dataset.segId){seen.push(g.dataset.segId);break;}
  }
 }return seen;
});
const point=(page,id)=>page.evaluate(id=>{
 const g=document.querySelector('#iso3d-svg [data-seg-id="'+id+'"]'),l=g?.querySelector('line,path');
 if(!l?.getTotalLength)return null;
 for(const f of [.5,.35,.65]){const p=l.getPointAtLength(l.getTotalLength()*f).matrixTransform(l.getScreenCTM());const h=document.elementFromPoint(p.x,p.y)?.closest('[data-iso-hit]');if(h?.dataset.isoHit==='segment'&&h.dataset.isoHitId===id)return {x:p.x,y:p.y};}return null;
},id);
async function pick(side,id){
 const p=pages[side],coord=await point(p,id);
 assert.ok(coord,side+' target '+id+' not physically hittable');
 await p.evaluate(id=>{
  const h=document.querySelector('#iso3d-canvas-host'),unchanged=h.querySelector('.iso-base-pipes').firstElementChild;
  window.__pick={status:'WAITING',id};
  document.addEventListener('pointerdown',()=>{
   const start=performance.now();const tick=()=>{const actual=h.querySelector('[data-seg-id].is-selected')?.dataset.segId;
    if(actual===id){window.__pick={status:'PASS',id,ms:performance.now()-start,fast:Boolean(h._isoLastFastSelection),preserved:unchanged.isConnected};return;}
    if(performance.now()-start>15000){window.__pick={status:'TIMEOUT',id,actual};return;}requestAnimationFrame(tick);
   };requestAnimationFrame(tick);
  },{once:true,capture:true});
 },id);
 await p.mouse.click(coord.x,coord.y);await p.waitForFunction(()=>window.__pick?.status!=='WAITING',null,{timeout:20000});
 const receipt=await p.evaluate(()=>window.__pick);assert.equal(receipt.status,'PASS');
 // Wait for actual selected property identity and original deferred click.
 await p.locator('[data-iso-line-properties="'+id+'"]').waitFor();
 const expected=segments.find(s=>s.id===id);
 assert.equal(Number(await p.locator('[data-iso-spec-od]').inputValue()),expected.diameter);
 assert.equal(Number(await p.locator('[data-iso-spec-wt]').inputValue()),expected.thickness);
 await p.waitForTimeout(350);
 const persisted=await p.evaluate(()=>document.querySelector('#iso3d-svg [data-seg-id].is-selected')?.dataset.segId);
 assert.equal(persisted,id);
 receipt.stillSelected=true;return receipt;
}
const q=(xs,p)=>[...xs].sort((a,b)=>a-b)[Math.ceil(p*xs.length)-1];
const summary={schema:'sa-iso-paired-selection/v1',n,count,fixtureSHA256:createHash('sha256').update(fixture).digest('hex'),method:'same host, same fixture/camera and physically hit common IDs; AB/BA blocks',receipts,errors};
try{
 for(const side of ['baseline','candidate']){
  const p=pages[side]=await browser.newPage({viewport:{width:1440,height:900},acceptDownloads:true});
  p.on('pageerror',e=>errors[side].push(e.message));
  await p.goto(root+'/'+side+'/pipetools/index.html');await p.locator('#iso3d-svg').waitFor();const ch=p.waitForEvent('filechooser');await p.locator('[data-iso-action="import-uxml"]').first().click();await (await ch).setFiles(file);
  await p.waitForFunction(n=>document.querySelectorAll('#iso3d-svg [data-seg-id]').length===n,n,{timeout:120000});
 }
 // Same view/camera for both. Zoom only through real UI until sufficient common targets.
 let common=[];
 for(let i=0;i<8;i++){
  const a=await scan(pages.baseline),bs=new Set(await scan(pages.candidate));common=a.filter(x=>bs.has(x));
  if(common.length>=count+10)break;
  for(const side of ['baseline','candidate'])await pages[side].locator('[data-iso-zoom="in"]').click();
  await new Promise(r=>setTimeout(r,350));
 }
 assert.ok(common.length>=count+3,'Not enough common actual painted segment targets');
 const warm=common[0];for(const side of ['baseline','candidate']){await pages[side].bringToFront();await pick(side,warm);}
 // Warm inspect can resize viewport. Recompute intersection, never silently substitute target IDs.
 const a=await scan(pages.baseline),bs=new Set(await scan(pages.candidate));common=a.filter(x=>bs.has(x)&&x!==warm);
 assert.ok(common.length>=count,'Not enough common painted targets after warm selection');
 const wanted=common.slice(0,count);summary.ids=wanted;
 const mid=count/2;for(const [block,order] of [[wanted.slice(0,mid),['baseline','candidate']],[wanted.slice(mid),['candidate','baseline']]]){
  for(const side of order){
   await pages[side].bringToFront();
   for(const id of block){receipts[side].push(await pick(side,id));if(receipts[side].length%10===0)await writeFile(out+'/paired-progress.json',JSON.stringify(summary,null,2));}
  }
 }
 assert.equal(receipts.candidate.filter(x=>x.fast&&x.preserved).length,count,'every warmed candidate must keep unrelated SVG groups');
 const fullSvg={};for(const side of ['baseline','candidate'])fullSvg[side]=await pages[side].locator('#iso3d-svg').evaluate(e=>e.innerHTML);
 assert.equal(fullSvg.candidate,fullSvg.baseline,'paired final selection exact SVG differs from previous full renderer');
 const p=pages.candidate,svg=fullSvg.candidate;
 await p.bringToFront();
 await p.locator('[data-iso-label-menu] summary').click();const label=p.locator('[data-iso-label-field="length"]');await label.uncheck();await label.check();await p.locator('[data-iso-label-menu] summary').click();await p.waitForTimeout(300);
 assert.equal(await p.locator('#iso3d-svg').evaluate(e=>e.innerHTML),svg,'forced full redraw must match optimized scene');
 assert.equal(await p.locator('#iso3d-canvas-host').evaluate(h=>Boolean(h._isoLastFastSelection)),false);
 // Source model bytes not altered: save actual user project and compare each physical row.
 const dl=p.waitForEvent('download');await p.locator('[data-iso-action="save-project"]').first().click();const saved=out+'/saved.json';await (await dl).saveAs(saved);
 const output=JSON.parse(await readFile(saved,'utf8'));
 assert.deepEqual(output.doc.nodes,doc.nodes);assert.deepEqual(output.doc.segments,doc.segments);
 summary.svgExact=true;summary.modelExact=true;
 for(const side of ['baseline','candidate'])assert.deepEqual(errors[side],[]);
 summary.p95={baseline:q(receipts.baseline.map(r=>r.ms),.95),candidate:q(receipts.candidate.map(r=>r.ms),.95)};
 summary.p50={baseline:q(receipts.baseline.map(r=>r.ms),.5),candidate:q(receipts.candidate.map(r=>r.ms),.5)};
 summary.targetMet=summary.p95.candidate<50;
 console.log(JSON.stringify({n,count,p95:summary.p95,p50:summary.p50,svgExact:summary.svgExact,modelExact:summary.modelExact,targetMet:summary.targetMet}));
}finally{await writeFile(out+'/paired-results.json',JSON.stringify(summary,null,2));await browser.close();}

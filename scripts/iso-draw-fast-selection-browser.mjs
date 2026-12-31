import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
const url=process.env.ISO_STAGE_URL;
if(!url)throw Error('Set ISO_STAGE_URL to actual packaged preview');
const out=resolve(process.env.ISO_STAGE_EVIDENCE??'iso-fast-selection-browser');
await mkdir(out,{recursive:true});
const nodes=[],segments=[];
for(let i=0;i<240;i++){
 const a='N'+(2*i+1),b='N'+(2*i+2),x=(i%20)*1600,y=Math.floor(i/20)*2200;
 nodes.push({id:a,x,y,z:0,meta:{}},{id:b,x:x+1100,y,z:0,meta:{}});
 const [diameter,thickness]=[[114.3,6],[60.3,3.91],[219.1,8.18]][i%3];
 segments.push({id:'S'+(i+1),startNodeId:a,endNodeId:b,type:'PIPE',diameter,thickness,material:i%2?'Carbon Steel':'Stainless Steel',meta:{}});
}
const doc={schema:'pipetools-iso3d-sketch/v1',unit:'mm',nextNodeSeq:nodes.length+1,nextSegSeq:segments.length+1,nodes,segments,activeNodeId:'N1',selectedNodeId:null,selectedSegmentId:null,activeDefaults:{diameter:null,thickness:null,schedule:null,catalogRowId:null,material:null,process:{}},history:{past:[],future:[]}};
const input=out+'/fixture.json';await writeFile(input,JSON.stringify({schema:'pipetools-iso3d-project/v1',doc,drawingUpAxis:'Z',solverMode:'AUTO'}));
const b=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']}:{});
const rows=[],errors=[];
try{
 const p=await b.newPage({viewport:{width:1440,height:900},acceptDownloads:true});p.on('pageerror',e=>errors.push(e.message));
 await p.goto(url);await p.locator('#iso3d-svg').waitFor();
 const ch=p.waitForEvent('filechooser');await p.locator('[data-iso-action="import-uxml"]').first().click();await (await ch).setFiles(input);await p.waitForFunction(()=>document.querySelectorAll('#iso3d-svg [data-seg-id]').length===240);
 const selected=new Set();
 const available=()=>p.evaluate(ids=>{
  for(const g of document.querySelectorAll('#iso3d-svg [data-seg-id]')){
   if(ids.includes(g.dataset.segId))continue;
   const l=g.querySelector('line,path');if(!l?.getTotalLength)continue;
   for(const f of [.5,.35,.65]){const x=l.getPointAtLength(l.getTotalLength()*f).matrixTransform(l.getScreenCTM());const h=document.elementFromPoint(x.x,x.y)?.closest('[data-iso-hit]');if(h?.dataset.isoHit==='segment'&&h.dataset.isoHitId===g.dataset.segId)return {id:g.dataset.segId,x:x.x,y:x.y}}
  }return null;
 },[...selected]);
 let fast=0;
 for(let i=0;i<7;i++){
  let point=await available();
  for(let z=0;!point&&z<5;z++){await p.locator('[data-iso-zoom="in"]').click();await p.waitForTimeout(200);point=await available();}
  assert.ok(point,'ordinary rendered pipe must be hittable');
  selected.add(point.id);
  await p.evaluate(()=>{const h=document.querySelector('#iso3d-canvas-host');h.__probeUnrelated=h.querySelector('.iso-base-pipes').firstElementChild;});
  await p.mouse.click(point.x,point.y);await p.waitForFunction(id=>document.querySelector('#iso3d-svg [data-seg-id].is-selected')?.dataset.segId===id,point.id);
  await p.locator('[data-iso-line-properties="'+point.id+'"]').waitFor();
  const expected=segments.find(s=>s.id===point.id);
  const od=Number(await p.locator('[data-iso-spec-od]').inputValue()),wall=Number(await p.locator('[data-iso-spec-wt]').inputValue());
  assert.equal(od,expected.diameter);assert.equal(wall,expected.thickness);
  await p.waitForTimeout(350);
  const observed=await p.evaluate(()=>{const h=document.querySelector('#iso3d-canvas-host');return {fast:Boolean(h._isoLastFastSelection),unrelatedRetained:h.__probeUnrelated.isConnected,selected:h.querySelector('[data-seg-id].is-selected')?.dataset.segId,filters:[...document.querySelectorAll('[data-iso-catalog-filter]')].map(x=>[x.dataset.isoCatalogFilter,x.value])}});
  assert.equal(observed.selected,point.id);
  if(observed.fast&&observed.unrelatedRetained)fast++;
  rows.push({id:point.id,od,wall,...observed});
 }
 assert.ok(fast>=4,'bounded warm selection must retain unrelated physical groups');
 const before=await p.locator('#iso3d-svg').evaluate(e=>e.innerHTML);
 await p.locator('[data-iso-label-menu] summary').click();
 const label=p.locator('[data-iso-label-field="length"]');await label.uncheck();await label.check();await p.locator('[data-iso-label-menu] summary').click();await p.waitForTimeout(350);
 assert.equal(await p.locator('#iso3d-svg').evaluate(e=>e.innerHTML),before,'optimized SVG must be byte-identical after full same-view redraw');
 assert.equal(await p.locator('#iso3d-canvas-host').evaluate(h=>Boolean(h._isoLastFastSelection)),false);
 // Ordinary camera and edit transitions must never use the selection shortcut.
 await p.locator('[data-iso-zoom="in"]').click();await p.waitForTimeout(200);
 assert.equal(await p.locator('#iso3d-canvas-host').evaluate(h=>Boolean(h._isoLastFastSelection)),false);
 await p.locator('[data-iso-strip] [data-iso-toggle-edit-mode]').click();
 assert.equal(await p.locator('#iso3d-canvas-host').evaluate(h=>Boolean(h._isoLastFastSelection)),false);
 const dl=p.waitForEvent('download');await p.locator('[data-iso-action="save-project"]').first().click();
 const file=out+'/saved.json';await (await dl).saveAs(file);const saved=JSON.parse(await readFile(file,'utf8'));
 assert.deepEqual(saved.doc.nodes,doc.nodes);assert.deepEqual(saved.doc.segments,doc.segments);
 assert.deepEqual(errors,[]);
 await p.screenshot({path:out+'/fast-selection.png'});
 await writeFile(out+'/fast-selection-results.json',JSON.stringify({rows,fast,svgExact:true,physicalRowsExact:true,fullCameraAndEditFallback:true,errors},null,2));
 console.log('Incremental selection '+fast+'/7 retained; exact SVG and physical rows, camera/edit full fallback.');
}finally{await b.close()}

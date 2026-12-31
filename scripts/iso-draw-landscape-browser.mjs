import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
const root=process.env.ISO_PREVIEW_URL;
if(!root)throw Error('Set ISO_PREVIEW_URL to packaged parent preview');
const out=process.env.ISO_STAGE_EVIDENCE||'/tmp/sa-landscape-evidence';
await mkdir(out,{recursive:true});
const b=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']}:{});
const results=[];
try{
 for(const parent of [false,true]){
   const page=await b.newPage({viewport:{width:844,height:390},hasTouch:true,isMobile:false,acceptDownloads:true});
   const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.goto(root+(parent?'':'iso-draw-runtime/pipetools/index.html'));
   if(parent)await page.getByTestId('nav-tab-iso-draw-preview').click();
   const f=parent?page.frameLocator('iframe[title="3D Iso Draw engineering migration preview"]'):page;
   const loc=s=>f.locator(s).first();
   await loc('#iso3d-svg').waitFor();
   await loc('[data-iso-strip] [data-iso-toggle-edit-mode]').click();
   await loc('[data-iso-mode="DRAW"]').click();
   await loc('[data-iso-route-direction]').selectOption('+X');
   await loc('[data-iso-range-len]').fill('3000');
   await loc('[data-iso-add-leg]').click();
   await loc('[data-iso-hud-close]').click();
   await loc('[data-iso-mode="PICK"]').click();
   const line=loc('#iso3d-svg [data-seg-id="S1"] line');
   await line.waitFor();
   const pt=await line.evaluate(e=>{
     const p=e.getPointAtLength(e.getTotalLength()*.5).matrixTransform(e.getScreenCTM());
     return [p.x,p.y];
   });
   if(parent){const rect=await page.locator('iframe[title="3D Iso Draw engineering migration preview"]').boundingBox();pt[0]+=rect.x;pt[1]+=rect.y;}
   await page.touchscreen.tap(...pt);
   if(!await loc('[data-iso-canvas-command="split"]').isVisible())await loc('[data-iso-hud-more]').click();
   await loc('[data-iso-canvas-command="split"]').click();
   const hud=loc('.iso-split-hud');await hud.waitFor();
   const coords=await hud.evaluate(e=>{
     const r=e.getBoundingClientRect(),fields=[...e.querySelectorAll('input,button,output')].map(x=>{
       const rect=x.getBoundingClientRect(),hit=document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2);
       return {name:x.hasAttribute('data-iso-gesture-apply')?'Split':x.textContent||x.tagName,rect:rect.toJSON(),
        contained:rect.top>=r.top&&rect.left>=r.left&&rect.bottom<=r.bottom&&rect.right<=r.right,
        hitTag:hit?.outerHTML?.slice(0,220),hittable:hit===x||x.contains(hit)};
     });
     return {viewport:[innerWidth,innerHeight],hud:r.toJSON(),scroll:e.scrollHeight,client:e.clientHeight,fields};
   });
   await writeFile(out+'/'+(parent?'parent':'standalone')+'-layout.json',JSON.stringify(coords,null,2));await page.screenshot({path:out+'/'+(parent?'parent':'standalone')+'-layout.png'});
   assert.ok(coords.hud.top>=0&&coords.hud.bottom<=coords.viewport[1]&&coords.hud.right<=coords.viewport[0]);
   assert.ok(coords.scroll<=coords.client,'Split HUD must fit without clipping in short landscape');
   for(const row of coords.fields){assert.ok(row.contained&&row.hittable,'Hidden or obscured '+row.name);if(row.name!=='1500 mm + 1500 mm · one new node')assert.ok(row.rect.height>=44,'Touch target '+row.name);}
   await page.screenshot({path:out+'/'+(parent?'parent':'standalone')+'-visible.png'});
   await loc('[data-iso-gesture-field="station"]').fill('1000');
   await loc('[data-iso-split-flip]').tap();
   await loc('[data-iso-gesture-apply]').tap();
   await loc('#iso3d-svg [data-seg-id="S2"]').waitFor({state:'attached'});
   assert.equal(await f.locator('#iso3d-svg [data-seg-id]').count(),2);
   const dl=page.waitForEvent('download');await loc('[data-iso-action="save-project"]').click();
   const file=out+'/'+(parent?'parent':'standalone')+'-split.json';await (await dl).saveAs(file);
   const data=JSON.parse(await readFile(file,'utf8'));
   const doc=data.doc,positions=doc.nodes.map(n=>n.x).sort((a,b)=>a-b);
   assert.deepEqual(positions,[0,1000,3000]); // Flip changes entry reference, not physical station.
   assert.equal(doc.segments.length,2);
   await loc('[data-iso-action="undo"]').click();assert.equal(await f.locator('#iso3d-svg [data-seg-id]').count(),1);
   assert.deepEqual(errors,[]);
   results.push({parent,coords,positions,undo:true,errors});await page.close();
 }
} finally {await b.close();await writeFile(out+'/landscape-results.json',JSON.stringify(results,null,2))}
console.log('Landscape Split: '+results.length+'/2 actual author/split/undo and all touch controls hittable.');

import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
const url=process.env.ISO_STAGE_URL,out=process.env.ISO_STAGE_EVIDENCE||'/tmp/iso-branch';if(!url)throw Error('Set ISO_STAGE_URL');await mkdir(out,{recursive:true});
const b=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']}:{});const p=await b.newPage({viewport:{width:1366,height:768},acceptDownloads:true}),errors=[],failed=[];
p.on('pageerror',e=>errors.push(e.message));p.on('response',r=>{if(r.status()>=400&&r.url().includes('/iso-draw-runtime/'))failed.push([r.status(),r.url()]);});
const l=s=>p.locator(s).first(),fill=async(k,v)=>l('[data-proc="'+k+'"]').fill(String(v));
async function leg(axis,len){if(!await p.locator('[data-iso-bottom-hud][data-iso-hud-state="route"]').count())await l('[data-iso-mode="DRAW"]').click();await l('[data-iso-route-direction]').selectOption(axis);await l('[data-iso-range-len]').fill(String(len));await l('[data-iso-add-leg]').click();}
async function save(selector,name){const d=p.waitForEvent('download');await l(selector).click();await (await d).saveAs(out+'/'+name);return JSON.parse(await readFile(out+'/'+name,'utf8'));}
try{
 await p.goto(url);await l('#iso3d-svg').waitFor();await l('[data-iso-strip] [data-iso-toggle-edit-mode]').click();await leg('+X',2000);
 await l('[data-iso-open="spec"]').click();await l('[data-iso-spec-od]').fill('114.3');await l('[data-iso-spec-wt]').fill('6');await l('[data-iso-apply-manual-spec]').click();
 await l('[data-iso-open="process"]').click();await l('[data-iso-proc-sec="pt"]').click();
 for(const [k,v] of Object.entries({tOperate:100,tInstall:70,internalMPa:0,coldAllowableMPa:137.9,hotAllowableMPa:137.9,caseAllowableSource:'Topology dispatch control'}))await fill(k,v);
 await l('[data-iso-proc-sec="fluid"]').click();for(const k of ['fluidDensityKgM3','insulationMm','insulationDensityKgM3','externalMPa'])await fill(k,0);
 await l('[data-iso-proc-sec="wall"]').click();await fill('allowableMPa',137.9);await l('[data-proc="material"]').selectOption({label:'Carbon Steel'});await l('[data-iso-apply-process]').click();
 await leg('+X',2000);await l('[data-iso-mode="PICK"]').click();
 await l('#iso3d-svg [data-iso-hit="node"][data-iso-hit-id="N2"]').click();
 await leg('+Y',1500);
 const model=await save('[data-iso-action="save-project"]','branch-model.json'),doc=model.doc;
 const degree=id=>doc.segments.filter(s=>s.startNodeId===id||s.endNodeId===id).length;
 console.log('topology',doc.nodes,doc.segments.map(s=>({id:s.id,from:s.startNodeId,to:s.endNodeId})));
 assert.equal(degree('N2'),3);
 await l('[data-iso-open="solver"]').click();await p.getByText('Loading material library for this model…',{exact:true}).waitFor({state:'hidden',timeout:30000});if(!await l('[data-iso-solver-select]').isVisible())await p.getByText('All methods and screening',{exact:true}).click();
 await l('[data-iso-solver-select]').selectOption('gc3d-cantilever');const panel=l('[data-iso-solver-panel]');assert.match(await panel.innerText(),/branch-screening/);
 let receipt={requested:'gc3d-cantilever',resolved:'branch-screening',junction:'N2',degree:3,status:'HELD'};
 if(await l('[data-iso-run-solve]').isEnabled()){
  await l('[data-iso-run-solve]').click();await p.locator('[data-iso-cancel-solve]').waitFor({state:'detached',timeout:60000});await p.locator('.iso-result-summary [role="status"]').filter({hasText:'Current'}).waitFor();const r=await save('[data-iso-export-results]','branch-results.json');
  assert.equal(r.raw.solverId,'branch-screening');assert.equal(r.result.status,'SCREENING_ONLY');receipt.status=r.result.status;receipt.warnings=r.raw.warnings;receipt.display=await l('.iso-result-summary').innerText();
  const x=r.raw.raw.results,frame=x.frame.results;
  assert.deepEqual([...x.assumedAnchorIds].sort(),['N1','N3','N4']);
  assert.equal(frame.massProperties.complete,false);assert.match(receipt.warnings.join(' '),/known applied mass/);
  const D=114.3,t=6,A=Math.PI*(D**2-(D-2*t)**2)/4,W=A*2000*1e-9*7850*9.80665;
  const f=[0,0,-W],m=[0,W*1000,0];for(const [id,w] of Object.entries(r.result.nodeReactions)){
    const n=doc.nodes.find(n=>n.id===id);for(let i=0;i<3;i++)f[i]+=w[i];
    const cross=[n.y*w[2]-n.z*w[1],n.z*w[0]-n.x*w[2],n.x*w[1]-n.y*w[0]];
    for(let i=0;i<3;i++)m[i]+=w[i+3]+cross[i];
  }
  assert.ok(Math.max(...f.map(Math.abs))<1e-6&&Math.max(...m.map(Math.abs))<1e-4);
  receipt.conditionalKnownMassWrench={forceResidualN:f,momentResidualNmm:m,knownWeightN:W,assumedAnchors:x.assumedAnchorIds,completeMass:false};

 }else{
  const details=p.locator('.iso-warn-box').filter({hasText:'issues block solving'}).first();await details.locator('summary').click();receipt.reason=await details.innerText();
 }
 assert.deepEqual(errors,[]);assert.deepEqual(failed,[]);receipt.errors=errors;receipt.failed=failed;await p.screenshot({path:out+'/branch-dispatch.png'});await writeFile(out+'/branch-dispatch-receipt.json',JSON.stringify(receipt,null,2));console.log(JSON.stringify(receipt));
}catch(e){await p.screenshot({path:out+'/branch-failure.png'});throw e;}finally{await b.close();}

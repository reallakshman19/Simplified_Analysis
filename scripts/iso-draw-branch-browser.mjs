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
 assert.deepEqual(doc.segments.map(s=>[s.material,s.meta.materialBasis,s.meta.materialInheritedFromId??null]),[['Carbon Steel','user',null],['Carbon Steel','user','S1'],['Carbon Steel','user','S1']]);
 await l('[data-iso-open="solver"]').click();await p.getByText('Loading material library for this model…',{exact:true}).waitFor({state:'hidden',timeout:30000});const selector=l('[data-iso-solver-select]');
 for(let i=0;i<3&&(await selector.inputValue())!=='gc3d-cantilever';i++){
  if(!await selector.isVisible())await p.getByText('All methods and screening',{exact:true}).click();
  try{await selector.selectOption('gc3d-cantilever',{timeout:2500});}catch(e){if(i===2)throw e;}
 }
 assert.equal(await selector.inputValue(),'gc3d-cantilever');const panel=l('[data-iso-solver-panel]');assert.match(await panel.innerText(),/branch-screening/);
 let receipt={requested:'gc3d-cantilever',resolved:'branch-screening',junction:'N2',degree:3,status:'HELD'};
 if(await l('[data-iso-run-solve]').isEnabled()){
  await l('[data-iso-run-solve]').click();await p.locator('[data-iso-cancel-solve]').waitFor({state:'detached',timeout:60000});await p.locator('.iso-result-summary [role="status"]').filter({hasText:'Current'}).waitFor();const r=await save('[data-iso-export-results]','branch-results.json');
  assert.equal(r.raw.solverId,'branch-screening');assert.ok(r.inputSources.some(group=>group.members.includes('S2')&&group.members.includes('S3')&&group.inputs.some(input=>input.label==='Material'&&input.source==='Inherited user material from S1 (at creation)')));assert.equal(r.result.status,'SCREENING_ONLY');receipt.status=r.result.status;receipt.warnings=r.raw.warnings;receipt.display=await l('.iso-result-summary').innerText();
  const x=r.raw.raw.results,frame=x.frame.results;
  assert.deepEqual([...x.assumedAnchorIds].sort(),['N1','N3','N4']);
  assert.equal(frame.massProperties.complete,false);
  assert.equal(frame.massProperties.rows.length,3);assert.ok(frame.massProperties.rows.every(row=>!row.unavailableDry&&row.assumedDry));
  assert.match(receipt.warnings.join(' '),/steel-density screening assumption/);
  const D=114.3,t=6,A=Math.PI*(D**2-(D-2*t)**2)/4,W=A*5500*1e-9*7850*9.80665;
  assert.ok(Math.abs(frame.massProperties.knownMassKg-W/9.80665)<1e-9);
  const f=[0,0,-W],m=[-A*1500*1e-9*7850*9.80665*750,A*1e-9*7850*9.80665*(2000*1000+2000*3000+1500*2000),0];for(const [id,w] of Object.entries(r.result.nodeReactions)){
    const n=doc.nodes.find(n=>n.id===id);for(let i=0;i<3;i++)f[i]+=w[i];
    const cross=[n.y*w[2]-n.z*w[1],n.z*w[0]-n.x*w[2],n.x*w[1]-n.y*w[0]];
    for(let i=0;i<3;i++)m[i]+=w[i+3]+cross[i];
  }
  assert.ok(Math.max(...f.map(Math.abs))<1e-6&&Math.max(...m.map(Math.abs))<1e-4);
  receipt.conditionalKnownMassWrench={forceResidualN:f,momentResidualNmm:m,knownWeightN:W,assumedAnchors:x.assumedAnchorIds,allMembersEstimated:true,completeMass:false,expectedMassKg:W/9.80665,actualMassProperties:frame.massProperties};

 }else{
  const details=p.locator('.iso-warn-box').filter({hasText:'issues block solving'}).first();await details.locator('summary').click();receipt.reason=await details.innerText();
 }
 const exp=p.waitForEvent('download');await l('[data-iso-action="export-uxml"]').click();await (await exp).saveAs(out+'/branch-material.uxml');
 const confirmation=[];p.on('dialog',async dialog=>{confirmation.push(dialog.message());if(dialog.type()==='confirm'&&/Open UXML file will replace your 3D Iso Draw sketch/.test(dialog.message()))await dialog.accept();else await dialog.dismiss();});
 const sameChooser=p.waitForEvent('filechooser');await l('[data-iso-action="import-uxml"]').click();await (await sameChooser).setFiles(out+'/branch-material.uxml');await p.locator('.iso-banner').filter({hasText:/Imported UXML/}).waitFor();
 const same=await save('[data-iso-action="save-project"]','branch-same-session-reopened.json');assert.equal(same.doc.segments.filter(s=>s.meta.materialBasis==='user'&&s.meta.materialInheritedFromId==='S1').length,2);receipt.sameSessionImportConfirmation=confirmation;
 const reopenedPage=await b.newPage({viewport:{width:1366,height:768},acceptDownloads:true});reopenedPage.on('pageerror',e=>errors.push(e.message));
 await reopenedPage.goto(url);await reopenedPage.locator('#iso3d-svg').waitFor();const chooser=reopenedPage.waitForEvent('filechooser');await reopenedPage.locator('[data-iso-action="import-uxml"]').first().click();await (await chooser).setFiles(out+'/branch-material.uxml');await reopenedPage.locator('.iso-banner').filter({hasText:/Imported UXML/}).waitFor();
 const reopenedDownload=reopenedPage.waitForEvent('download');await reopenedPage.locator('[data-iso-action="save-project"]').first().click();await (await reopenedDownload).saveAs(out+'/branch-reopened.json');const reopened=JSON.parse(await readFile(out+'/branch-reopened.json','utf8'));assert.equal(reopened.doc.segments.length,3);assert.equal(reopened.doc.segments.filter(s=>s.meta.materialBasis==='user'&&s.meta.materialInheritedFromId==='S1').length,2);
 assert.deepEqual(errors,[]);assert.deepEqual(failed,[]);receipt.errors=errors;receipt.failed=failed;await p.screenshot({path:out+'/branch-dispatch.png'});await writeFile(out+'/branch-dispatch-receipt.json',JSON.stringify(receipt,null,2));console.log(JSON.stringify(receipt));
}catch(e){await p.screenshot({path:out+'/branch-failure.png'});throw e;}finally{await b.close();}

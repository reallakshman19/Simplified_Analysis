import assert from 'node:assert/strict';import {chromium} from 'playwright';import {mkdir,readFile,writeFile} from 'node:fs/promises';
const url=process.env.ISO_STAGE_URL,out=process.env.ISO_STAGE_EVIDENCE||'/tmp/iso-native-blank';if(!url)throw Error('Set ISO_STAGE_URL');await mkdir(out,{recursive:true});
const b=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']}:{});
const p=await b.newPage({viewport:{width:1440,height:900},acceptDownloads:true}),errors=[],wasm=[],failed=[];p.on('pageerror',e=>errors.push(e.message));p.on('request',r=>{if(r.url().endsWith('fea_kernel_rs_bg.wasm'))wasm.push(r.url());});p.on('response',r=>{if(r.status()>=400&&r.url().includes('/iso-draw-runtime/'))failed.push(r.url());});
const l=s=>p.locator(s).first(),fill=(k,v)=>l('[data-proc="'+k+'"]').fill(String(v));
async function save(selector,name){const pending=p.waitForEvent('download');await l(selector).click();await (await pending).saveAs(out+'/'+name);return JSON.parse(await readFile(out+'/'+name,'utf8'));}
try{
 await p.goto(url);await l('#iso3d-svg').waitFor();await l('[data-iso-strip] [data-iso-toggle-edit-mode]').click();await l('[data-iso-mode="DRAW"]').click();
 await l('[data-iso-route-direction]').selectOption('+X');await l('[data-iso-range-len]').fill('1000');await l('[data-iso-add-leg]').click();
 await l('[data-iso-open="spec"]').click();await l('[data-iso-spec-od]').fill('114.3');await l('[data-iso-spec-wt]').fill('6');await l('[data-iso-apply-manual-spec]').click();
 await l('[data-iso-open="process"]').click();await l('[data-iso-proc-sec="pt"]').click();for(const [k,v] of Object.entries({tOperate:70,tInstall:70,internalMPa:0}))await fill(k,v);
 await l('[data-iso-proc-sec="fluid"]').click();for(const k of ['fluidDensityKgM3','insulationMm','insulationDensityKgM3','externalMPa'])await fill(k,0);
 await l('[data-iso-proc-sec="wall"]').click();await l('[data-proc="material"]').selectOption({label:'Carbon Steel'});await l('[data-iso-apply-process]').click();
 await l('[data-iso-open="support"]').click();await l('[data-iso-sup-node]').selectOption('N1');await l('[data-iso-support-preset="ANCHOR"]').click();
 await l('[data-iso-open="solver"]').click();await p.getByText('Loading material library for this model…',{exact:true}).waitFor({state:'hidden'});
 assert.equal(await l('[data-rust-engine]').inputValue(),'EXISTING');assert.equal(wasm.length,0);
 await l('[data-rust-engine]').selectOption('COMPARE');assert.equal(await l('[data-iso-run-solve]').isDisabled(),true);
 await l('[data-rust-review]').click();const alert=l('[data-rust-panel] [role="alert"]');await alert.waitFor();const held=await alert.innerText();assert.match(held,/explicit or exact-source cold elastic modulus/);assert.equal(await l('[data-iso-run-solve]').isDisabled(),true);
 await l('[data-engineering-table]').click();const e=p.getByRole('dialog',{name:'Engineering Table'});await e.waitFor();if(await e.getByRole('button',{name:'Enter Edit',exact:true}).isVisible())await e.getByRole('button',{name:'Enter Edit',exact:true}).click();
 await e.getByRole('button',{name:/^Members · /}).click();await e.getByRole('cell',{name:'S1',exact:true}).first().click();
 for(const [k,v] of [['meta.modulusMPa','200000'],['meta.poisson','0.3'],['meta.densityKgM3','7850'],['meta.explicitModulusOverride',true]]){
  const found=e.locator('[aria-label="'+k+'"]');
  if(await found.count()){if(typeof v==='boolean')await found.selectOption(String(v));else await found.fill(v);continue;}
  await e.getByRole('combobox',{name:'Field to add'}).selectOption(k);
  if(typeof v==='boolean')await e.getByRole('combobox',{name:'New switch value'}).selectOption(String(v));else await e.locator('[aria-label="New field value"]').fill(v);
  await e.getByRole('button',{name:'Set field',exact:true}).click();
 }
 await e.getByRole('button',{name:'Stage row',exact:true}).click();await e.getByRole('button',{name:'Apply changes',exact:true}).click();await p.locator('.iso-banner').filter({hasText:'Engineering inputs updated.'}).first().waitFor();
 const doc=await save('[data-iso-action="save-project"]','native-authored.json');const s=doc.doc.segments[0];assert.deepEqual([s.diameter,s.thickness,s.meta.modulusMPa,s.meta.poisson,s.meta.densityKgM3,s.meta.explicitModulusOverride],[114.3,6,200000,.3,7850,true]);
 if(!await l('[data-rust-engine]').isVisible())await l('[data-iso-open="solver"]').click();await p.getByText('Loading material library for this model…',{exact:true}).waitFor({state:'hidden'});
 await l('[data-rust-engine]').selectOption('COMPARE');await l('[data-rust-review]').click();await l('[data-rust-reviewed-summary]').waitFor();assert.equal(await l('[data-iso-run-solve]').isDisabled(),true);
 const review=await l('[data-rust-reviewed-summary]').innerText();await l('[data-rust-confirm]').check();await l('[data-iso-run-solve]').click();await l('[data-rust-receipt]').waitFor({timeout:120000});
 assert.match(await l('[data-rust-receipt]').innerText(),/code NOT EVALUATED/);assert.match(await l('[data-rust-receipt]').innerText(),/NUMERICAL_COMPARISON/);
 const rec=await save('[data-rust-download]','native-receipt.json'),signed=await save('[data-rust-signed]','native-signed.json');assert.equal(rec.result.passesB313,null);assert.equal(rec.engineeringQualified,false);assert.deepEqual(rec.spec.reviewedSource.nodeIds,['N1','N2']);assert.ok(wasm.length>0);
 const D=114.3,t=6,L=1000,E=200000,A=Math.PI*(D**2-(D-2*t)**2)/4,I=Math.PI*(D**4-(D-2*t)**4)/64,m=A*L*1e-9*7850,W=m*9.80665;
 const tip=signed.nodeRows.find(n=>n.id==='N2'),root=signed.supportRows.find(n=>n.id==='N1'),rows=[];
 for(const [label,actual,expected] of [['Fz',root.forceN[2],W],['My',root.momentNmm[1],-W*L/2],['Uz',tip.displacementMm[2],-W*L**3/(8*E*I)],['Ry',tip.rotationRad[1],W*L**2/(6*E*I)]]){const errorPct=Math.abs((actual-expected)/expected)*100;assert.ok(errorPct<1,label+': '+actual+' != '+expected);rows.push({label,actual,expected,errorPct});}
 const compiledMass=Number(review.match(/Compiled mass ([0-9.]+) kg/)?.[1]);assert.ok(Math.abs(compiledMass-m)<1e-6);await p.screenshot({path:out+'/native-accepted.png'});
 await l('[data-rust-formula]').selectOption('W+H');assert.equal(await l('[data-iso-run-solve]').isDisabled(),true);assert.equal(await p.locator('[data-rust-receipt]').count(),0);assert.equal(await p.locator('[data-rust-reviewed-summary]').count(),0);
 assert.deepEqual(errors,[]);assert.deepEqual(failed,[]);await writeFile(out+'/native-witness.json',JSON.stringify({held,review,rows,expectedMassKg:m,compiledMassKg:compiledMass,changedCaseReviewInvalidated:true,wasm,errors,failed},null,2));console.log(JSON.stringify({held,rows,wasm,errors,failed}));
}catch(err){await p.screenshot({path:out+'/native-fail.png'});await writeFile(out+'/native-fail.txt',await p.locator('body').innerText());throw err;}finally{await b.close();}

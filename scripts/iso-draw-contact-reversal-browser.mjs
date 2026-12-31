import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
const lift=process.env.ISO_CONTACT_CASE==='lift',budget=process.env.ISO_CONTACT_CASE==='budget',url=process.env.ISO_STAGE_URL,out=process.env.ISO_STAGE_EVIDENCE||'/tmp/iso-contact-reversal';if(!url)throw Error('Set ISO_STAGE_URL');await mkdir(out,{recursive:true});
const b=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']}:{});const p=await b.newPage({viewport:{width:1366,height:768},acceptDownloads:true}),errors=[],failed=[];
p.on('pageerror',e=>{errors.push(e.message);console.log('PAGE_ERROR',e.message);});p.on('response',r=>{if(r.status()>=400&&r.url().includes('/iso-draw-runtime/'))failed.push([r.status(),r.url()]);});
const l=s=>p.locator(s).first(),fill=async(k,v)=>l('[data-proc="'+k+'"]').fill(String(v));
async function save(selector,name){const d=p.waitForEvent('download');await l(selector).click();await (await d).saveAs(out+'/'+name);return JSON.parse(await readFile(out+'/'+name,'utf8'));}
try{
 await p.goto(url);await l('#iso3d-svg').waitFor();await l('[data-iso-strip] [data-iso-toggle-edit-mode]').click();await l('[data-iso-mode="DRAW"]').click();await l('[data-iso-route-direction]').selectOption(lift?'+Z':'+X');await l('[data-iso-range-len]').fill('2000');await l('[data-iso-add-leg]').click();
 await l('[data-iso-open="spec"]').click();await l('[data-iso-spec-od]').fill('114.3');await l('[data-iso-spec-wt]').fill('6');await l('[data-iso-apply-manual-spec]').click();
 await l('[data-iso-open="process"]').click();await l('[data-iso-proc-sec="pt"]').click();
 for(const [k,v] of Object.entries({tOperate:170,tInstall:70,internalMPa:0,coldAllowableMPa:137.9,hotAllowableMPa:137.9,caseAllowableSource:'Conditional contact arithmetic control'}))await fill(k,v);
 await l('[data-iso-proc-sec="fluid"]').click();for(const k of ['fluidDensityKgM3','insulationMm','insulationDensityKgM3','externalMPa'])await fill(k,0);
 await l('[data-iso-proc-sec="wall"]').click();await fill('allowableMPa',137.9);await l('[data-proc="material"]').selectOption({label:'Carbon Steel'});await l('[data-iso-apply-process]').click();
 await l('[data-iso-open="support"]').click();await l('[data-iso-sup-node]').selectOption('N1');await l('[data-iso-support-preset="ANCHOR"]').click();await l('[data-iso-sup-node]').selectOption('N2');if(!lift)await p.getByText('Combined and specialty supports',{exact:true}).click();await l('[data-iso-support-preset="'+(lift?'REST':'FRICTION_SHOE')+'"]').click();
 if(lift){await l('[data-iso-gap-value$="-neg"]').fill('0');await l('[data-iso-apply-gaps]').click();}else{await l('[data-sup="gapMm"]').fill('0');await l('[data-sup="frictionCoefficient"]').fill('0.2');}await l('[data-sup="normalStiffnessNPerMm"]').fill('1000');await l('[data-iso-save-support]').click();
 await l('[data-engineering-table]').click();const e=p.getByRole('dialog',{name:'Engineering Table'});await e.waitFor();
 if(await e.getByRole('button',{name:'Enter Edit',exact:true}).isVisible())await e.getByRole('button',{name:'Enter Edit',exact:true}).click();
 async function add(k,v){const found=e.locator('[aria-label="'+k+'"]');if(await found.count()){if(typeof v==='boolean')await found.selectOption(String(v));else await found.fill(String(v));return;}await e.getByRole('combobox',{name:'Field to add'}).selectOption(k);if(typeof v==='boolean')await e.getByRole('combobox',{name:'New switch value'}).selectOption(String(v));else await e.locator('[aria-label="New field value"]').fill(String(v));await e.getByRole('button',{name:'Set field',exact:true}).click();}
 await e.getByRole('button',{name:/^Members · /}).click();await e.getByRole('cell',{name:'S1',exact:true}).first().click();
 for(const [k,v] of [['meta.modulusMPa',200000],['meta.poisson',.3],['meta.densityKgM3',7850],['meta.explicitModulusOverride',true],['meta.thermalStrain',.001],['meta.explicitStrainOverride',true]])await add(k,v);
 await e.getByRole('button',{name:'Stage row',exact:true}).click();
 if(!lift){await e.getByRole('button',{name:/^Supports · /}).click();await e.getByRole('cell',{name:'N2',exact:true}).first().click();await add('tangentialStiffnessNPerMm',1000);await e.getByRole('button',{name:'Stage row',exact:true}).click();}
 await e.getByRole('button',{name:'Apply changes',exact:true}).click();await p.locator('.iso-banner').filter({hasText:'Engineering inputs updated.'}).first().waitFor();
 const model=await save('[data-iso-action="save-project"]','contact-model.json'),contacts=model.doc.nodes.find(n=>n.id==='N2').meta.contacts;console.log('contact',JSON.stringify(contacts));assert.equal(contacts.length,1);assert.equal(contacts[0].sign,1);assert.equal(contacts[0].normalStiffnessNPerMm,1000);assert.equal(contacts[0].frictionCoefficient,lift?0:.2);if(!lift)assert.equal(contacts[0].tangentialStiffnessNPerMm,1000);
 const member=model.doc.segments[0].meta;assert.deepEqual([member.modulusMPa,member.poisson,member.densityKgM3,member.explicitModulusOverride,member.thermalStrain,member.explicitStrainOverride],[200000,.3,7850,true,.001,true]);
 await l('[data-iso-open="solver"]').click();await l('[data-analysis-mode="spatial-frame-3d"]').click();await l('[data-spatial-path]').selectOption('CYCLE');
 if(budget){await l('[data-iso-contact-settings] summary').click();await l('[name="contactMaxIterations"]').fill('1');await p.getByRole('button',{name:'Apply solver settings'}).click();await l('[data-iso-contact-config] output').filter({hasText:'Settings applied'}).waitFor();}
 assert.equal(await l('[data-iso-run-solve]').isEnabled(),true);
 await l('[data-iso-run-solve]').click();await p.locator('[data-iso-cancel-solve]').waitFor({state:'detached',timeout:60000});await p.locator('.iso-result-summary [role="status"]').filter({hasText:'Current'}).waitFor();
 if(budget){
  const summary=await l('.iso-result-summary').innerText(),panel=await l('[data-iso-solver-panel]').innerText();
  assert.match(summary,/OPE · Contact convergence failed/);assert.match(summary,/1 of 1 iterations/);assert.match(summary,/Last converged step/);assert.match(panel,/COOL · Unavailable/);assert.match(panel,/REVERSE · Unavailable/);assert.match(panel,/REHEAT · Unavailable/);
  const modal=p.getByRole('dialog').filter({hasText:'Contact convergence failed'});await modal.waitFor();assert.match(await modal.innerText(),/Last accepted/);await p.screenshot({path:out+'/budget-dialog.png'});await modal.getByRole('button',{name:'Close',exact:true}).click();
  const r=await save('[data-iso-export-results]','budget-results.json');assert.equal(r.raw.solverId,'contact-history');assert.equal(r.raw.raw.status,'PARTIAL');assert.ok(r.raw.raw.results.lastConvergedStep);assert.ok(r.raw.raw.results.steps.some(s=>s.status==='PARTIAL'));assert.equal(r.cases.OPE.status,'UNAVAILABLE');
  await writeFile(out+'/budget-ui.json',JSON.stringify({summary,panel,rawStatus:r.raw.raw.status,last:r.raw.raw.results.lastConvergedStep,caseStatuses:Object.fromEntries(Object.entries(r.cases).map(([k,v])=>[k,v.status])),downloaded:true},null,2));
 }else{
 const r=await save('[data-iso-export-results]','contact-results.json');assert.equal(r.raw.solverId,'contact-history');assert.equal(r.status,'DONE');assert.equal(r.result.status,'CALCULATED');
 const D=114.3,t=6,L=2000,k=1000,kt=1000,mu=.2,E=200000,A=Math.PI*(D**2-(D-2*t)**2)/4,I=Math.PI*(D**4-(D-2*t)**4)/64,W=A*L*1e-9*7850*9.80665,K=E*A/L,df=W*L**3/(8*E*I),R=k*df/(1+k*L**3/(3*E*I));
 const steps=r.raw.raw.results.steps,checks=[],modes=new Set(),frictionSigns=new Set();assert.ok(steps.length>=5);let plastic=0,dissipation=0;
 for(const step of steps){
  const f=step.frame.results,root=f.nodeResults.N1,tip=f.nodeResults.N2,c=f.contact.records[0],m=f.caseMechanicalFactor??1,T=f.caseThermalFactor??0,d0=.001*L*T;
  console.log('step',step.id,'m/t',m,T,'mode',c.mode,'N',c.normalReactionN,'f',c.frictionGlobalN,'u',tip.displacement,'p',c.plasticReferenceMm,'work',step.incrementDissipationNmm);
  assert.equal(step.frame.status,'CALCULATED');assert.equal(f.contactConverged,true);modes.add(c.mode);
  let values;
  if(lift){
   const free=d0-m*W/(2*K),normal=Math.max(0,-k*free/(1+k/K)),u=free+normal/K;
   values=[['normal N',c.normalReactionN,normal],['tip Uz mm',tip.displacement[2],u],['root Fz N',root.reaction[2],m*W-normal],['normal energy',c.normalSpringEnergyNmm,.5*normal**2/k]];
  }else{
   const normal=m*R,lim=mu*normal,trial=-kt*(d0-plastic)/(1+kt/K),friction=Math.max(-lim,Math.min(lim,trial)),u=d0+friction/K,nextPlastic=u+friction/kt,deltaP=nextPlastic-plastic,expectedWork=Math.abs(friction*deltaP);
   dissipation+=expectedWork;plastic=nextPlastic;if(Math.abs(friction)>1e-8)frictionSigns.add(Math.sign(friction));
   values=[['normal N',c.normalReactionN,normal],['friction Fx N',c.frictionGlobalN[0],friction],['tip Ux mm',tip.displacement[0],u],['root Fx N',root.reaction[0],-friction],['tip Uz mm',tip.displacement[2],-normal/k],['plastic reference X',c.plasticReferenceMm[0],plastic],['tangential spring energy',c.tangentialSpringEnergyNmm,.5*friction**2/kt],['increment work',step.incrementDissipationNmm,expectedWork]];
  }
  for(const [quantity,actual,expected] of values){const absError=Math.abs(actual-expected),errorPct=expected===0?null:100*absError/Math.abs(expected);assert.ok(Number.isFinite(actual)&&absError<=Math.max(1e-6,Math.abs(expected)*.001),step.id+' '+quantity+': '+actual+' != '+expected);checks.push({step:step.id,quantity,actual,expected,absError,errorPct});}
 }
 if(lift){assert.ok(modes.has('OPEN')&&(modes.has('NORMAL')||modes.has('STICK')));}else{assert.ok(modes.has('SLIP')&&frictionSigns.has(-1)&&frictionSigns.has(1));assert.ok(dissipation>0);}
 await writeFile(out+'/contact-reversal-receipt.json',JSON.stringify({status:r.result.status,case:lift?'vertical lift-off and recontact':'horizontal thermal Coulomb spring-slider reversal',steps:steps.length,modes:[...modes],frictionSigns:[...frictionSigns],dissipation,checks},null,2));console.log('steps',steps.length,'quantities',checks.length);
 }
 if(!lift&&!budget){
   const old=structuredClone(model);old.doc.nodes.find(n=>n.id==='N2').meta.contacts[0].sign=-1;
   const oldFile=out+'/legacy-shoe.json';await writeFile(oldFile,JSON.stringify(old));
   const fresh=await b.newPage({viewport:{width:1366,height:768},acceptDownloads:true});fresh.on('pageerror',err=>errors.push(err.message));await fresh.goto(url);await fresh.locator('#iso3d-svg').waitFor();
   const chooser=fresh.waitForEvent('filechooser');await fresh.locator('[data-iso-action="import-uxml"]').first().click();await (await chooser).setFiles(oldFile);
   await fresh.locator('.iso-banner').filter({hasText:'Opened legacy-shoe.json'}).waitFor();await fresh.locator('[data-iso-open="solver"]').click();
   const blocker=fresh.locator('.iso-warn-box').filter({hasText:'issues block solving'}).first();await blocker.locator('summary').click();await blocker.getByText(/Friction shoe at N2 faces above the pipe/).waitFor();
   assert.equal(await fresh.locator('[data-iso-run-solve]').isDisabled(),true);
   const dl=fresh.waitForEvent('download');await fresh.locator('[data-iso-action="save-project"]').first().click();await (await dl).saveAs(out+'/legacy-shoe-held.json');const held=JSON.parse(await readFile(out+'/legacy-shoe-held.json','utf8'));assert.equal(held.doc.nodes.find(n=>n.id==='N2').meta.contacts[0].sign,-1);
   await fresh.screenshot({path:out+'/legacy-shoe-held.png'});
 }
 await p.screenshot({path:out+'/contact-solve.png'});assert.deepEqual(errors,[]);assert.deepEqual(failed,[]);
}catch(e){await p.screenshot({path:out+'/contact-failure.png'});throw e;}finally{await b.close();}

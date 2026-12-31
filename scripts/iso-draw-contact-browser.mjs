import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
const url=process.env.ISO_STAGE_URL,out=process.env.ISO_STAGE_EVIDENCE||'/tmp/iso-contact';if(!url)throw Error('Set ISO_STAGE_URL');await mkdir(out,{recursive:true});
const b=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']}:{});const p=await b.newPage({viewport:{width:1366,height:768},acceptDownloads:true}),errors=[],failed=[];
p.on('pageerror',e=>errors.push(e.message));p.on('response',r=>{if(r.status()>=400&&r.url().includes('/iso-draw-runtime/'))failed.push([r.status(),r.url()]);});
const l=s=>p.locator(s).first(),fill=async(k,v)=>l('[data-proc="'+k+'"]').fill(String(v));
async function save(selector,name){const d=p.waitForEvent('download');await l(selector).click();await (await d).saveAs(out+'/'+name);return JSON.parse(await readFile(out+'/'+name,'utf8'));}
try{
 await p.goto(url);await l('#iso3d-svg').waitFor();await l('[data-iso-strip] [data-iso-toggle-edit-mode]').click();await l('[data-iso-mode="DRAW"]').click();await l('[data-iso-route-direction]').selectOption('+X');await l('[data-iso-range-len]').fill('2000');await l('[data-iso-add-leg]').click();
 await l('[data-iso-open="spec"]').click();await l('[data-iso-spec-od]').fill('114.3');await l('[data-iso-spec-wt]').fill('6');await l('[data-iso-apply-manual-spec]').click();
 await l('[data-iso-open="process"]').click();await l('[data-iso-proc-sec="pt"]').click();
 for(const [k,v] of Object.entries({tOperate:70,tInstall:70,internalMPa:0,coldAllowableMPa:137.9,hotAllowableMPa:137.9,caseAllowableSource:'Conditional contact arithmetic control'}))await fill(k,v);
 await l('[data-iso-proc-sec="fluid"]').click();for(const k of ['fluidDensityKgM3','insulationMm','insulationDensityKgM3','externalMPa'])await fill(k,0);
 await l('[data-iso-proc-sec="wall"]').click();await fill('allowableMPa',137.9);await l('[data-proc="material"]').selectOption({label:'Carbon Steel'});await l('[data-iso-apply-process]').click();
 await l('[data-iso-open="support"]').click();await l('[data-iso-sup-node]').selectOption('N1');await l('[data-iso-support-preset="ANCHOR"]').click();await l('[data-iso-sup-node]').selectOption('N2');await l('[data-iso-support-preset="REST"]').click();
 await l('[data-iso-gap-value$="-neg"]').fill('0');await l('[data-iso-apply-gaps]').click();await l('[data-sup="normalStiffnessNPerMm"]').fill('1000');await l('[data-iso-save-support]').click();
 const model=await save('[data-iso-action="save-project"]','contact-model.json'),contacts=model.doc.nodes.find(n=>n.id==='N2').meta.contacts;console.log('contact',JSON.stringify(contacts));assert.equal(contacts.length,1);assert.equal(contacts[0].normalStiffnessNPerMm,1000);
 await l('[data-iso-open="solver"]').click();await l('[data-analysis-mode="spatial-frame-3d"]').click();await l('[data-spatial-path]').selectOption('CYCLE');
 assert.equal(await l('[data-iso-run-solve]').isEnabled(),true);
 await l('[data-iso-run-solve]').click();await p.locator('[data-iso-cancel-solve]').waitFor({state:'detached',timeout:60000});await p.locator('.iso-result-summary [role="status"]').filter({hasText:'Current'}).waitFor();
 const r=await save('[data-iso-export-results]','contact-results.json');assert.equal(r.raw.solverId,'contact-history');assert.equal(r.status,'DONE');
assert.equal(r.result.status,'CALCULATED');
 const D=114.3,t=6,L=2000,k=1000,E=29.5e6*.006894757293168361,A=Math.PI*(D**2-(D-2*t)**2)/4,I=Math.PI*(D**4-(D-2*t)**4)/64,W=A*L*1e-9*7850*9.80665,df=W*L**3/(8*E*I),R=k*df/(1+k*L**3/(3*E*I));
 const steps=r.raw.raw.results.steps,checks=[];assert.ok(steps.length>=5);
 for(const step of steps){
  const factor=step.id.startsWith('SUS@')?Number(step.id.split('@')[1]):1;
  const f=step.frame.results,root=f.nodeResults.N1,tip=f.nodeResults.N2,contact=f.contactResults.N2;
  assert.equal(step.frame.status,'CALCULATED');assert.equal(f.contactConverged,true);assert.equal(contact.state,'BEARING');
  for(const [quantity,actual,expected] of [['root Fz',root.reaction[2],factor*(W-R)],['root My',root.reaction[4],factor*(-W*L/2+R*L)],['tip Uz',tip.displacement[2],-factor*R/k],['contact Fz',contact.normalReactionN,factor*R],['normal energy',contact.normalSpringEnergyNmm,.5*(factor*R)**2/k]]){
    const errorPct=100*Math.abs((actual-expected)/expected);assert.ok(errorPct<.001,step.id+' '+quantity+': '+actual+' != '+expected);checks.push({step:step.id,quantity,actual,expected,errorPct});
  }
 }
 await writeFile(out+'/contact-control-receipt.json',JSON.stringify({status:r.result.status,steps:steps.length,checks,maxErrorPct:Math.max(...checks.map(x=>x.errorPct)),scope:'normal-only finite bearing, zero thermal delta, no lift-off or friction qualification'},null,2));console.log('steps',steps.length,'quantities',checks.length,'max error%',Math.max(...checks.map(x=>x.errorPct)));
 await p.screenshot({path:out+'/contact-solve.png'});assert.deepEqual(errors,[]);assert.deepEqual(failed,[]);
}catch(e){await p.screenshot({path:out+'/contact-failure.png'});throw e;}finally{await b.close();}

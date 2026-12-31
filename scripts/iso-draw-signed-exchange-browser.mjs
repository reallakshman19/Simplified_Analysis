import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {parseIsoUxmlGraph,serializeIsoUxmlGraph} from '../vendor/iso-draw/src/iso3d/isoUxmlCodec.js';

const sa=process.env.ISO_STAGE_URL,pts=process.env.PTS_STAGE_URL,out=process.env.ISO_STAGE_EVIDENCE||'/tmp/iso-signed-exchange';
if(!sa||!pts)throw Error('Set both packaged app URLs');
await mkdir(out,{recursive:true});
const b=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']}:{});
const errors=[],receipts=[],urls={sa,pts},K=2500;
const loc=(p,s)=>p.locator(s).first(), body=(p)=>p.locator('.iso-banner');
async function page(side){
 const p=await b.newPage({viewport:{width:1366,height:768},acceptDownloads:true});
 p.on('pageerror',e=>errors.push(side+': '+e.message));await p.goto(urls[side]);
 if(side==='pts')await loc(p,'[data-module="3D Iso Draw"]').click();
 await loc(p,'#iso3d-svg').waitFor();return p;
}
async function download(p,selector,label){
 const d=p.waitForEvent('download');await loc(p,selector).click();const file=out+'/'+label;const downloaded=await d;await downloaded.saveAs(file);return {file,name:downloaded.suggestedFilename()};
}
async function project(p,label){const x=await download(p,'[data-iso-action="save-project"]',label+'.json');return JSON.parse(await readFile(x.file,'utf8'));}
async function open(p,file){
 const ch=p.waitForEvent('filechooser');await loc(p,'[data-iso-action="import-uxml"]').click();await (await ch).setFiles(file);
 await body(p).filter({hasText:file.endsWith('.json')?/Opened /:/Imported UXML/}).first().waitFor();
}
function contact(model,sign,named=true){
 const n=model.doc.nodes.find(n=>n.id==='N2');assert.ok(n,'N2 preserved');
 assert.deepEqual([n.x,n.y,n.z],[2000,0,0]);assert.equal(n.meta.contacts.length,1);
 const c=n.meta.contacts[0];assert.deepEqual([c.axis,c.sign,c.gapMm,c.frictionCoefficient,c.normalStiffnessNPerMm,c.tangentialStiffnessNPerMm],['z',sign,0,.2,1000,K]);
 assert.equal(n.meta.isoSupport?.preset==='FRICTION_SHOE',named);
 return {node:n.id,coordinates:[n.x,n.y,n.z],axis:c.axis,sign:c.sign,gap:c.gapMm,mu:c.frictionCoefficient,kn:c.normalStiffnessNPerMm,kt:c.tangentialStiffnessNPerMm,named};
}
async function hold(p){
 await loc(p,'[data-iso-open="solver"]').click();const h=p.locator('.iso-warn-box').filter({hasText:'issues block solving'}).first();
 await h.locator('summary').click();await h.getByText(/Friction shoe at N2 faces above the pipe/).waitFor();assert.equal(await loc(p,'[data-iso-run-solve]').isDisabled(),true);
}
async function author(p){
 const l=s=>loc(p,s);
 await l('[data-iso-strip] [data-iso-toggle-edit-mode]').click();await l('[data-iso-mode="DRAW"]').click();await l('[data-iso-route-direction]').selectOption('+X');await l('[data-iso-range-len]').fill('2000');await l('[data-iso-add-leg]').click();
 await l('[data-iso-open="spec"]').click();await l('[data-iso-spec-od]').fill('114.3');await l('[data-iso-spec-wt]').fill('6');await l('[data-iso-apply-manual-spec]').click();
 await l('[data-iso-open="process"]').click();await l('[data-iso-proc-sec="pt"]').click();
 for(const [k,v] of Object.entries({tOperate:170,tInstall:70,internalMPa:0,coldAllowableMPa:137.9,hotAllowableMPa:137.9,caseAllowableSource:'Conditional contact arithmetic control'}))await l('[data-proc="'+k+'"]').fill(String(v));
 await l('[data-iso-proc-sec="fluid"]').click();for(const k of ['fluidDensityKgM3','insulationMm','insulationDensityKgM3','externalMPa'])await l('[data-proc="'+k+'"]').fill('0');
 await l('[data-iso-proc-sec="wall"]').click();await l('[data-proc="allowableMPa"]').fill('137.9');await l('[data-proc="material"]').selectOption({label:'Carbon Steel'});await l('[data-iso-apply-process]').click();
 await l('[data-iso-open="support"]').click();await l('[data-iso-sup-node]').selectOption('N1');await l('[data-iso-support-preset="ANCHOR"]').click();await l('[data-iso-sup-node]').selectOption('N2');
 const specialty=p.getByText('Combined and specialty supports',{exact:true});if(!await l('[data-iso-support-preset="FRICTION_SHOE"]').isVisible())await specialty.click();
 await l('[data-iso-support-preset="FRICTION_SHOE"]').click();await l('[data-sup="gapMm"]').fill('0');await l('[data-sup="frictionCoefficient"]').fill('0.2');await l('[data-sup="normalStiffnessNPerMm"]').fill('1000');await l('[data-iso-save-support]').click();
 await l('[data-engineering-table]').click();const e=p.getByRole('dialog',{name:'Engineering Table'});await e.waitFor();
 if(await e.getByRole('button',{name:'Enter Edit',exact:true}).isVisible())await e.getByRole('button',{name:'Enter Edit',exact:true}).click();
 async function add(k,v){const found=e.locator('[aria-label="'+k+'"]');if(await found.count()){if(typeof v==='boolean')await found.selectOption(String(v));else await found.fill(String(v));return;}await e.getByRole('combobox',{name:'Field to add'}).selectOption(k);if(typeof v==='boolean')await e.getByRole('combobox',{name:'New switch value'}).selectOption(String(v));else await e.locator('[aria-label="New field value"]').fill(String(v));await e.getByRole('button',{name:'Set field',exact:true}).click();}
 await e.getByRole('button',{name:/^Members · /}).click();await e.getByRole('cell',{name:'S1',exact:true}).first().click();
 for(const [k,v] of [['meta.modulusMPa',200000],['meta.poisson',.3],['meta.densityKgM3',7850],['meta.explicitModulusOverride',true],['meta.thermalStrain',.001],['meta.explicitStrainOverride',true]])await add(k,v);
 await e.getByRole('button',{name:'Stage row',exact:true}).click();
 await e.getByRole('button',{name:/^Supports · /}).click();await e.getByRole('cell',{name:'N2',exact:true}).first().click();await add('tangentialStiffnessNPerMm',K);await e.getByRole('button',{name:'Stage row',exact:true}).click();
 await e.getByRole('button',{name:'Apply changes',exact:true}).click();await body(p).filter({hasText:'Engineering inputs updated.'}).first().waitFor();
}
async function solve(p,label){
 const l=s=>loc(p,s);await l('[data-iso-open="solver"]').click();await l('[data-analysis-mode="spatial-frame-3d"]').click();await l('[data-spatial-path]').selectOption('CYCLE');assert.equal(await l('[data-iso-run-solve]').isEnabled(),true);
 await l('[data-iso-run-solve]').click();await p.locator('.iso-result-summary [role="status"]').filter({hasText:'Current'}).waitFor({timeout:60000});
 const x=await download(p,'[data-iso-export-results]',label+'.json');const r=JSON.parse(await readFile(x.file,'utf8'));assert.equal(r.status,'DONE');assert.equal(r.raw.solverId,'contact-history');const step=r.raw.raw.results.steps;assert.ok(step.length>=5);
 const D=114.3,t=6,L=2000,E=200000,A=Math.PI*(D**2-(D-2*t)**2)/4,I=Math.PI*(D**4-(D-2*t)**4)/64,W=A*L*1e-9*7850*9.80665,Kax=E*A/L,R=1000*W*L**3/(8*E*I)/(1+1000*L**3/(3*E*I));
 let plastic=0,checks=0,max=0;const signs=new Set();
 for(const s of step){const f=s.frame.results,c=f.contact.records[0],m=f.caseMechanicalFactor??1,T=f.caseThermalFactor??0,d0=.001*L*T,normal=m*R,F=Math.max(-.2*normal,Math.min(.2*normal,-K*(d0-plastic)/(1+K/Kax))),u=d0+F/Kax;plastic=u+F/K;
  assert.equal(s.frame.status,'CALCULATED');if(Math.abs(F)>1e-8)signs.add(Math.sign(F));
  for(const [a,e] of [[c.normalReactionN,normal],[c.frictionGlobalN[0],F],[f.nodeResults.N2.displacement[0],u],[c.plasticReferenceMm[0],plastic],[c.tangentialSpringEnergyNmm,.5*F**2/K]]){const err=Math.abs(a-e);assert.ok(Number.isFinite(a)&&err<=Math.max(1e-6,Math.abs(e)*.001));max=Math.max(max,err);checks++;}
 }
 assert.ok(signs.has(-1)&&signs.has(1));return {steps:step.length,checks,maxAbsError:max,rows:step.map(s=>[s.id,s.frame.results.contact.records[0].normalReactionN,s.frame.results.contact.records[0].frictionGlobalN,s.frame.results.nodeResults.N2.displacement])};
}
try{
 for(const [from,to] of [['pts','sa'],['sa','pts']]){
  const p=await page(from);await author(p);const base=await project(p,from+'-authored');contact(base,1);
  const exp=await download(p,'[data-iso-action="export-uxml"]',from+'-positive.uxml'),g=parseIsoUxmlGraph(await readFile(exp.file,'utf8'));
  assert.match(exp.name,/3d-iso/);const support=g.supports.find(s=>s.restraint?.kind==='FRICTION_SHOE').restraint;
  assert.deepEqual([support.direction,support.gap,support.frictionCoefficient,support.normalStiffness,support.tangentialStiffnessNPerMm],['Z',0,.2,1000,K]);
  const q=await page(to);await open(q,exp.file);const actual=contact(await project(q,from+'-to-'+to+'-positive-reopened'),1);
  // The reciprocal source-preserving export must retain the law too.
  const reciprocal=await download(q,'[data-iso-action="export-uxml"]',from+'-to-'+to+'-positive-reexport.uxml');
  assert.match(reciprocal.name,/3d-iso/);
  const re=parseIsoUxmlGraph(await readFile(reciprocal.file,'utf8')).supports.find(s=>s.restraint?.kind==='FRICTION_SHOE').restraint;
  assert.deepEqual([re.direction,re.gap,re.frictionCoefficient,re.normalStiffness,re.tangentialStiffnessNPerMm],['Z',0,.2,1000,K]);await q.close();
  const back=await page(from);await open(back,reciprocal.file);const returned=contact(await project(back,from+'-positive-returned'),1);await back.close();
  receipts.push({route:from+'→'+to+'→'+from,kind:'WT01 positive',actual,returned});
  const freshResult=await solve(p,from+'-authored-result');await p.close();
  const old=structuredClone(base);old.doc.nodes.find(n=>n.id==='N2').meta.contacts[0].sign=-1;
  const legacy=out+'/'+from+'-legacy.json';await writeFile(legacy,JSON.stringify(old));const h=await page(from);await open(h,legacy);await hold(h);
  const native=await download(h,'[data-iso-action="export-uxml"]',from+'-native.uxml');assert.match(native.name,/iso-review/);assert.match(await body(h).filter({hasText:'Signed bearing and contact stiffness'}).first().innerText(),/native Iso Draw review project/);
  const ng=parseIsoUxmlGraph(await readFile(native.file,'utf8'));assert.equal(ng.adapter.kind,'ISO3D_ROUNDTRIP_ADAPTER');assert.equal(ng.header.purpose,'geometry-review-only');await h.close();
  const rr=await page(to);await open(rr,native.file);const held=contact(await project(rr,from+'-to-'+to+'-negative-reopened'),-1);await hold(rr);await rr.screenshot({path:out+'/'+from+'-to-'+to+'-legacy-HOLD.png'});
  await loc(rr,'[data-iso-strip] [data-iso-toggle-edit-mode]').click();await loc(rr,'[data-iso-open="support"]').click();await loc(rr,'[data-iso-sup-node]').selectOption('N2');await loc(rr,'[data-iso-save-support]').click();
  const corrected=contact(await project(rr,from+'-to-'+to+'-repaired'),1),repaired=await solve(rr,from+'-to-'+to+'-repaired-result');assert.deepEqual(repaired.rows,freshResult.rows);await rr.close();
  receipts.push({route:from+'→'+to,kind:'native review negative, legacy HOLD and explicit reapply',held,corrected,checks:freshResult.checks+repaired.checks,steps:repaired.steps,maxAbsError:Math.max(freshResult.maxAbsError,repaired.maxAbsError)});
  // A legitimate custom inverse contact is not a named shoe: preserve it without inventing a named-shoe HOLD.
  const custom=structuredClone(old);delete custom.doc.nodes.find(n=>n.id==='N2').meta.isoSupport;
  const customPath=out+'/'+from+'-custom-top.json';await writeFile(customPath,JSON.stringify(custom));
  const cp=await page(from);await open(cp,customPath);
  const ce=await download(cp,'[data-iso-action="export-uxml"]',from+'-custom-native.uxml');assert.match(ce.name,/iso-review/);await cp.close();
  const cr=await page(to);await open(cr,ce.file);const customReopened=contact(await project(cr,from+'-to-'+to+'-custom-reopened'),-1,false);await cr.close();
  receipts.push({route:from+'→'+to,kind:'custom signed native review',actual:customReopened});
  // Explicit non-shoe WT01 interop control: remove only the shoe in a derived test document.
  const regular=structuredClone(base),n=regular.doc.nodes.find(n=>n.id==='N2');delete n.meta.contacts;delete n.meta.isoSupport;n.restraint='FREE';
  const regPath=out+'/'+from+'-no-shoe.json';await writeFile(regPath,JSON.stringify(regular));const d=await page(from);await open(d,regPath);
  const reg=await download(d,'[data-iso-action="export-uxml"]',from+'-no-shoe.uxml');assert.match(reg.name,/3d-iso/);assert.ok(!parseIsoUxmlGraph(await readFile(reg.file,'utf8')).supports.some(x=>x.restraint?.kind==='FRICTION_SHOE'));await d.close();
  const t=await page(to);await open(t,reg.file);const model=await project(t,from+'-to-'+to+'-no-shoe-reopened');assert.equal(model.doc.segments.length,1);assert.equal(model.doc.nodes.length,2);assert.ok(!model.doc.nodes.some(x=>x.meta?.contacts?.length));await t.close();
  receipts.push({route:from+'→'+to,kind:'ordinary WT01 without shoe',nodes:2,members:1});
 }
 assert.deepEqual(errors,[]);assert.equal(receipts.length,8);
}finally{await writeFile(out+'/signed-exchange-receipts.json',JSON.stringify({receipts,errors},null,2));await b.close();}
console.log(JSON.stringify({receipts,errors},null,2));

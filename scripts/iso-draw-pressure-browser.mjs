import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
const url=process.env.ISO_STAGE_URL,out=process.env.ISO_STAGE_EVIDENCE||'/tmp/iso-pressure';if(!url)throw Error('Set ISO_STAGE_URL');await mkdir(out,{recursive:true});
const b=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']}:{});const p=await b.newPage({viewport:{width:1366,height:768},acceptDownloads:true}),errors=[],failed=[];
p.on('pageerror',e=>errors.push(e.message));p.on('response',r=>{if(r.status()>=400&&r.url().includes('/iso-draw-runtime/'))failed.push([r.status(),r.url()]);});
const l=s=>p.locator(s).first(),fill=async(k,v)=>l('[data-proc="'+k+'"]').fill(String(v));
const fail=process.env.ISO_PRESSURE_FAIL==='1';const inputs={P:1.5,D:114.3,S:137.9,E:1,W:1,Y:.4,c:1,m:12.5,wall:fail?1.5:6},checks=[];
try{
 await p.goto(url);await l('#iso3d-svg').waitFor();await l('[data-iso-strip] [data-iso-toggle-edit-mode]').click();await l('[data-iso-mode="DRAW"]').click();await l('[data-iso-route-direction]').selectOption('+X');await l('[data-iso-range-len]').fill('2000');await l('[data-iso-add-leg]').click();
 await l('[data-iso-open="spec"]').click();await l('[data-iso-spec-od]').fill(String(inputs.D));await l('[data-iso-spec-wt]').fill(String(inputs.wall));await l('[data-iso-apply-manual-spec]').click();
 await l('[data-iso-open="process"]').click();await l('[data-iso-proc-sec="pt"]').click();
 for(const [k,v] of Object.entries({tOperate:70,tInstall:70,internalMPa:inputs.P,coldAllowableMPa:inputs.S,hotAllowableMPa:inputs.S,caseAllowableSource:'Specified arithmetic-control inputs'}))await fill(k,v);
 await l('[data-iso-proc-sec="fluid"]').click();for(const k of ['fluidDensityKgM3','insulationMm','insulationDensityKgM3','externalMPa'])await fill(k,0);
 await l('[data-iso-proc-sec="wall"]').click();
 for(const [k,v] of Object.entries({allowableMPa:inputs.S,corrosionMm:inputs.c,millTolerance:inputs.m,qualityFactor:inputs.E,weldStrengthFactor:inputs.W,coefficientY:inputs.Y,source:'Specified straight-pipe equation arithmetic control; not grade qualification'}))await fill(k,v);
 await l('[data-proc="axialBasis"]').selectOption('MEMBRANE_ONLY');await l('[data-proc="material"]').selectOption({label:'Carbon Steel'});await l('[data-iso-apply-process]').click();
 await l('[data-iso-open="support"]').click();await l('[data-iso-sup-node]').selectOption('N1');await l('[data-iso-support-preset="ANCHOR"]').click();
 async function save(selector,name){const d=p.waitForEvent('download');await l(selector).click();await (await d).saveAs(out+'/'+name);return JSON.parse(await readFile(out+'/'+name,'utf8'));}
 const model=await save('[data-iso-action="save-project"]','pressure-model.json');assert.equal(model.doc.segments[0].meta.internalMPa,inputs.P);
 await l('[data-iso-open="solver"]').click();await l('[data-analysis-mode="AUTO"]').click();assert.equal(await l('[data-iso-run-solve]').isEnabled(),true);await l('[data-iso-run-solve]').click();await p.locator('[data-iso-cancel-solve]').waitFor({state:'detached',timeout:60000});await p.locator('.iso-result-summary [role="status"]').filter({hasText:'Current'}).waitFor();
 const r=await save('[data-iso-export-results]','pressure-results.json');assert.equal(r.status,'DONE');assert.equal(r.raw.solverId,'piping-load-cases');const pressure=r.raw.companionChecks.pressure;
 assert.equal(pressure.status,fail?'FAILED':'PASSED');assert.deepEqual(pressure.results.coverage,{applicable:1,passed:fail?0:1,failed:fail?1:0,unassessed:0});
 const {P,D,S,E,W,Y,c,m,wall}=inputs,thickness=P*D/(2*(S*E*W+P*Y)),required=(thickness+c)/(1-m/100),eff=wall*(1-m/100)-c,cap=2*S*E*W*eff/(D-2*Y*eff),q=pressure.results.members[0];
 for(const [quantity,expected,actual] of [['pressure thickness mm',thickness,q.pressureThicknessMm],['required nominal mm',required,q.requiredNominalMm],['effective wall mm',eff,q.effectiveWallMm],['capacity MPa',cap,q.pressureCapacityMPa],['utilization',required/wall,q.utilization]]){
  const errorPct=100*Math.abs((actual-expected)/expected);assert.ok(errorPct<.001,quantity+': '+actual+' vs '+expected);checks.push({quantity,expected,actual,errorPct});
 }
 assert.deepEqual(errors,[]);assert.deepEqual(failed,[]);await p.screenshot({path:out+'/pressure-solve.png'});await writeFile(out+'/pressure-control-receipt.json',JSON.stringify({inputs,checks,coverage:pressure.results.coverage,resultStatus:r.result.status,source:'Specified factors arithmetic only; not grade/code compliance',errors,failed},null,2));console.log(JSON.stringify(checks));
}catch(e){await p.screenshot({path:out+'/pressure-failure.png'});throw e;}finally{await b.close();}

import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
const url=process.env.ISO_STAGE_URL,out=process.env.ISO_STAGE_EVIDENCE||'/tmp/iso-solver-blank';
if(!url)throw Error('Set ISO_STAGE_URL');
await mkdir(out,{recursive:true});
const browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']}:{}),reports=[];
const expectedModes=['AUTO','ISO_CASES','spatial-frame-3d','gc3d-cantilever'];
async function witness(withMass){
 const context=await browser.newContext({viewport:{width:1366,height:768},acceptDownloads:true});
 const p=await context.newPage(),errors=[],failed=[];p.on('pageerror',e=>errors.push(e.message));p.on('response',r=>{if(r.status()>=400&&r.url().includes('/iso-draw-runtime/'))failed.push([r.status(),r.url()]);});
 const l=s=>p.locator(s).first(),tag=withMass?'mass':'missing-mass';
 const fill=async(key,value)=>l('[data-proc="'+key+'"]').fill(String(value));
 try{
  await p.goto(url);await l('#iso3d-svg').waitFor();
  await l('[data-iso-strip] [data-iso-toggle-edit-mode]').click();await l('[data-iso-mode="DRAW"]').click();
  await l('[data-iso-route-direction]').selectOption('+X');await l('[data-iso-range-len]').fill('2000');await l('[data-iso-add-leg]').click();
  await l('[data-iso-open="spec"]').click();await l('[data-iso-spec-od]').fill('114.3');await l('[data-iso-spec-wt]').fill('6');await l('[data-iso-apply-manual-spec]').click();
  await l('[data-iso-open="process"]').click();await l('[data-iso-proc-sec="pt"]').click();
  for(const [k,v] of Object.entries({tOperate:70,tInstall:70,internalMPa:0,coldAllowableMPa:137.9,hotAllowableMPa:137.9,caseAllowableSource:'Independent analytical control'}))await fill(k,v);
  if(withMass){await l('[data-iso-proc-sec="fluid"]').click();for(const k of ['fluidDensityKgM3','insulationMm','insulationDensityKgM3','externalMPa'])await fill(k,0);}
  await l('[data-iso-proc-sec="wall"]').click();await fill('allowableMPa',137.9);
  if(withMass)await l('[data-proc="material"]').selectOption({label:'Carbon Steel'});
  await l('[data-iso-apply-process]').click();await l('[data-iso-open="support"]').click();
  await l('[data-iso-sup-node]').selectOption('N1');await l('[data-iso-support-preset="ANCHOR"]').click();
  async function save(selector,name){const d=p.waitForEvent('download');await l(selector).click();await (await d).saveAs(out+'/'+tag+'-'+name);return JSON.parse(await readFile(out+'/'+tag+'-'+name,'utf8'));}
  const authored=await save('[data-iso-action="save-project"]','project.json');
  assert.equal(authored.doc.segments.length,1);const s=authored.doc.segments[0];assert.deepEqual([s.diameter,s.thickness],[114.3,6]);assert.deepEqual(authored.doc.nodes.map(n=>[n.x,n.y,n.z]),[[0,0,0],[2000,0,0]]);assert.equal(authored.doc.nodes[0].restraint,'ANCHOR');
  await l('[data-iso-open="solver"]').click();
  assert.deepEqual(await l('[data-iso-solver-select]').locator('option').evaluateAll(os=>os.map(o=>o.value)),expectedModes);
  await l('[data-analysis-mode="spatial-frame-3d"]').click();assert.equal(await l('[data-iso-run-solve]').isEnabled(),true);
  await l('[data-iso-run-solve]').click();await p.locator('[data-iso-cancel-solve]').waitFor({state:'detached',timeout:60000});await l('.iso-result-summary').waitFor({timeout:60000});
  const r=await save('[data-iso-export-results]','results.json'),result=r.raw.raw.results,summary=await l('.iso-result-summary').innerText();
  assert.equal(r.raw.solverId,'spatial-frame-3d');
  const rows=[];function check(quantity,actual,expected){const errorPct=100*Math.abs((actual-expected)/expected);assert.ok(Number.isFinite(actual)&&errorPct<.01,quantity+' '+actual+' != '+expected);rows.push({quantity,actual,expected,errorPct});}
  if(!withMass){assert.equal(r.result.status,'PARTIAL');assert.match(summary,/Partial results/);assert.ok(r.raw.warnings.some(w=>/mass.*unavailable/i.test(w)));assert.equal(result.totalMassKg,0);}
  else{
   assert.equal(r.result.status,'CALCULATED');assert.equal(s.material,'Carbon Steel');assert.ok(r.raw.warnings.some(w=>/screening assumption/i.test(w)));
   // Conditional on the documented donor family convention at 70F:
   // E=29.5e6 psi and rho=7850 kg/m3; no grade/source code certification.
   const D=114.3,t=6,L=2000,E=29.5e6*.006894757293168361,A=Math.PI*(D**2-(D-2*t)**2)/4,I=Math.PI*(D**4-(D-2*t)**4)/64,m=A*L*1e-9*7850,W=m*9.80665;
   const root=result.nodeResults.N1,tip=result.nodeResults.N2;
   check('mass kg',result.totalMassKg,m);check('root Fz N',root.reaction[2],W);check('root My Nmm',root.reaction[4],-W*L/2);
   check('tip Uz mm',tip.displacement[2],-W*L**3/(8*E*I));check('tip Ry rad',tip.displacement[4],W*L**2/(6*E*I));check('root bending MPa',result.elementResults.S1.sectionRecovery.sections[0].nominalEquivalentStressMPa,W*L/2*D/(2*I));
  }
  assert.deepEqual(errors,[]);assert.deepEqual(failed,[]);await p.screenshot({path:out+'/'+tag+'-solve.png'});
  const dispatch=[];
  if(withMass)for(const spec of [
     {mode:'spatial-frame-3d',path:'REPLAY',id:'piping-load-cases'},
     {mode:'spatial-frame-3d',path:'CYCLE',id:'contact-history'},
     {mode:'AUTO',id:'piping-load-cases'},
     {mode:'ISO_CASES',id:'piping-load-cases'},
     {mode:'gc3d-cantilever',id:'gc3d-cantilever'},
  ]){
    if(await l('[data-iso-solver-select]').inputValue()!==spec.mode){
      if(!await l('[data-iso-solver-select]').isVisible())await p.getByText('All methods and screening',{exact:true}).click();
      await l('[data-iso-solver-select]').selectOption(spec.mode);
    }
    if(spec.path)await l('[data-spatial-path]').selectOption(spec.path);
    assert.equal(await l('[data-iso-solver-select]').inputValue(),spec.mode);
    const ready=await l('[data-iso-solver-panel]').innerText();
    assert.match(ready,new RegExp(spec.id));
    if(!await l('[data-iso-run-solve]').isEnabled()){
      assert.match(ready,/issues block solving/);const details=p.locator('.iso-warn-box').filter({hasText:'issues block solving'}).first();await details.locator('summary').click();const reason=await details.innerText();assert.ok(reason.length>20);await p.screenshot({path:out+'/'+(spec.path??spec.mode)+'-held.png'});dispatch.push({...spec,status:'HELD',reason});continue;
    }
    const prev=l('.iso-result-summary [role="status"]');
    if(await prev.count())assert.match(await prev.innerText(),/STALE/);
    // During an actual worker request, no old result may be exported under the
    // new fingerprint. Gate one worker load to make the transient observable.
    let unblock,held,continued;const release=new Promise(resolve=>{unblock=resolve;});const hit=new Promise(resolve=>{held=resolve;});const passed=new Promise(resolve=>{continued=resolve;});
    const workerPattern='**/isoSolveWorker.js*';
    if(spec.path==='REPLAY')await p.route(workerPattern,async route=>{held();await release;await route.continue();continued();});
    await l('[data-iso-run-solve]').click();
    if(spec.path==='REPLAY'){try{
      await Promise.race([hit,new Promise((_,reject)=>setTimeout(()=>reject(Error('Worker request not observed')),10000))]);
      await l('[data-iso-cancel-solve]').waitFor({state:'visible'});
      assert.equal(await l('[data-iso-export-results]').isDisabled(),true,'no previous result under new running identity');
      assert.equal(await p.locator('.iso-result-summary').count(),0);
      await p.screenshot({path:out+'/replay-pending-no-stale-export.png'});
    }finally{unblock();await Promise.race([passed,new Promise(resolve=>setTimeout(resolve,10000))]);await p.unroute(workerPattern);}}
    await p.locator('[data-iso-cancel-solve]').waitFor({state:'detached',timeout:60000});
    await p.locator('.iso-result-summary [role="status"]').filter({hasText:'Current'}).waitFor({timeout:60000});
    const raw=await save('[data-iso-export-results]',(spec.path??spec.mode)+'-dispatch.json');
    assert.equal(raw.status,'DONE','accepted transport must be terminal');assert.equal(raw.raw.requestedMode,spec.mode);assert.equal(raw.raw.solverId,spec.id);
    const status=raw.result.status,display=await l('.iso-result-summary').innerText();
    assert.ok(typeof status==='string'&&status.length);assert.doesNotMatch(display,/STALE/);
    if(raw.raw.contactFailure||raw.raw.status==='UNAVAILABLE')assert.ok(!/^(CALCULATED|PASS|PASSED)$/.test(status),'unavailable contact result may not pass on worker completion');
    const initial=rows.length;
    // Same independent closed forms as the authored static control. No
    // assumption that one mode's computed values are an independent reference.
    const base=Object.fromEntries(rows.slice(0,6).map(row=>[row.quantity,row.expected]));
    for(const [quantity,actual] of [['root Fz N',raw.result.nodeReactions.N1[2]],['root My Nmm',raw.result.nodeReactions.N1[4]],['tip Uz mm',raw.result.nodeDisplacements.N2[2]],['root bending MPa',raw.result.elementStresses.S1.stressMPa]])check((spec.path??spec.mode)+' '+quantity,actual,base[quantity]);
    if(raw.result.modalCheck?.status==='CALCULATED'){
      const D=.1143,t=.006,L=2,m=base['mass kg']/L,E=29.5e6*6894.757293168361,I=Math.PI*(D**4-(D-2*t)**4)/64,omega=1.875104068711961**2*Math.sqrt(E*I/m)/L**2,f=omega/(2*Math.PI);
      for(const actual of raw.result.modalFrequenciesHz.slice(0,2)){const errorPct=100*Math.abs((actual-f)/f);assert.ok(errorPct<1,'cantilever first modal family error '+errorPct);rows.push({quantity:(spec.path??spec.mode)+' first bending Hz',actual,expected:f,errorPct});}
    }
    dispatch.push({...spec,status,kernelStatus:raw.raw.status,transportStatus:raw.status,display,companionChecks:Object.keys(raw.raw.companionChecks??{}),comparisons:rows.slice(initial)});
    await p.screenshot({path:out+'/'+(spec.path??spec.mode)+'-dispatch.png'});
  }
  assert.deepEqual(errors,[]);assert.deepEqual(failed,[]);return {tag,status:r.result.status,requestedMode:r.raw.requestedMode,resolvedSolver:r.raw.solverId,rows,summary,dispatch,errors,failed};
 }catch(e){await p.screenshot({path:out+'/'+tag+'-failure.png'});throw e;}finally{await context.close();}
}
try{reports.push(await witness(false),await witness(true));}finally{await writeFile(out+'/blank-solver-receipt.json',JSON.stringify(reports,null,2));await browser.close();}
console.log(JSON.stringify(reports));

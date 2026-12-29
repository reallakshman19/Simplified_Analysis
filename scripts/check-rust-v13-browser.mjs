/** Actual packaged desktop entry point; synthetic, no private source data. */
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {chromium} from 'playwright';
const port=Number(process.env.SA_RUST_PREVIEW_PORT??8211),url='http://127.0.0.1:'+port+'/Simplified_Analysis/';
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port',String(port),'--strictPort',...(process.env.SA_RUST_DIST_DIR?['--outDir',process.env.SA_RUST_DIST_DIR]:[])],{stdio:'inherit'});
let browser;
const until=async fn=>{for(let i=0;i<180;i++){if(await fn())return;await new Promise(r=>setTimeout(r,500));}throw Error('preview server unavailable');};
try{
 await until(async()=>{try{return (await fetch(url)).ok;}catch{return false;}});
 browser=await chromium.launch({...(process.env.SA_CHROMIUM_EXECUTABLE?{executablePath:process.env.SA_CHROMIUM_EXECUTABLE}:{}),headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const page=await browser.newPage({viewport:{width:1440,height:900},acceptDownloads:true});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',route=>{const requestUrl=new URL(route.request().url());return /^https?:$/.test(requestUrl.protocol)&&requestUrl.origin!==new URL(url).origin?route.abort():route.continue();});
 await page.goto(url,{waitUntil:'domcontentloaded',timeout:120000});
 await page.getByTestId('nav-tab-3d-analysis').click({timeout:120000});
 const engine=page.getByTestId('sa-rust-engine');
 assert.equal(await engine.inputValue(),'EXISTING');
 const d=114.3,t=6,L=2000,E=200e9;
 const state={schemaVersion:'3d-calc-project-v1',model:{nodes:{A:{pos:[0,0,0],type:'anchor'},B:{pos:[L,0,0],type:'free'}},segments:[{id:'P',startNode:'A',endNode:'B',type:'PIPE',compType:'PIPE',length_mm:L,length_in:L/25.4,od_in:d/25.4,wt_in:t/25.4,material:'A106-B',pipe:{material:'A106-B',od_mm:d,wall_mm:t,materialDensity_kg_m3:7850},contents:{fluidDensity_kg_m3:0},insulation:{thickness_mm:0},component:{componentWeight_kg:0}}],fittingData:{}},params:{E_psi:E/6894.757293168},settings:{verticalAxis:'Z'},weightDefaults:{enabled:false},loadCases:{poisson:.3}};
 await page.getByTestId('3d-simplified-open-project-input').setInputFiles({name:'synthetic-cold.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(state))});
 await page.waitForFunction(()=>/Opened/.test(document.querySelector('[data-testid="3d-simplified-project-message"]')?.textContent??''),undefined,{timeout:30000});
 const save=async()=>{const [dl]=await Promise.all([page.waitForEvent('download'),page.getByTestId('3d-simplified-save-project').click()]);return JSON.parse(readFileSync(await dl.path(),'utf8'));};
 const original=await save();
 await engine.selectOption('COMPARE_BOTH');
 await page.getByTestId('sa-rust-poisson').fill('0.3');
 await page.getByTestId('sa-rust-evidence-ref').fill('Independent synthetic 200 GPa one-material dry cantilever reference');
 await page.getByTestId('sa-rust-preview').click();
 const status=page.getByTestId('sa-rust-status');
 await page.waitForFunction(()=>['READY','HOLD'].includes(document.querySelector('[data-testid="sa-rust-status"]')?.textContent),undefined,{timeout:40000});
 assert.equal(await status.innerText(),'READY',await page.getByTestId('sa-rust-cold-panel').innerText());
 assert.equal(await page.getByTestId('sa-rust-solve').isDisabled(),true);
 await page.getByTestId('sa-rust-accept').check();
 // Separate authored cyclic path runs the actual existing precision frame in a worker.
 await page.getByTestId('sa-cyclic-panel').locator('summary').click();
 await page.getByTestId('sa-cyclic-node-0').selectOption('B');
 await page.getByTestId('sa-cyclic-axis-0').selectOption('Z');
 await page.getByTestId('sa-cyclic-direction-0').selectOption('DOUBLE_ACTING');
 await page.getByTestId('sa-cyclic-k1-0').fill('1000');
 await page.getByTestId('sa-cyclic-k2-0').fill('100');
 await page.getByTestId('sa-cyclic-fy-0').fill('30');
 await page.getByTestId('sa-cyclic-factors').fill('0,0.1,1,2,1.95,1,0,-1,-2,-1.95,0,1');
 await page.getByTestId('sa-cyclic-accept').check();
 await page.getByTestId('sa-cyclic-run').click();
 await page.waitForFunction(()=>['REFERENCE_CALCULATED','REFERENCE_REJECTED'].includes(document.querySelector('[data-testid="sa-cyclic-status"]')?.textContent),undefined,{timeout:120000});
 assert.equal(await page.getByTestId('sa-cyclic-status').innerText(),'REFERENCE_CALCULATED',await page.getByTestId('sa-cyclic-panel').innerText());
 const cyclicText=await page.getByTestId('sa-cyclic-result').innerText();
 for(const branch of ['YIELD_NEGATIVE','ELASTIC','YIELD_POSITIVE'])assert.match(cyclicText,new RegExp(branch));
 const [cyclicDl]=await Promise.all([page.waitForEvent('download'),page.getByTestId('sa-cyclic-export').click()]);
 const cyclicReceipt=JSON.parse(readFileSync(await cyclicDl.path(),'utf8'));
 assert.equal(cyclicReceipt.solverRoute,'EXPLICIT_AUTHORED_EXISTING_PRECISION_FRAME');
 assert.equal(cyclicReceipt.result.acceptedSteps,12);
 assert.equal(await status.innerText(),'READY');
 // Abort the local artifact request; verify HOLD rather than inline/legacy fallback.
 await page.route('**/*.wasm',r=>r.abort());
 await page.getByTestId('sa-rust-solve').click();
 await page.waitForFunction(()=>document.querySelector('[data-testid="sa-rust-status"]')?.textContent==='HOLD',undefined,{timeout:40000});
 assert.equal(await page.getByTestId('sa-rust-results').count(),0);
 await page.unroute('**/*.wasm');
 // Fresh review, cancel a blocked asset request; then restart exact input.
 await page.getByTestId('sa-rust-preview').click();
 await page.waitForFunction(()=>document.querySelector('[data-testid="sa-rust-status"]')?.textContent==='READY',undefined,{timeout:40000});
 await page.getByTestId('sa-rust-accept').check();
 await page.route('**/*.wasm',async r=>{await new Promise(f=>setTimeout(f,3000));await r.continue().catch(()=>{});});
 await page.getByTestId('sa-rust-solve').click();
 await page.getByTestId('sa-rust-cancel').click();
 await page.waitForFunction(()=>document.querySelector('[data-testid="sa-rust-status"]')?.textContent==='READY',undefined,{timeout:40000});
 assert.equal(await page.getByTestId('sa-rust-results').count(),0);
 await page.unroute('**/*.wasm');
 await page.getByTestId('sa-rust-solve').click();
 await page.waitForFunction(()=>['REFERENCE_CALCULATED','HOLD'].includes(document.querySelector('[data-testid="sa-rust-status"]')?.textContent),undefined,{timeout:120000});
 assert.equal(await status.innerText(),'REFERENCE_CALCULATED',await page.getByTestId('sa-rust-cold-panel').innerText());
 const out=page.getByTestId('sa-rust-results');assert.match(await out.innerText(),/DIAGNOSTIC_ONLY/);assert.match(await out.innerText(),/Code assessment NOT EVALUATED/);
 const [receiptDl]=await Promise.all([page.waitForEvent('download'),page.getByTestId('sa-rust-receipt-download').click()]);const receipt=JSON.parse(readFileSync(await receiptDl.path(),'utf8'));
 assert.equal(receipt.result.passesB313,null);assert.equal(receipt.engineeringQualified,false);
 const q=Math.PI/4*((d/1000)**2-((d-2*t)/1000)**2)*7850*9.80665,I=Math.PI/64*((d/1000)**4-((d-2*t)/1000)**4),expected=-q*(L/1000)**4/(8*E*I);
 assert.ok(Math.abs(receipt.result.caseResults[0].nodeDofs[1][1]-expected)<1e-10);
 // Actual signed comparator: independent analytic original, filled exported template.
 await page.getByTestId('sa-signed-benchmark').locator('summary').click();
 const [templateDl]=await Promise.all([page.waitForEvent('download'),page.getByTestId('sa-signed-template').click()]);
 const template=JSON.parse(readFileSync(await templateDl.path(),'utf8'));
 assert.ok(template.rows.every(r=>r.values.every(v=>v===null)));
 const target=template.rows.find(r=>r.targetKey===JSON.stringify(['node','A',null,'reactionForce']));
 Object.assign(target,{sourceRecord:'hand gravity reaction at A',values:[0,q*L/1000,0],sense:1});
 Object.assign(template,{sourceRef:'Authored independent hand reference',referenceFrame:'Y-up right handed',frameReviewed:true,rows:[target]});
 await page.getByTestId('sa-signed-reference-file').setInputFiles({name:'authored-original.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(template))});
 await page.getByTestId('sa-signed-report').waitFor();
 assert.match(await page.getByTestId('sa-signed-report').innerText(),/1\/\d+ rows compared.*0 sign reversals/);
 const [signedCompareDl]=await Promise.all([page.waitForEvent('download'),page.getByTestId('sa-signed-report').getByRole('button',{name:'Export full signed comparison'}).click()]);
 const signedComparison=JSON.parse(readFileSync(await signedCompareDl.path(),'utf8'));assert.ok(Math.abs(signedComparison.rows[0].delta[1])<1e-7);
 // Visible signed rows link back to the live node/member by ID.
 await out.getByRole('button',{name:'P',exact:true}).click();
 await page.getByRole('button',{name:'Close cold reference solver'}).click();
 assert.deepEqual((await save()).model,original.model);
 await engine.selectOption('EXISTING');
 assert.equal(await engine.inputValue(),'EXISTING');
 assert.equal(await page.getByTestId('sa-rust-cold-panel').count(),0);
 // Actual W+H zero-rate hanger: the support audit preserves its force but the
 // restraint-only nodal result must not double count an external load.
 const hangerState=structuredClone(state),H=500;
 Object.assign(hangerState.model.nodes.B,{type:'spring',supportType:'spring',spring_N_per_mm:0,spring_preload_N:H});
 await page.getByTestId('3d-simplified-open-project-input').setInputFiles({name:'authored-zero-rate-hanger.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(hangerState))});
 await page.waitForFunction(()=>/Opened authored-zero-rate-hanger/.test(document.querySelector('[data-testid="3d-simplified-project-message"]')?.textContent??''),undefined,{timeout:30000});
 const beforeH=await save();
 assert.equal(beforeH.model.nodes.B.spring_N_per_mm,0);
 assert.equal(beforeH.awaitingReview,true,'native legacy installed-spring preview must stay unqualified');
 await engine.selectOption('RUST');
 await page.getByTestId('sa-rust-formula').selectOption('W+H');
 await page.getByTestId('sa-rust-poisson').fill('.3');
 await page.getByTestId('sa-rust-evidence-ref').fill('Authored W+H cantilever: zero-rate upward 500 N H, no restraint at B');
 await page.getByTestId('sa-rust-preview').click();
 await page.waitForFunction(()=>['READY','HOLD'].includes(document.querySelector('[data-testid="sa-rust-status"]')?.textContent),undefined,{timeout:40000});
 assert.equal(await status.innerText(),'READY',await page.getByTestId('sa-rust-cold-panel').innerText());
 assert.match(await page.getByTestId('sa-rust-review-summary').innerText(),/1 restraint laws, 1 zero-rate H loads/);
 await page.getByTestId('sa-rust-accept').check();
 await page.getByTestId('sa-rust-solve').click();
 await page.waitForFunction(()=>['REFERENCE_CALCULATED','HOLD'].includes(document.querySelector('[data-testid="sa-rust-status"]')?.textContent),undefined,{timeout:120000});
 assert.equal(await status.innerText(),'REFERENCE_CALCULATED',await page.getByTestId('sa-rust-cold-panel').innerText());
 assert.match(await out.innerText(),/APPLIED_H_LOAD/);
 assert.match(await out.innerText(),/not a restraint reaction/);
 const nodeTable=out.getByRole('heading',{name:/^Signed node displacements and reactions/}).locator('..');
 const tipRow=nodeTable.locator('tbody tr').filter({has:page.getByRole('button',{name:'B',exact:true})});
 assert.match(await tipRow.locator('td').nth(3).innerText(),/^0\.000000 \/ 0\.000000 \/ 0\.000000$/);
 assert.match(await tipRow.locator('td').nth(5).innerText(),/^0\.000000 \/ 0\.000000 \/ 500\.0000$/);
 const [signedDl]=await Promise.all([page.waitForEvent('download'),out.getByRole('button',{name:'Export signed results'}).click()]);
 const signed=JSON.parse(readFileSync(await signedDl.path(),'utf8'));
 const B=signed.projected.nodeRows.find(n=>n.id==='B'),A=signed.projected.nodeRows.find(n=>n.id==='A');
 assert.deepEqual(B.reaction_N,[0,0,0]);assert.deepEqual(B.appliedH_N,[0,0,H]);
 assert.ok(signed.projected.supportRows.some(s=>s.nodeId==='B'&&s.appliedH===true&&s.classification==='APPLIED_H_LOAD'&&s.force_N[2]===H));
 const len=L/1000,expectedH=expected+H*len**3/(3*E*I);
 assert.ok(Math.abs(B.displacement_mm[2]-expectedH*1000)<1e-7);
 assert.ok(Math.abs(A.reaction_N[2]-(q*len-H))<1e-6);
 assert.ok(Math.abs(A.moment_Nm[1]-(H*len-q*len**2/2))<1e-6);
 const [rawHDl]=await Promise.all([page.waitForEvent('download'),page.getByTestId('sa-rust-receipt-download').click()]);
 const rawH=JSON.parse(readFileSync(await rawHDl.path(),'utf8'));
 const hidx=rawH.spec.supports.findIndex(s=>s.kind==='spring_hanger'&&s.springRateNm===0);
 assert.ok(hidx>=0);
 assert.equal(rawH.spec.supports[hidx].coldLoadN,H);
 assert.deepEqual(rawH.result.caseResults[0].supportReactions.find(s=>s.supportIndex===hidx).forceN,[0,H,0]);
 assert.equal(rawH.engineeringQualified,false);
 assert.equal(rawH.result.passesB313,null);
 await page.getByRole('button',{name:'Close cold reference solver'}).click();
 const afterH=await save();
 assert.deepEqual(afterH.model,beforeH.model);
 assert.equal(afterH.awaitingReview,true,'optional solve does not release legacy preview');
 await engine.selectOption('EXISTING');
 assert.equal(await page.getByTestId('sa-rust-cold-panel').count(),0);
 console.log('PASS actual W+H browser: zero-rate H shown as applied load, not reaction; visible signed rows, raw receipt/export, signed root reaction/moment, independent displacement, default and model unchanged.');

 // No blanket preview bypass: changing any independent engineering authority
 // must still reject the scoped Rust reference, while the saved native data
 // remains downloadable (no additional release or export gate).
 for(const [label,mutate] of [
   ['missing-preload',m=>{m.model.nodes.B.spring_preload_N=null;}],
   ['negative-preload',m=>{m.model.nodes.B.spring_preload_N=-500;}],
   ['missing-rate',m=>{m.model.nodes.B.spring_N_per_mm=null;}],
   ['negative-rate',m=>{m.model.nodes.B.spring_N_per_mm=-1;}],
   ['unrelated-source-hold',m=>{m.sourceCriticalHolds=['Independent source load authority unresolved'];}],
 ]){
  const bad=structuredClone(hangerState);mutate(bad);
  const name=label+'.json';
  await page.getByTestId('3d-simplified-open-project-input').setInputFiles({name,mimeType:'application/json',buffer:Buffer.from(JSON.stringify(bad))});
  await page.waitForFunction(name=>document.querySelector('[data-testid="3d-simplified-project-message"]')?.textContent?.includes('Opened '+name),name,{timeout:30000});
  const savedBad=await save();
  await engine.selectOption('RUST');
  await page.getByTestId('sa-rust-formula').selectOption('W+H');
  await page.getByTestId('sa-rust-poisson').fill('.3');
  await page.getByTestId('sa-rust-evidence-ref').fill('Authored negative control '+label);
  await page.getByTestId('sa-rust-preview').click();
  await page.waitForFunction(()=>['READY','HOLD'].includes(document.querySelector('[data-testid="sa-rust-status"]')?.textContent),undefined,{timeout:40000});
  assert.equal(await status.innerText(),'HOLD',label+' should not enter a reviewed Rust solve');
  assert.equal(await page.getByTestId('sa-rust-results').count(),0);
  await page.getByRole('button',{name:'Close cold reference solver'}).click();
  assert.deepEqual((await save()).model,savedBad.model);
  await engine.selectOption('EXISTING');
 }
 console.log('PASS packaged negative controls: missing/negative rate and H, and unrelated source hold, do not enter optional Rust reference; native save remains available.');


 // Positive clearance + effective friction is informational only. A 45-degree
 // specimen with 0.05 mm clearance closes and sticks. The exact accepted
 // increments remain in the authenticated receipt and projected export.
 for(const [label,gap,mu,warn] of [['positive-clearance-friction',.05,.3,true],['zero-clearance-friction',0,.3,false],['positive-clearance-no-friction',.05,0,false]]){
  const contactState=structuredClone(state),name=label+'.json';
  Object.assign(contactState.model.nodes.B,{pos:[L*Math.SQRT1_2,0,L*Math.SQRT1_2],type:'rest',supportType:'rest',gap_mm:gap,frictionFactor:mu});
  contactState.loadCases.includeFriction=true;
  await page.getByTestId('3d-simplified-open-project-input').setInputFiles({name,mimeType:'application/json',buffer:Buffer.from(JSON.stringify(contactState))});
  await page.waitForFunction(name=>document.querySelector('[data-testid="3d-simplified-project-message"]')?.textContent?.includes('Opened '+name),name,{timeout:30000});
  const before=await save();
  await engine.selectOption('RUST');
  await page.getByTestId('sa-rust-poisson').fill('.3');
  await page.getByTestId('sa-rust-evidence-ref').fill('Independent inclined cantilever friction schedule control '+label);
  if(warn){
   await page.getByTestId('sa-rust-schedule-mode').selectOption('EVENT_ALIGNED');
   await page.getByTestId('sa-rust-fraction-tolerance').fill('0.0000001');
   await page.getByTestId('sa-rust-max-probes').fill('128');
  }
  await page.getByTestId('sa-rust-preview').click();
  await page.waitForFunction(()=>['READY','HOLD'].includes(document.querySelector('[data-testid="sa-rust-status"]')?.textContent),undefined,{timeout:40000});
  assert.equal(await status.innerText(),'READY',await page.getByTestId('sa-rust-cold-panel').innerText());
  const displayWarning=/Positive clearance \+ friction: stick reaction can depend/;
  assert.equal(displayWarning.test(await page.getByTestId('sa-rust-review-summary').innerText()),warn);
  await page.getByTestId('sa-rust-accept').check();
  assert.equal(await page.getByTestId('sa-rust-solve').isEnabled(),true);
  if(warn){
   await page.getByTestId('sa-rust-solve').click();
   await page.waitForFunction(()=>['REFERENCE_CALCULATED','HOLD'].includes(document.querySelector('[data-testid="sa-rust-status"]')?.textContent),undefined,{timeout:120000});
   assert.equal(await status.innerText(),'REFERENCE_CALCULATED',await page.getByTestId('sa-rust-cold-panel').innerText());
   const [rawDl]=await Promise.all([page.waitForEvent('download'),page.getByTestId('sa-rust-receipt-download').click()]);
   const raw=JSON.parse(readFileSync(await rawDl.path(),'utf8'));
   const steps=raw.result.caseHistory.filter(h=>h.accepted);
   assert.equal(steps.at(-1).exactContacts[0].status,'STICK');
   const warning=await page.getByTestId('sa-rust-friction-schedule-warning').innerText();
   assert.match(warning,displayWarning);
   assert.ok(warning.includes('accepted '+steps.length+' increments'));
   assert.equal(steps.at(-1).fraction,1);
   assert.ok(!Object.hasOwn(raw,'warnings'));
   const [projectedDl]=await Promise.all([page.waitForEvent('download'),out.getByRole('button',{name:'Export signed results'}).click()]);
   const exported=JSON.parse(readFileSync(await projectedDl.path(),'utf8'));
   assert.ok(exported.warnings.some(w=>displayWarning.test(w)));
   assert.deepEqual(exported.projected.contactHistory,raw.result.caseHistory);
   assert.match(await page.getByTestId('sa-rust-event-schedule-result').innerText(),/APPLIED/);
   assert.ok(exported.scheduleReceipt.events.length>0);
   assert.deepEqual(exported.scheduleReceipt.acceptedFractions,steps.map(h=>h.fraction));
   assert.deepEqual(raw.spec.referenceCase.loadFractions,steps.map(h=>h.fraction));
  }
  await page.getByRole('button',{name:'Close cold reference solver'}).click();
  assert.deepEqual((await save()).model,before.model);
  await engine.selectOption('EXISTING');
 }
 console.log('PASS packaged friction warning: positive clearance + friction remains READY and calculates; actual accepted count and full raw/exported fractions agree; zero clearance and zero friction do not warn; native model unchanged.');

 assert.equal(errors.length,0,errors.join('\n'));
 console.log('PASS network-isolated packaged UI: existing default, live authored model, explicit review, asset failure HOLD, cancel/restart, Compare Both, independent deflection, signed receipt, ID selection, unchanged saved model.');
}finally{await browser?.close();server.kill();}

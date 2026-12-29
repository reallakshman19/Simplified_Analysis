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
 // Visible signed rows link back to the live node/member by ID.
 await out.getByRole('button',{name:'P',exact:true}).click();
 await page.getByRole('button',{name:'Close cold reference solver'}).click();
 assert.deepEqual((await save()).model,original.model);
 await engine.selectOption('EXISTING');
 assert.equal(await engine.inputValue(),'EXISTING');
 assert.equal(await page.getByTestId('sa-rust-cold-panel').count(),0);
 assert.equal(errors.length,0,errors.join('\n'));
 console.log('PASS network-isolated packaged UI: existing default, live authored model, explicit review, asset failure HOLD, cancel/restart, Compare Both, independent deflection, signed receipt, ID selection, unchanged saved model.');
}finally{await browser?.close();server.kill();}

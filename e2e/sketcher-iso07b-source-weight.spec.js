import fs from 'node:fs';import {test,expect} from '@playwright/test';import {openApp,openSketcher} from './helpers/appNavigation.js';import {enableE2EMode} from './helpers/sketcherActions.js';
test('actual source-writer UXML exact source gravity diagnostic stays separate',async({page})=>{
 test.setTimeout(120000);await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await openApp(page);await openSketcher(page);
 const commands=page.getByRole('button',{name:'Commands',exact:true});if(await commands.getAttribute('aria-pressed')!=='true')await commands.click();
 await page.getByTestId('sketcher-source-import').setInputFiles('tests/fixtures/uxml/pts-exact-source-weight-control.uxml');await expect(page.getByTestId('sketcher-view-hud')).toContainText('3 nodes / 2 segments',{timeout:60000});
 await page.getByTestId('sketcher-push-to-3d-simplified').click();await expect(page.getByTestId('3d-simplified-analysis-tab')).toBeVisible();
 await page.getByRole('button',{name:'Exact source weight diagnostic',exact:true}).click();const p=page.getByTestId('pts-exact-source-weight');
 await p.getByLabel('Source weight modulus MPa').fill('200000');await p.getByLabel('Source weight Poisson').fill('.3');await p.getByLabel('Confirm gravity-only source diagnostic').check();await p.getByRole('button',{name:'Review exact source projection'}).click();await expect(p.getByTestId('source-weight-preview')).toContainText('READY · 2 exact source members');
 await p.getByRole('button',{name:'Run source weight diagnostic'}).click();await expect(p.getByTestId('source-weight-result')).toContainText('CALCULATED · DIAGNOSTIC ONLY',{timeout:30000});await expect(p.getByTestId('source-weight-result')).toContainText('48.57697 kg');await expect(p.getByTestId('source-weight-result')).toContainText('476.3773');
});
for(const [gapFile,gap,sourceR,sourceTip,mode] of [['0p25',.25,121.23597423888012,-.25,'NORMAL'],['1',1,0,-.7779803940793205,'OPEN']]){
 test('original source frictionless REST gap '+gap+' mm preserves exact native contact mode',async({page})=>{
  test.setTimeout(120000);await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await openApp(page);await openSketcher(page);
  const commands=page.getByRole('button',{name:'Commands',exact:true});if(await commands.getAttribute('aria-pressed')!=='true')await commands.click();
  await page.getByTestId('sketcher-source-import').setInputFiles('tests/fixtures/uxml/source-contact-reference/pts-exact-tip-rest-gap-'+gapFile+'.uxml');
  await expect(page.getByTestId('sketcher-view-hud')).toContainText('3 nodes / 2 segments',{timeout:60000});
  expect(await page.evaluate(()=>window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__.getState().nodes.U3.frictionFactor)).toBe(0);
  await page.getByTestId('sketcher-push-to-3d-simplified').click();await expect(page.getByTestId('3d-simplified-analysis-tab')).toBeVisible();
  await expect.poll(()=>page.evaluate(()=>window.useAppStore.getState().activeReportContext?.result?.supportLoads?.loadCases?.status),{timeout:30000}).toBe('CALCULATED');
  const sus=await page.evaluate(()=>window.useAppStore.getState().activeReportContext.result.supportLoads.loadCases.cases.find(c=>c.id==='SUS'));
  const r=sus.rows.find(x=>x.nodeId==='U3');expect(sus.contactConverged).toBe(true);expect(sus.contact.states.find(c=>c.nodeId==='U3').mode).toBe(mode);expect(r.gap_mm).toBe(gap);expect(r.frictionLimit_N).toBe(0);expect(r.F_N.Z).toBeCloseTo(sourceR,6);expect(r.move_mm.Z).toBeCloseTo(sourceTip,8);
 });
}

test('original PTS reviewed ideal positive REST preserves signed native load-case contact',async({page})=>{
 test.setTimeout(120000);await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await openApp(page);await openSketcher(page);
 const commands=page.getByRole('button',{name:'Commands',exact:true});if(await commands.getAttribute('aria-pressed')!=='true')await commands.click();
 await page.getByTestId('sketcher-source-import').setInputFiles('tests/fixtures/uxml/source-contact-reference/pts-exact-tip-rest-positive.uxml');
 await expect(page.getByTestId('sketcher-view-hud')).toContainText('3 nodes / 2 segments',{timeout:60000});
 expect(await page.evaluate(()=>window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__.getState().nodes.U3.frictionFactor)).toBe(.3);
 await page.getByTestId('sketcher-push-to-3d-simplified').click();await expect(page.getByTestId('3d-simplified-analysis-tab')).toBeVisible();
 await expect.poll(()=>page.evaluate(()=>window.useAppStore.getState().activeReportContext?.result?.supportLoads?.loadCases?.status),{timeout:30000}).toBe('CALCULATED');
 const install=page.getByTestId('3d-simplified-case-install');if(!await install.isVisible())await page.getByTestId('3d-simplified-params-toggle').click();
 await page.getByTestId('3d-simplified-case-install-unit').selectOption('F');await page.getByTestId('3d-simplified-case-operating-unit').selectOption('F');await install.fill('70');
 const state=()=>page.evaluate(()=>window.useAppStore.getState().activeReportContext?.result?.supportLoads?.loadCases?.cases?.find(c=>c.id==='OPE'));
 for(const [T,mode,F,X] of [[70,'STICK',0,0],[450,'SLIP',-36.37079227166404,5.266492025289587],[20,'SLIP',36.37079227166404,-.5898253586229187]]){
  await page.getByTestId('3d-simplified-case-operating').fill(String(T));
  await expect.poll(async()=> (await state())?.rows?.find(r=>r.nodeId==='U3')?.move_mm?.X,{timeout:30000}).toBeCloseTo(X,7);
  const c=await state(),r=c.rows.find(r=>r.nodeId==='U3'),contact=c.contact.states.find(x=>x.nodeId==='U3');expect(c.contactConverged).toBe(true);expect(contact.mode).toBe(mode);expect(contact.frictionLimit_N).toBeCloseTo(36.37079227166404,6);expect(contact.friction_N[0]).toBeCloseTo(F,6);expect(r.F_N.Z).toBeCloseTo(121.23597423888012,6);
 }
});

test('original PTS source two distinct T/P members: explicit grade curve opt-in matches original source result',async({page})=>{
 test.setTimeout(120000);await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await openApp(page);await openSketcher(page);
 const commands=page.getByRole('button',{name:'Commands',exact:true});if(await commands.getAttribute('aria-pressed')!=='true')await commands.click();
 await page.getByTestId('sketcher-source-import').setInputFiles('tests/fixtures/uxml/source-contact-reference/pts-exact-two-member-process.uxml');
 await expect(page.getByTestId('sketcher-view-hud')).toContainText('3 nodes / 2 segments',{timeout:60000});
 await page.getByTestId('sketcher-push-to-3d-simplified').click();await expect(page.getByTestId('3d-simplified-analysis-tab')).toBeVisible();
 await expect.poll(()=>page.evaluate(()=>window.useAppStore.getState().activeReportContext?.result?.supportLoads?.loadCases?.status),{timeout:30000}).toBe('CALCULATED');
 const install=page.getByTestId('3d-simplified-case-install');if(!await install.isVisible())await page.getByTestId('3d-simplified-params-toggle').click();
 await page.getByTestId('3d-simplified-case-install-unit').selectOption('C');await install.fill('20');
 await page.getByTestId('3d-calc-source-member-process').check();
 const legacy=()=>page.evaluate(()=>window.useAppStore.getState().activeReportContext?.result?.supportLoads?.loadCases?.cases?.find(c=>c.id==='OPE')?.nodeDisplacements?.U3?.dx_mm);
 await expect.poll(legacy,{timeout:30000}).toBeCloseTo(3.1408850510432433,7);
 const exact=page.getByTestId('3d-calc-pts-grade-curves');await expect(exact).not.toBeChecked();await exact.check();
 await expect.poll(legacy,{timeout:30000}).toBeCloseTo(3.14429245845065,7);
 await expect.poll(()=>page.evaluate(()=>window.useAppStore.getState().activeReportContext?.result?.supportLoads?.loadCases?.memberProcess?.caseInputs?.OPE?.map(r=>[r.pressure_MPa,r.thermalStrain,r.pressureAxialBasis])),{timeout:30000}).toEqual([[.5,.0009246666666666666,'CLOSED_END_EXTENSION'],[1.5,.0022029999999999997,'CLOSED_END_EXTENSION']]);
});

test('original PTS ideal REST exact source history: actual worker, sequential slip/lift/recontact and export',async({page})=>{
 test.setTimeout(120000);await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await openApp(page);await openSketcher(page);
 const commands=page.getByRole('button',{name:'Commands',exact:true});if(await commands.getAttribute('aria-pressed')!=='true')await commands.click();
 await page.getByTestId('sketcher-source-import').setInputFiles('tests/fixtures/uxml/source-contact-reference/pts-exact-tip-rest-positive.uxml');await expect(page.getByTestId('sketcher-view-hud')).toContainText('3 nodes / 2 segments',{timeout:60000});
 await page.getByTestId('sketcher-push-to-3d-simplified').click();await expect(page.getByTestId('3d-simplified-analysis-tab')).toBeVisible();
 await expect.poll(()=>page.evaluate(()=>window.useAppStore.getState().activeReportContext?.result?.supportLoads?.loadCases?.status),{timeout:30000}).toBe('CALCULATED');
 await page.getByRole('button',{name:'Exact source contact history',exact:true}).click();const panel=page.getByTestId('pts-exact-source-contact-history');
 await panel.getByLabel('Source history modulus MPa').fill('203395.340148456');await panel.getByLabel('Source history Poisson').fill('.3');await panel.getByRole('button',{name:'Load hypothetical example path'}).click();await panel.getByLabel('Confirm explicit hypothetical source history diagnostic').check();
 await panel.getByRole('button',{name:'Review exact source contact'}).click();await expect(panel.getByTestId('source-history-preview')).toContainText('READY · 2 exact source members');
 await panel.getByRole('button',{name:'Run source contact history'}).click();const result=panel.getByTestId('source-history-result');await expect(result).toContainText('CALCULATED · DIAGNOSTIC ONLY',{timeout:30000});
 await expect(result).toContainText('363.6825');await expect(result.getByTestId('source-history-stage-LIFT')).toContainText('OPEN');await expect(result.getByTestId('source-history-stage-RECONTACT')).toContainText('STICK');await expect(result.getByTestId('source-history-stage-COOL')).toContainText('36.37079');
 const download=page.waitForEvent('download',{timeout:30000});await panel.getByRole('button',{name:'Export verified diagnostic JSON'}).click();expect((await download).suggestedFilename()).toBe('pts-exact-source-contact-history-DIAGNOSTIC.json');
});

test('original PTS catalogue elbow dry body mass counted once in native source arc and tangent stations',async({page})=>{
 test.setTimeout(120000);await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await openApp(page);await openSketcher(page);
 const commands=page.getByRole('button',{name:'Commands',exact:true});if(await commands.getAttribute('aria-pressed')!=='true')await commands.click();
 await page.getByTestId('sketcher-source-import').setInputFiles('tests/fixtures/uxml/source-contact-reference/pts-exact-elbow-mass.uxml');await expect(page.getByTestId('sketcher-view-hud')).toContainText('3 nodes / 2 segments',{timeout:60000});
 await page.getByTestId('sketcher-push-to-3d-simplified').click();await expect(page.getByTestId('3d-simplified-analysis-tab')).toBeVisible();
 await expect.poll(()=>page.evaluate(()=>window.useAppStore.getState().activeReportContext?.result?.supportLoads?.loadCases?.status),{timeout:30000}).toBe('CALCULATED');
 const install=page.getByTestId('3d-simplified-case-install');if(!await install.isVisible())await page.getByTestId('3d-simplified-params-toggle').click();
 await page.getByTestId('3d-simplified-case-install-unit').selectOption('C');await install.fill('20');await page.getByTestId('3d-calc-source-member-process').check();
 const result=()=>page.evaluate(()=>window.useAppStore.getState().activeReportContext?.result?.supportLoads?.loadCases);
 await expect.poll(async()=> (await result())?.memberProcess?.solverKnownGravityWeight_N,{timeout:30000}).toBeCloseTo(491.7048695209228,5);
 const r=await result(),arc=r.cases.find(c=>c.id==='SUS').reviewArcStations.rows[0];expect(r.memberProcess.elbows[0].dryMass_kg).toBe(7);expect(r.memberProcess.elbows[0].arcMass_kg).toBeCloseTo(8.966103164400456,7);expect(arc.stations).toHaveLength(19);expect(arc.stations[0].sourceAnchorId).toBe('ELB_S3:a1');expect(arc.stations.at(-1).sourceAnchorId).toBe('ELB_S3:a3');
 await page.getByTestId('3d-simplified-case-elbows').selectOption('CHORDS');await expect.poll(async()=> (await result())?.message,{timeout:30000}).toContain('no verified physical arc');
});

test('original PTS reducing tee owner mass once, exact branch fluid/section and local code HOLD',async({page})=>{
 test.setTimeout(120000);await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await openApp(page);await openSketcher(page);
 const commands=page.getByRole('button',{name:'Commands',exact:true});if(await commands.getAttribute('aria-pressed')!=='true')await commands.click();
 await page.getByTestId('sketcher-source-import').setInputFiles('tests/fixtures/uxml/source-contact-reference/pts-exact-tee-reducing.uxml');await expect(page.getByTestId('sketcher-view-hud')).toContainText('7 nodes / 6 segments',{timeout:60000});
 expect(await page.evaluate(()=>window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__.getState().segments.find(s=>s.properties.sourceProcess?.ptsTee?.role==='BP').properties.sourceProcess.fluidDensity_kg_m3)).toBe(800);
 await page.getByTestId('sketcher-push-to-3d-simplified').click();await expect(page.getByTestId('3d-simplified-analysis-tab')).toBeVisible();
 await expect.poll(()=>page.evaluate(()=>window.useAppStore.getState().activeReportContext?.result?.supportLoads?.loadCases?.status),{timeout:30000}).toBe('CALCULATED');
 const install=page.getByTestId('3d-simplified-case-install');if(!await install.isVisible())await page.getByTestId('3d-simplified-params-toggle').click();
 await page.getByTestId('3d-simplified-case-install-unit').selectOption('C');await install.fill('20');await page.getByTestId('3d-calc-source-member-process').check();
 const result=()=>page.evaluate(()=>window.useAppStore.getState().activeReportContext?.result?.supportLoads?.loadCases);
 await expect.poll(async()=> (await result())?.memberProcess?.solverKnownGravityWeight_N,{timeout:30000}).toBeCloseTo(624.8230623706459,5);
 const r=await result(),tee=r.memberProcess.sourceTeeAssemblies[0];expect(tee.totalDryMass_kg).toBe(12);expect(tee.arms.reduce((s,a)=>s+a.dryMass_kg,0)).toBeCloseTo(12,8);expect(tee.arms[2].od_mm).toBe(60.3);expect(tee.arms[2].wall_mm).toBe(3.91);expect(r.code[0].coverage).toBe('PARTIAL_COMPONENT_EXCLUSIONS');expect(r.code[0].maxRatio).toBeNull();expect(r.code[0].excludedComponents).toHaveLength(3);
});

test('original PTS concentric reducer correct tapered gravity, explicit PARTIAL pressure/code outcome',async({page})=>{
 test.setTimeout(120000);await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await openApp(page);await openSketcher(page);
 const commands=page.getByRole('button',{name:'Commands',exact:true});if(await commands.getAttribute('aria-pressed')!=='true')await commands.click();
 await page.getByTestId('sketcher-source-import').setInputFiles('tests/fixtures/uxml/source-contact-reference/pts-exact-concentric-reducer.uxml');await expect(page.getByTestId('sketcher-view-hud')).toContainText('4 nodes / 3 segments',{timeout:60000});
 await page.getByTestId('sketcher-push-to-3d-simplified').click();await expect(page.getByTestId('3d-simplified-analysis-tab')).toBeVisible();
 await expect.poll(()=>page.evaluate(()=>window.useAppStore.getState().activeReportContext?.result?.supportLoads?.loadCases?.status),{timeout:30000}).toBe('CALCULATED');
 const install=page.getByTestId('3d-simplified-case-install');if(!await install.isVisible())await page.getByTestId('3d-simplified-params-toggle').click();
 await page.getByTestId('3d-simplified-case-install-unit').selectOption('C');await install.fill('20');await page.getByTestId('3d-calc-source-member-process').check();
 const result=()=>page.evaluate(()=>window.useAppStore.getState().activeReportContext?.result?.supportLoads?.loadCases);
 await expect.poll(async()=> (await result())?.memberProcess?.solverKnownGravityWeight_N,{timeout:30000}).toBeCloseTo(329.1050398959733,5);
 const r=await result(),q=r.memberProcess.sourcePtsReducers[0];expect(r.status).toBe('PARTIAL');expect(q.dryMass_kg).toBe(3);expect(q.outletOdMm).toBe(60.3);expect(q.outletWallMm).toBe(3.91);expect(r.code[0].excludedComponents).toContain('S2');expect(r.code[0].maxRatio).toBeNull();
});

test('original PTS custom rigid exact link with declared mass, assumed midpoint and code exclusions',async({page})=>{
 test.setTimeout(120000);await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await openApp(page);await openSketcher(page);
 const commands=page.getByRole('button',{name:'Commands',exact:true});if(await commands.getAttribute('aria-pressed')!=='true')await commands.click();
 await page.getByTestId('sketcher-source-import').setInputFiles('tests/fixtures/uxml/source-contact-reference/pts-exact-custom-rigid.uxml');await expect(page.getByTestId('sketcher-view-hud')).toContainText('4 nodes / 3 segments',{timeout:60000});
 await page.getByTestId('sketcher-push-to-3d-simplified').click();await expect(page.getByTestId('3d-simplified-analysis-tab')).toBeVisible();
 await expect.poll(()=>page.evaluate(()=>window.useAppStore.getState().activeReportContext?.result?.supportLoads?.loadCases?.status),{timeout:30000}).toBe('CALCULATED');
 const install=page.getByTestId('3d-simplified-case-install');if(!await install.isVisible())await page.getByTestId('3d-simplified-params-toggle').click();
 await page.getByTestId('3d-simplified-case-install-unit').selectOption('C');await install.fill('20');await page.getByTestId('3d-calc-source-member-process').check();
 const result=()=>page.evaluate(()=>window.useAppStore.getState().activeReportContext?.result?.supportLoads?.loadCases);
 await expect.poll(async()=> (await result())?.memberProcess?.solverKnownGravityWeight_N,{timeout:30000}).toBeCloseTo(668.1477626251167,5);
 const r=await result(),q=r.memberProcess.sourcePtsRigids[0],c=r.cases.find(c=>c.id==='SUS');expect(q.dryMass_kg).toBe(40);expect(q.assumedCenterMm).toEqual([1000,0,0]);expect(c.nodeDisplacements[q.startNodeId].ry_rad).toBeCloseTo(c.nodeDisplacements[q.endNodeId].ry_rad,9);expect(r.code[0].excludedComponents).toContain('S2');expect(r.code[0].maxRatio).toBeNull();
});

for(const [type,mass,W] of [['valve',25,513.165676550113],['flange',10,397.5952708501269]])test('original PTS catalogue '+type+' dry body overrides no source values and suppresses default body/bolt guess',async({page})=>{
 test.setTimeout(120000);await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await openApp(page);await openSketcher(page);
 const commands=page.getByRole('button',{name:'Commands',exact:true});if(await commands.getAttribute('aria-pressed')!=='true')await commands.click();
 await page.getByTestId('sketcher-source-import').setInputFiles('tests/fixtures/uxml/source-contact-reference/pts-exact-catalogue-'+type+'.uxml');await expect(page.getByTestId('sketcher-view-hud')).toContainText('4 nodes / 3 segments',{timeout:60000});
 await page.getByTestId('sketcher-push-to-3d-simplified').click();await expect(page.getByTestId('3d-simplified-analysis-tab')).toBeVisible();
 await expect.poll(()=>page.evaluate(()=>window.useAppStore.getState().activeReportContext?.result?.supportLoads?.loadCases?.status),{timeout:30000}).toBe('CALCULATED');
 const install=page.getByTestId('3d-simplified-case-install');if(!await install.isVisible())await page.getByTestId('3d-simplified-params-toggle').click();
 await page.getByTestId('3d-simplified-case-install-unit').selectOption('C');await install.fill('20');await page.getByTestId('3d-calc-source-member-process').check();
 const result=()=>page.evaluate(()=>window.useAppStore.getState().activeReportContext?.result?.supportLoads?.loadCases);
 await expect.poll(async()=> (await result())?.memberProcess?.solverKnownGravityWeight_N,{timeout:30000}).toBeCloseTo(W,5);
 const r=await result(),q=r.memberProcess.sourcePtsRigids[0];expect(q.dryMass_kg).toBe(mass);expect(q.catalogueId).toBe(type.toUpperCase()+'4-M'+mass);expect(r.code[0].excludedComponents).toContain('S2');expect(r.code[0].maxRatio).toBeNull();
});

test('original generated vertical PTS spring: source rate, unloaded installation, native signed reaction',async({page})=>{
 test.setTimeout(120000);await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await openApp(page);await openSketcher(page);
 const commands=page.getByRole('button',{name:'Commands',exact:true});if(await commands.getAttribute('aria-pressed')!=='true')await commands.click();
 await page.getByTestId('sketcher-source-import').setInputFiles('tests/fixtures/uxml/source-contact-reference/pts-exact-tip-spring.uxml');
 await expect(page.getByTestId('sketcher-view-hud')).toContainText('3 nodes / 2 segments',{timeout:60000});
 expect(await page.evaluate(()=>{const n=window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__.getState().nodes.U3;return [n.spring_N_per_mm,n.spring_preload_N]})).toEqual([2000,0]);
 await page.getByTestId('sketcher-push-to-3d-simplified').click();await expect(page.getByTestId('3d-simplified-analysis-tab')).toBeVisible();
 await expect.poll(()=>page.evaluate(()=>window.useAppStore.getState().activeReportContext?.result?.supportLoads?.loadCases?.status),{timeout:30000}).toBe('CALCULATED');
 const install=page.getByTestId('3d-simplified-case-install');if(!await install.isVisible())await page.getByTestId('3d-simplified-params-toggle').click();
 await page.getByTestId('3d-simplified-case-install-unit').selectOption('C');await install.fill('20');await page.getByTestId('3d-calc-source-member-process').check();await page.getByTestId('3d-calc-pts-grade-curves').check();
 const c=()=>page.evaluate(()=>window.useAppStore.getState().activeReportContext?.result?.supportLoads?.loadCases?.cases?.find(x=>x.id==='SUS'));
 await expect.poll(async()=>(await c())?.rows?.find(x=>x.nodeId==='U3')?.F_N?.Z,{timeout:30000}).toBeCloseTo(160.2391416926977,5);
 const r=await c(),tip=r.rows.find(x=>x.nodeId==='U3'),anchor=r.rows.find(x=>x.nodeId==='U1');
 expect(tip.move_mm.Z).toBeCloseTo(-.08011957084634885,7);expect(anchor.F_N.Z).toBeCloseTo(316.1381989441062,5);expect(anchor.M_Nm.Y).toBeCloseTo(-155.89905725140867,5);
});

test('original PTS compound guide with private ±3mm side clearances is explicitly held instead of fixed',async({page})=>{
 test.setTimeout(120000);await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await openApp(page);await openSketcher(page);
 const commands=page.getByRole('button',{name:'Commands',exact:true});if(await commands.getAttribute('aria-pressed')!=='true')await commands.click();
 await page.getByTestId('sketcher-source-import').setInputFiles('tests/fixtures/uxml/source-contact-reference/pts-exact-rest-guide-clearance.uxml');
 await expect(page.getByTestId('sketcher-view-hud')).toContainText('3 nodes / 2 segments',{timeout:60000});
 await page.getByTestId('sketcher-push-to-3d-simplified').click();await expect(page.getByTestId('3d-calc-import-preview')).toBeVisible();
 await expect(page.getByTestId('3d-calc-model-disposition')).toHaveAttribute('data-model-state','HOLD');
 expect(await page.evaluate(()=>window.useAppStore.getState().activeReportContext??null)).toBeNull();
 await page.getByTestId('3d-simplified-run').click();await expect(page.getByTestId('3d-calc-import-preview')).toBeVisible();expect(await page.evaluate(()=>window.useAppStore.getState().activeReportContext??null)).toBeNull();
});

test('native source guide cases UI reports each signed face without clearing ordinary source HOLD',async({page})=>{
 test.setTimeout(120000);await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await openApp(page);await openSketcher(page);
 const commands=page.getByRole('button',{name:'Commands',exact:true});if(await commands.getAttribute('aria-pressed')!=='true')await commands.click();
 await page.getByTestId('sketcher-source-import').setInputFiles('tests/fixtures/uxml/source-contact-reference/pts-exact-rest-guide-clearance.uxml');
 await expect(page.getByTestId('sketcher-view-hud')).toContainText('3 nodes / 2 segments',{timeout:60000});
 await page.getByTestId('sketcher-push-to-3d-simplified').click();await expect(page.getByTestId('3d-calc-model-disposition')).toHaveAttribute('data-model-state','HOLD');
 await page.getByRole('button',{name:'Native source guide cases',exact:true}).click();const panel=page.getByTestId('native-source-guide-cases');await expect(panel).toBeVisible();
 await panel.getByLabel('Native guide lateral g').fill('1');await panel.getByLabel('Confirm diagnostic scope and hypothetical ±g cases').check();
 await panel.getByRole('button',{name:'Review native source guide cases',exact:true}).click();await expect(panel.getByTestId('native-guide-preview')).toContainText('READY');
 await panel.getByRole('button',{name:'Run native source guide cases',exact:true}).click();await expect(panel.getByTestId('native-guide-result')).toContainText('CALCULATED',{timeout:30000});
 await expect(panel.getByTestId('native-guide-case-SUS')).toContainText('357.283005');
 await expect(panel.getByTestId('native-guide-case-OCC_NEG')).toContainText('271.150675');
 await expect(panel.getByTestId('native-guide-case-OCC_POS')).toContainText('-271.150675');
 await expect(panel.getByTestId('native-guide-case-OCC_NEG').getByRole('row')).toHaveCount(4);
 await expect(page.getByTestId('3d-calc-model-disposition')).toHaveAttribute('data-model-state','HOLD');expect(await page.evaluate(()=>window.useAppStore.getState().activeReportContext??null)).toBeNull();
 await panel.getByLabel('Native guide lateral g').fill('.5');await expect(panel.getByTestId('native-guide-result')).toHaveCount(0);await expect(panel.getByRole('button',{name:'Run native source guide cases',exact:true})).toBeDisabled();
});

test('original ISO Draw Sample Loop native project opens exact six nodes/five members including both arcs without silent solve',async({page})=>{
 test.setTimeout(120000);await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await openApp(page);await openSketcher(page);
 const commands=page.getByRole('button',{name:'Commands',exact:true});if(await commands.getAttribute('aria-pressed')!=='true')await commands.click();
 await page.getByTestId('sketcher-source-import').setInputFiles('tests/fixtures/uxml/pts-sample-loop/native-project.uxml');
 await expect(page.getByTestId('sketcher-view-hud')).toContainText('6 nodes / 5 segments',{timeout:60000});
 const pieces=await page.evaluate(()=>window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__.getState().segments.filter(s=>s.properties.sourceElbowArc).map(s=>s.properties.sourceElbowArc.radius));expect(pieces).toHaveLength(2);for(const radius of pieces)expect(radius).toBeCloseTo(304.8,7);
 await page.getByTestId('sketcher-push-to-3d-simplified').click();await expect(page.getByTestId('3d-calc-import-preview')).toBeVisible();await expect(page.getByTestId('3d-calc-model-disposition')).toHaveAttribute('data-model-state','HOLD');
 await page.getByRole('button',{name:'Native project comparison',exact:true}).click();const panel=page.getByTestId('native-pts-project-cases');await expect(panel).toBeVisible();
 await panel.getByLabel('Confirm partial known-load comparison only').check();await panel.getByRole('button',{name:'Review original project cases'}).click();await expect(panel.getByTestId('native-project-preview')).toContainText('READY');
 await panel.getByRole('button',{name:'Run native project comparison'}).click();await expect(panel.getByTestId('native-project-result')).toContainText('PARTIAL_KNOWN_LOADS',{timeout:30000});
 await expect(panel.getByTestId('native-project-case-SUS')).toContainText('368.679832');await expect(panel.getByTestId('native-project-case-OPE1')).toContainText('7.037805');await expect(panel.getByTestId('native-project-case-SUS')).toContainText('UNKNOWN');
 await expect(page.getByTestId('3d-calc-model-disposition')).toHaveAttribute('data-model-state','HOLD');
 await page.getByRole('button',{name:'Close native project comparison'}).click();
 await page.getByTestId('3d-simplified-run').click();await expect(page.getByTestId('3d-calc-import-preview')).toBeVisible();expect(await page.evaluate(()=>window.useAppStore.getState().activeReportContext??null)).toBeNull();
});

test('explicit complete Sample Loop mock calculates same-source native frame only; original remains immutable',async({page})=>{
 test.setTimeout(120000);await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await openApp(page);await openSketcher(page);
 const commands=page.getByRole('button',{name:'Commands',exact:true});if(await commands.getAttribute('aria-pressed')!=='true')await commands.click();
 await page.getByTestId('sketcher-source-import').setInputFiles('tests/fixtures/uxml/pts-sample-loop/reviewed-complete-mock.uxml');
 await expect(page.getByTestId('sketcher-view-hud')).toContainText('6 nodes / 5 segments',{timeout:60000});await page.getByTestId('sketcher-push-to-3d-simplified').click();
 await page.getByRole('button',{name:'Native project comparison',exact:true}).click();const panel=page.getByTestId('native-pts-project-cases');
 await panel.getByLabel('Use explicit complete mock project (not original inputs)').check();await panel.getByLabel('Confirm explicit complete mock frame comparison only').check();
 await panel.getByRole('button',{name:'Review original project cases'}).click();await expect(panel.getByTestId('native-project-preview')).toContainText('READY');
 await panel.getByRole('button',{name:'Run native project comparison'}).click();await expect(panel.getByTestId('native-project-result')).toContainText('CALCULATED_FRAME_ONLY',{timeout:30000});await expect(panel.getByTestId('native-project-case-OPE1')).toContainText('6.837031');await expect(panel.getByTestId('native-project-case-OPE1')).toContainText('541.619147');
 await expect(page.getByTestId('3d-calc-model-disposition')).toHaveAttribute('data-model-state','HOLD');expect(await page.evaluate(()=>window.useAppStore.getState().activeReportContext??null)).toBeNull();
});

test('support-reviewed frozen WT01 native project retains 40 nodes and 39 members and matches source known loads without ordinary solve',async({page})=>{
 test.setTimeout(120000);await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await openApp(page);await openSketcher(page);
 const commands=page.getByRole('button',{name:'Commands',exact:true});if(await commands.getAttribute('aria-pressed')!=='true')await commands.click();
 await page.getByTestId('sketcher-source-import').setInputFiles('tests/fixtures/uxml/pts-wt01-provisional/native-project.uxml');
 await expect(page.getByTestId('sketcher-view-hud')).toContainText('40 nodes / 39 segments',{timeout:60000});
 await page.getByTestId('sketcher-push-to-3d-simplified').click();
 await expect(page.getByTestId('3d-calc-model-disposition')).toHaveAttribute('data-model-state','HOLD');
 await page.getByRole('button',{name:'Native project comparison',exact:true}).click();const panel=page.getByTestId('native-pts-project-cases');await expect(panel).toBeVisible();
 await panel.getByLabel('Use frozen support-reviewed WT01 provisional project (not WT02)').check();await panel.getByLabel('Confirm partial known-load comparison only').check();
 await panel.getByRole('button',{name:'Review original project cases'}).click();await expect(panel.getByTestId('native-project-preview')).toContainText('READY');
 await panel.getByRole('button',{name:'Run native project comparison'}).click();await expect(panel.getByTestId('native-project-result')).toContainText('PARTIAL_KNOWN_LOADS',{timeout:30000});
 await expect(panel.getByTestId('native-project-case-SUS')).toContainText('1423.637101');await expect(panel.getByTestId('native-project-case-OPE1')).toContainText('-3841.613659');await expect(panel.getByTestId('native-project-case-SUS')).toContainText('UNKNOWN');
 await expect(page.getByTestId('3d-calc-model-disposition')).toHaveAttribute('data-model-state','HOLD');expect(await page.evaluate(()=>window.useAppStore.getState().activeReportContext??null)).toBeNull();
});

test('WT01 reviewed catalogue owners preserve explicit RF valve mass once and zero numerical OLET offset',async({page})=>{
 test.setTimeout(120000);await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await openApp(page);await openSketcher(page);
 const commands=page.getByRole('button',{name:'Commands',exact:true});if(await commands.getAttribute('aria-pressed')!=='true')await commands.click();
 await page.getByTestId('sketcher-source-import').setInputFiles('tests/fixtures/uxml/pts-wt01-provisional/reviewed-owners-project.uxml');
 await expect(page.getByTestId('sketcher-view-hud')).toContainText('40 nodes / 39 segments',{timeout:60000});await page.getByTestId('sketcher-push-to-3d-simplified').click();
 await page.getByRole('button',{name:'Native project comparison',exact:true}).click();const panel=page.getByTestId('native-pts-project-cases');
 await panel.getByLabel('Use frozen support-reviewed WT01 provisional project (not WT02)').check();
 await panel.getByLabel('Use explicit eight-row source catalogue snapshot (three dry owners and duplicated OLET owner still need review)').check();
 await panel.getByLabel('Use separately frozen reviewed owner project (RF valve and massless numerical OLET radial offset)').check();
 await panel.getByLabel('Confirm partial known-load comparison only').check();await panel.getByRole('button',{name:'Review original project cases'}).click();await expect(panel.getByTestId('native-project-preview')).toContainText('READY');
 await panel.getByRole('button',{name:'Run native project comparison'}).click();await expect(panel.getByTestId('native-project-result')).toContainText('PARTIAL_KNOWN_LOADS',{timeout:30000});
 const sus=panel.getByTestId('native-project-case-SUS');await expect(sus).toContainText('1603.833837');await expect(sus.getByRole('row').filter({hasText:'member:S19'})).toContainText('144.000000');await expect(sus.getByRole('row').filter({hasText:'member:S27'})).toContainText('0.000000');
 await expect(page.getByTestId('3d-calc-model-disposition')).toHaveAttribute('data-model-state','HOLD');expect(await page.evaluate(()=>window.useAppStore.getState().activeReportContext??null)).toBeNull();
});

test('WT01 separate all-dry catalogue mock preserves 28 kg and 16 kg tee owners without treating unknown fluid/insulation as complete',async({page})=>{
 test.setTimeout(120000);await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await openApp(page);await openSketcher(page);
 const commands=page.getByRole('button',{name:'Commands',exact:true});if(await commands.getAttribute('aria-pressed')!=='true')await commands.click();
 await page.getByTestId('sketcher-source-import').setInputFiles('tests/fixtures/uxml/pts-wt01-provisional/all-dry-reviewed-project.uxml');
 await expect(page.getByTestId('sketcher-view-hud')).toContainText('40 nodes / 39 segments',{timeout:60000});await page.getByTestId('sketcher-push-to-3d-simplified').click();
 await page.getByRole('button',{name:'Native project comparison',exact:true}).click();const panel=page.getByTestId('native-pts-project-cases');
 await panel.getByLabel('Use frozen support-reviewed WT01 provisional project (not WT02)').check();
 await panel.getByLabel('Use explicit eight-row source catalogue snapshot (three dry owners and duplicated OLET owner still need review)').check();
 await panel.getByLabel('Use separately frozen reviewed owner project (RF valve and massless numerical OLET radial offset)').check();
 await panel.getByLabel('Use dimension-matched approximate tee dry weights 28 kg and 16 kg (separate mock)').check();
 await panel.getByLabel('Confirm partial known-load comparison only').check();await panel.getByRole('button',{name:'Review original project cases'}).click();await expect(panel.getByTestId('native-project-preview')).toContainText('READY');
 await panel.getByRole('button',{name:'Run native project comparison'}).click();await expect(panel.getByTestId('native-project-result')).toContainText('PARTIAL_KNOWN_LOADS',{timeout:30000});
 const sus=panel.getByTestId('native-project-case-SUS');await expect(sus).toContainText('1647.833837');await expect(sus.getByRole('row').filter({hasText:'T1'})).toContainText('28.000000');await expect(sus.getByRole('row').filter({hasText:'T2'})).toContainText('16.000000');
 await expect(sus).toContainText('UNKNOWN');await expect(page.getByTestId('3d-calc-model-disposition')).toHaveAttribute('data-model-state','HOLD');expect(await page.evaluate(()=>window.useAppStore.getState().activeReportContext??null)).toBeNull();
});

test('separate synthetic explicit-mass WT01 native comparison: all owner mass rows known, distinct fluid cases, ordinary Calc HOLD',async({page})=>{
 test.setTimeout(120000);await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await openApp(page);await openSketcher(page);
 const commands=page.getByRole('button',{name:'Commands',exact:true});if(await commands.getAttribute('aria-pressed')!=='true')await commands.click();
 await page.getByTestId('sketcher-source-import').setInputFiles('tests/fixtures/uxml/pts-wt01-provisional/explicit-mass-mock-project.uxml');
 await expect(page.getByTestId('sketcher-view-hud')).toContainText('40 nodes / 39 segments',{timeout:60000});await page.getByTestId('sketcher-push-to-3d-simplified').click();
 await page.getByRole('button',{name:'Native project comparison',exact:true}).click();const panel=page.getByTestId('native-pts-project-cases');
 await panel.getByLabel('Use frozen support-reviewed WT01 provisional project (not WT02)').check();
 await panel.getByLabel('Use explicit eight-row source catalogue snapshot (three dry owners and duplicated OLET owner still need review)').check();
 await panel.getByLabel('Use separately frozen reviewed owner project (RF valve and massless numerical OLET radial offset)').check();
 await panel.getByLabel('Use dimension-matched approximate tee dry weights 28 kg and 16 kg (separate mock)').check();
 await panel.getByLabel('Use separately frozen synthetic WT01 explicit fluid volume / insulation envelope mock (not actual vendor data)').check();
 await panel.getByLabel('Confirm synthetic WT01 mass-complete comparison only').check();
 await panel.getByRole('button',{name:'Review original project cases'}).click();await expect(panel.getByTestId('native-project-preview')).toContainText('all 35 mass owners complete in synthetic data');
 await panel.getByRole('button',{name:'Run native project comparison'}).click();await expect(panel.getByTestId('native-project-result')).toContainText('MASS_COMPLETE_FRAME_PARTIAL',{timeout:30000});
 const sus=panel.getByTestId('native-project-case-SUS'),hyd=panel.getByTestId('native-project-case-HYD');
 await expect(sus).toContainText('1563.910680');await expect(hyd).toContainText('1675.601152');await expect(sus.getByRole('row')).toHaveCount(36);
 await expect(sus.getByRole('table')).not.toContainText('UNKNOWN');await expect(hyd.getByRole('table')).not.toContainText('UNKNOWN');
 await expect(page.getByTestId('3d-calc-model-disposition')).toHaveAttribute('data-model-state','HOLD');expect(await page.evaluate(()=>window.useAppStore.getState().activeReportContext??null)).toBeNull();
});

test('retained source OPE2/SUS2 and HYD named case settings produce actual native signed range screens',async({page})=>{
 test.setTimeout(120000);await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await openApp(page);await openSketcher(page);
 const commands=page.getByRole('button',{name:'Commands',exact:true});if(await commands.getAttribute('aria-pressed')!=='true')await commands.click();
 await page.getByTestId('sketcher-source-import').setInputFiles('tests/fixtures/uxml/pts-sample-loop/named-case-mock.uxml');
 await expect(page.getByTestId('sketcher-view-hud')).toContainText('6 nodes / 5 segments',{timeout:60000});await page.getByTestId('sketcher-push-to-3d-simplified').click();
 await page.getByRole('button',{name:'Native project comparison',exact:true}).click();const panel=page.getByTestId('native-pts-project-cases');
 await panel.getByLabel('Use explicit complete mock project (not original inputs)').check();await panel.getByLabel('Use retained original source OPE2/SUS2/HYD and signed range profiles (reviewed flexible mock)').check();await panel.getByLabel('Confirm retained named source case frame comparison only').check();
 await panel.getByRole('button',{name:'Review original project cases'}).click();await expect(panel.getByTestId('native-project-preview')).toContainText('retained OPE2/SUS2/HYD');
 await panel.getByRole('button',{name:'Run native project comparison'}).click();await expect(panel.getByTestId('native-project-result')).toContainText('CALCULATED_NAMED_FRAMES_ONLY',{timeout:30000});
 await expect(panel.getByTestId('native-project-case-OPE2')).toContainText('508.751076');await expect(panel.getByTestId('native-project-case-SUS2')).toContainText('508.751076');await expect(panel.getByTestId('native-project-case-HYD')).toContainText('553.300498');
 await expect(panel.getByTestId('native-project-range-EXP2')).toContainText('SUS2 → OPE2');await expect(panel.getByTestId('native-project-range-EXP12')).toContainText('OPE1 → OPE2');
 await expect(page.getByTestId('3d-calc-model-disposition')).toHaveAttribute('data-model-state','HOLD');expect(await page.evaluate(()=>window.useAppStore.getState().activeReportContext??null)).toBeNull();
});

test('reviewed original source native flexible route compiler works beyond fixed Sample Loop geometry',async({page})=>{
 test.setTimeout(120000);await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await openApp(page);await openSketcher(page);
 const commands=page.getByRole('button',{name:'Commands',exact:true});if(await commands.getAttribute('aria-pressed')!=='true')await commands.click();
 await page.getByTestId('sketcher-source-import').setInputFiles('tests/fixtures/uxml/pts-reviewed-flexible-route/source-project.uxml');
 await expect(page.getByTestId('sketcher-view-hud')).toContainText('11 nodes / 10 segments',{timeout:60000});await page.getByTestId('sketcher-push-to-3d-simplified').click();
 await page.getByRole('button',{name:'Native project comparison',exact:true}).click();const panel=page.getByTestId('native-pts-project-cases');
 await panel.getByLabel('Review original explicitly specified flexible source route (not fixed Sample Loop)').check();await panel.getByLabel('Confirm reviewed original flexible source case comparison only').check();
 await panel.getByRole('button',{name:'Review original project cases'}).click();await expect(panel.getByTestId('native-project-preview')).toContainText('11 nodes · 10 members');
 await panel.getByRole('button',{name:'Run native project comparison'}).click();await expect(panel.getByTestId('native-project-result')).toContainText('CALCULATED_REVIEWED_ROUTE_FRAMES_ONLY',{timeout:30000});
 const sus=panel.getByTestId('native-project-case-SUS');await expect(sus).toContainText('401.823342');await expect(sus.getByRole('row')).toHaveCount(11);
 await expect(panel.getByTestId('native-project-case-OPE2')).toContainText('424.462166');await expect(panel.getByTestId('native-project-case-HYD')).toContainText('445.900979');
 await expect(panel.getByTestId('native-project-range-EXP2')).toContainText('SUS2 → OPE2');await expect(page.getByTestId('3d-calc-model-disposition')).toHaveAttribute('data-model-state','HOLD');expect(await page.evaluate(()=>window.useAppStore.getState().activeReportContext??null)).toBeNull();
});

test('reviewed source concentric reducer explicit taper pressure screen retains native outlet and separate pressure/mechanical envelope',async({page})=>{
 test.setTimeout(120000);await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await openApp(page);await openSketcher(page);
 const commands=page.getByRole('button',{name:'Commands',exact:true});if(await commands.getAttribute('aria-pressed')!=='true')await commands.click();
 await page.getByTestId('sketcher-source-import').setInputFiles('tests/fixtures/uxml/pts-reviewed-reducer-route/source-project.uxml');
 await expect(page.getByTestId('sketcher-view-hud')).toContainText('6 nodes / 5 segments',{timeout:60000});await page.getByTestId('sketcher-push-to-3d-simplified').click();
 await page.getByRole('button',{name:'Native project comparison',exact:true}).click();const panel=page.getByTestId('native-pts-project-cases');
 await panel.getByLabel('Review original explicitly specified flexible source route (not fixed Sample Loop)').check();await panel.getByLabel('Confirm reviewed original flexible source case comparison only').check();
 await panel.getByRole('button',{name:'Review original project cases'}).click();await expect(panel.getByTestId('native-project-preview')).toContainText('selected local cylinder taper screen');
 await panel.getByRole('button',{name:'Run native project comparison'}).click();await expect(panel.getByTestId('native-project-result')).toContainText('CALCULATED_REVIEWED_TAPER_FRAME_PARTIAL',{timeout:30000});
 await expect(panel.getByTestId('native-project-case-HYD')).toContainText('262.747435');const detail=panel.getByTestId('native-taper-screen-HYD');await detail.locator('summary').click();await expect(detail).toContainText('16.756336');await expect(detail).toContainText('conical shell stresses and junction loads not established');
 const range=panel.getByTestId('native-project-range-EXP2');await range.locator('summary').click();await expect(range).toContainText('mechanical range 13.836716 MPa');await expect(range).toContainText('ISO Draw-style pressure/mechanical envelope 29.214364 MPa');await expect(range).toContainText('not a pure displacement range or code ratio; PARTIAL');
 await expect(page.getByTestId('3d-calc-model-disposition')).toHaveAttribute('data-model-state','HOLD');expect(await page.evaluate(()=>window.useAppStore.getState().activeReportContext??null)).toBeNull();
});

test('reviewed general source spring and compound contact preserves actual named equilibrium without granting ordinary run',async({page})=>{
 test.setTimeout(120000);await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await openApp(page);await openSketcher(page);
 const commands=page.getByRole('button',{name:'Commands',exact:true});if(await commands.getAttribute('aria-pressed')!=='true')await commands.click();
 await page.getByTestId('sketcher-source-import').setInputFiles('tests/fixtures/uxml/pts-reviewed-contact-route/source-project.uxml');
 await expect(page.getByTestId('sketcher-view-hud')).toContainText('4 nodes / 3 segments',{timeout:60000});await page.getByTestId('sketcher-push-to-3d-simplified').click();
 await page.getByRole('button',{name:'Native project comparison',exact:true}).click();const panel=page.getByTestId('native-pts-project-cases');
 await panel.getByLabel('Review original explicitly specified flexible source route (not fixed Sample Loop)').check();await panel.getByLabel('Confirm reviewed original flexible source case comparison only').check();
 await panel.getByRole('button',{name:'Review original project cases'}).click();await expect(panel.getByTestId('native-project-preview')).toContainText('3 frictionless contact faces');
 await panel.getByRole('button',{name:'Run native project comparison'}).click();await expect(panel.getByTestId('native-project-result')).toContainText('CALCULATED_REVIEWED_ROUTE_FRAMES_ONLY',{timeout:30000});
 for(const [id,expected] of [['OPE1','N3:Y:1 · N3 · OPEN · 0.000000 N'],['OPE2','N3:Y:1 · N3 · NORMAL · 2496.875794 N']]){const c=panel.getByTestId('native-project-case-'+id);await c.getByText('Source contact faces',{exact:true}).click();await expect(c).toContainText(expected);}
 await expect(page.getByTestId('3d-calc-model-disposition')).toHaveAttribute('data-model-state','HOLD');expect(await page.evaluate(()=>window.useAppStore.getState().activeReportContext??null)).toBeNull();
});

test('original explicit standalone valve named case insulation weight changes in native snapshots, no ordinary qualification',async({page})=>{
 test.setTimeout(120000);await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await openApp(page);await openSketcher(page);
 const cmd=page.getByRole('button',{name:'Commands',exact:true});if(await cmd.getAttribute('aria-pressed')!=='true')await cmd.click();
 await page.getByTestId('sketcher-source-import').setInputFiles('tests/fixtures/uxml/pts-rigid-named-cases/source-project.uxml');
 await expect(page.getByTestId('sketcher-view-hud')).toContainText('4 nodes / 3 segments',{timeout:60000});await page.getByTestId('sketcher-push-to-3d-simplified').click();
 await page.getByRole('button',{name:'Native project comparison',exact:true}).click();const panel=page.getByTestId('native-pts-project-cases');
 await panel.getByLabel('Review original explicit rigid body named case snapshots (signed ranges only)').check();await panel.getByLabel('Confirm reviewed original rigid body case snapshots only').check();
 await panel.getByRole('button',{name:'Review original project cases'}).click();await expect(panel.getByTestId('native-project-preview')).toContainText('case-dependent rigid weight snapshots');
 await panel.getByRole('button',{name:'Run native project comparison'}).click();await expect(panel.getByTestId('native-project-result')).toContainText('CALCULATED_CASE_SNAPSHOTS_SIGNED_RANGES_ONLY',{timeout:30000});
 await expect(panel.getByTestId('native-rigid-route-case-OPE1')).toContainText('insulation 0.854513 kg');await expect(panel.getByTestId('native-rigid-route-case-OPE2')).toContainText('insulation 2.533380 kg');
 await expect(panel.getByTestId('native-rigid-route-range-EXP2')).toContainText('code ratio HOLD');await expect(page.getByTestId('3d-calc-model-disposition')).toHaveAttribute('data-model-state','HOLD');
 const review=JSON.parse(fs.readFileSync('tests/fixtures/uxml/pts-rigid-named-cases/root-oracle.json','utf8')).cases.OPE2.review;
 await panel.getByText('Optional annular root / supplied signed hotspot reference screen',{exact:true}).click();await panel.getByLabel('Reviewed rigid root JSON').fill(JSON.stringify(review));
 await panel.getByLabel('Confirm reviewed original rigid body case snapshots only').check();await panel.getByRole('button',{name:'Review original project cases'}).click();await expect(panel.getByTestId('native-project-preview')).toContainText('READY');
 await panel.getByRole('button',{name:'Run native project comparison'}).click();const rr=panel.getByTestId('native-rigid-root-OPE2');await expect(rr).toContainText('25.920340 MPa',{timeout:30000});await rr.locator('summary').click();await expect(rr).toContainText('186.010440 MPa');await expect(rr).toContainText('EXCEEDS_REFERENCE');await expect(page.getByTestId('3d-calc-model-disposition')).toHaveAttribute('data-model-state','HOLD');
 const local=JSON.parse(fs.readFileSync('tests/fixtures/uxml/pts-rigid-named-cases/local-solid-oracle.json','utf8')).reference.offset.review;
 await panel.getByLabel('Reviewed rigid root JSON').fill(JSON.stringify(local));await panel.getByLabel('Confirm reviewed original rigid body case snapshots only').check();await panel.getByRole('button',{name:'Review original project cases'}).click();await expect(panel.getByTestId('native-project-preview')).toContainText('READY');await panel.getByRole('button',{name:'Run native project comparison'}).click();
 const solid=panel.getByTestId('native-rigid-local-solid-OPE1');await expect(solid).toContainText('23.501238 MPa',{timeout:30000});await expect(solid).toContainText('HOLD: mesh change exceeds 5%');await solid.locator('summary').click();await expect(solid).toContainText('harmonic recovery HOLD');await expect(page.getByTestId('3d-calc-model-disposition')).toHaveAttribute('data-model-state','HOLD');


});

test('shared tee requires explicit baseline and achieved-case allocation review, exact native case mass owner once',async({page})=>{
 test.setTimeout(120000);await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await openApp(page);await openSketcher(page);
 const cmd=page.getByRole('button',{name:'Commands',exact:true});if(await cmd.getAttribute('aria-pressed')!=='true')await cmd.click();
 await page.getByTestId('sketcher-source-import').setInputFiles('tests/fixtures/uxml/pts-shared-tee-named-cases/source-project.uxml');
 await expect(page.getByTestId('sketcher-view-hud')).toContainText('4 nodes / 3 segments',{timeout:60000});await page.getByTestId('sketcher-push-to-3d-simplified').click();
 await page.getByRole('button',{name:'Native project comparison',exact:true}).click();const panel=page.getByTestId('native-pts-project-cases');
 await panel.getByLabel('Review original explicit rigid body named case snapshots (signed ranges only)').check();await panel.getByLabel('Confirm reviewed original rigid body case snapshots only').check();
 await panel.getByRole('button',{name:'Review original project cases'}).click();await expect(panel.getByTestId('native-project-preview')).toContainText('Shared tee requires separate explicit');
 await panel.getByLabel('Shared tee owner review JSON').setInputFiles('tests/fixtures/uxml/pts-shared-tee-named-cases/owner-review.json');await expect(panel).toContainText('Review loaded; exact source hash verified at Run.');
 await panel.getByLabel('Confirm reviewed original rigid body case snapshots only').check();await panel.getByRole('button',{name:'Review original project cases'}).click();await expect(panel.getByTestId('native-project-preview')).toContainText('READY');
 await panel.getByRole('button',{name:'Run native project comparison'}).click();await expect(panel.getByTestId('native-project-result')).toContainText('CALCULATED_CASE_SNAPSHOTS_SIGNED_RANGES_ONLY',{timeout:30000});
 const c=panel.getByTestId('native-rigid-route-case-OPE2');await expect(c).toContainText('dry 42.000000 kg · fluid 5.350000 kg · insulation 2.521128 kg · total 49.871128 kg');await expect(c.getByText(/^Physical owner/)).toHaveCount(1);await expect(panel).toContainText('Explicit shared-owner review SHA-256');await expect(page.getByTestId('3d-calc-model-disposition')).toHaveAttribute('data-model-state','HOLD');
});

test('native OPE2 group variant stages actual source blank fields and solves source-matching case without ordinary qualification',async({page})=>{
 test.setTimeout(120000);await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await openApp(page);await openSketcher(page);
 const commands=page.getByRole('button',{name:'Commands',exact:true});if(await commands.getAttribute('aria-pressed')!=='true')await commands.click();
 await page.getByTestId('sketcher-source-import').setInputFiles('tests/fixtures/uxml/pts-ope2-group/source-project.uxml');await expect(page.getByTestId('sketcher-view-hud')).toContainText('4 nodes / 3 segments',{timeout:60000});await page.getByTestId('sketcher-push-to-3d-simplified').click();
 await page.getByRole('button',{name:'Native project comparison',exact:true}).click();const p=page.getByTestId('native-pts-project-cases');
 await p.getByLabel('Review original explicitly specified flexible source route (not fixed Sample Loop)').check();const group=p.getByTestId('native-ope2-group-review');await group.locator('summary').click();await group.getByLabel('Native OPE2 group').selectOption(JSON.stringify(['line','GROUP-A']));
 await group.getByLabel('Native OPE2 Operating °C').fill('160');await group.getByLabel('Native OPE2 Pressure bar(g)').fill('22');await group.getByLabel('Native OPE2 Fluid density kg/m³').fill('900');
 await p.getByLabel('Confirm reviewed original flexible source case comparison only').check();await p.getByRole('button',{name:'Review original project cases'}).click();await expect(p.getByTestId('native-project-preview')).toContainText('READY');await expect(p.getByTestId('native-ope2-group-ledger')).toContainText('S2: {"tOperate":320,"internalMPa":2.2}');await expect(p.getByTestId('native-ope2-group-ledger')).toContainText('Existing OPE2 member/common value retained.');
 const drafts=p.getByTestId('native-ope2-draft-controls');const [draftDownload]=await Promise.all([page.waitForEvent('download'),drafts.getByRole('button',{name:'Save OPE2 review draft'}).click()]);const saved=await draftDownload.path();expect(saved).toBeTruthy();
 const [uxmlDownload]=await Promise.all([page.waitForEvent('download'),drafts.getByRole('button',{name:'Export separate OPE2 UXML variant'}).click()]);const exported=await uxmlDownload.path();expect(fs.readFileSync(exported,'utf8')).toBe(fs.readFileSync('tests/fixtures/uxml/pts-ope2-group/source-variant.uxml','utf8'));
 await group.getByLabel('Native OPE2 Operating °C').fill('161');await drafts.getByLabel('Restore OPE2 review draft JSON').setInputFiles(saved);await expect(drafts.getByTestId('native-ope2-draft-preview')).toContainText('S2');await drafts.getByRole('button',{name:'Apply restored OPE2 draft'}).click();await expect(group.getByLabel('Native OPE2 Operating °C')).toHaveValue('160');
 await drafts.getByRole('button',{name:'Undo restored OPE2 draft'}).click();await expect(group.getByLabel('Native OPE2 Operating °C')).toHaveValue('161');await group.getByLabel('Native OPE2 Operating °C').fill('160');
 await p.getByLabel('Confirm reviewed original flexible source case comparison only').check();await p.getByRole('button',{name:'Review original project cases'}).click();await expect(p.getByTestId('native-project-preview')).toContainText('READY');

 await p.getByRole('button',{name:'Run native project comparison'}).click();await expect(p.getByTestId('native-ope2-variant-receipt')).toContainText('GROUP-A');const c=p.getByTestId('native-project-case-OPE2');await c.getByText('Source contact faces',{exact:true}).click();await expect(c).toContainText('N3:Y:1 · N3 · NORMAL · 2497.687189 N');await expect(c).toContainText('285.397880 kg');await expect(page.getByTestId('3d-calc-model-disposition')).toHaveAttribute('data-model-state','HOLD');
});

test('native original taper true 1x clearance on actual source case incl changed insulation, curved members explicitly excluded',async({page})=>{
 test.setTimeout(120000);await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await openApp(page);await openSketcher(page);
 const cmd=page.getByRole('button',{name:'Commands',exact:true});if(await cmd.getAttribute('aria-pressed')!=='true')await cmd.click();
 await page.getByTestId('sketcher-source-import').setInputFiles('tests/fixtures/uxml/pts-taper-clearance/source-project.uxml');await expect(page.getByTestId('sketcher-view-hud')).toContainText('8 nodes / 7 segments',{timeout:60000});await page.getByTestId('sketcher-push-to-3d-simplified').click();
 await page.getByRole('button',{name:'Native project comparison',exact:true}).click();const p=page.getByTestId('native-pts-project-cases');
 await p.getByLabel('Review original explicitly specified flexible source route (not fixed Sample Loop)').check();await p.getByLabel('Review true 1× straight taper / pipe clearance (arcs, steel and hardware excluded)').check();await p.getByLabel('Native taper clearance mm').fill('75');await p.getByLabel('Confirm reviewed original flexible source case comparison only').check();
 await p.getByRole('button',{name:'Review original project cases'}).click();await expect(p.getByTestId('native-project-preview')).toContainText('READY');await p.getByRole('button',{name:'Run native project comparison'}).click();await expect(p.getByTestId('native-taper-clearance-receipt')).toContainText('SHA-256',{timeout:30000});
 for(const [id,moved] of [['OPE1','66.313238'],['OPE2','56.332164']]){const r=p.getByTestId('native-taper-clearance-'+id);await expect(r.locator('summary')).toContainText('5/7 pieces');await r.locator('summary').click();await expect(r.locator('[data-taper-clearance-pair="S2,S6"]')).toContainText('as drawn 66.300000 mm · deformed '+moved+' mm');await expect(r).toContainText('Curved or rigid member outside straight pipe/taper envelope scope.');}
 await expect(page.getByTestId('3d-calc-model-disposition')).toHaveAttribute('data-model-state','HOLD');
});

test('reviewed native achieved reducer forces drive source-pinned rotational local-solid screen, unresolved mesh HOLD retained',async({page})=>{
 test.setTimeout(120000);await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await openApp(page);await openSketcher(page);
 const cmd=page.getByRole('button',{name:'Commands',exact:true});if(await cmd.getAttribute('aria-pressed')!=='true')await cmd.click();
 await page.getByTestId('sketcher-source-import').setInputFiles('tests/fixtures/uxml/pts-taper-clearance/source-project.uxml');await expect(page.getByTestId('sketcher-view-hud')).toContainText('8 nodes / 7 segments',{timeout:60000});await page.getByTestId('sketcher-push-to-3d-simplified').click();
 await page.getByRole('button',{name:'Native project comparison',exact:true}).click();const p=page.getByTestId('native-pts-project-cases');await p.getByLabel('Review original explicitly specified flexible source route (not fixed Sample Loop)').check();await p.getByLabel('Review rotational local-solid screen on achieved native taper forces').check();
 const input=p.getByTestId('native-local-solid-input');await input.getByLabel('Local solid member').selectOption('S2');await input.getByLabel('Local solid case').selectOption('OPE1');await input.getByRole('button',{name:'Prepare explicitly labelled linear screening profile'}).click();await expect(input.getByLabel('Reviewed local solid profile JSON')).toHaveValue(/not measured vendor contour/);await p.getByLabel('Confirm reviewed original flexible source case comparison only').check();await p.getByRole('button',{name:'Review original project cases'}).click();await expect(p.getByTestId('native-local-solid-preview')).toContainText('S2 · OPE1');await p.getByRole('button',{name:'Run native project comparison'}).click();
 const out=p.getByTestId('native-local-solid-OPE1');await expect(out).toBeVisible({timeout:45000});await out.locator('summary').click();await expect(out).toContainText('Envelope peak 40.388019 MPa');await expect(out).toContainText('HOLD: mesh change exceeds 5%');await expect(out).toContainText('fine tangential shear peak 40.388019 MPa');await expect(page.getByTestId('3d-calc-model-disposition')).toHaveAttribute('data-model-state','HOLD');
});

test('current source exact synthetic Sc Sh reference registry and native signed range explicitly not code qualified',async({page})=>{
 test.setTimeout(120000);await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await openApp(page);await openSketcher(page);
 const commands=page.getByRole('button',{name:'Commands',exact:true});if(await commands.getAttribute('aria-pressed')!=='true')await commands.click();
 await page.getByTestId('sketcher-source-import').setInputFiles('tests/fixtures/uxml/pts-reviewed-allowable-reference/source-project.uxml');await expect(page.getByTestId('sketcher-view-hud')).toContainText('2 nodes / 1 segments',{timeout:60000});await page.getByTestId('sketcher-push-to-3d-simplified').click();
 await page.getByRole('button',{name:'Native project comparison',exact:true}).click();const p=page.getByTestId('native-pts-project-cases');await p.getByLabel('Review original explicitly specified flexible source route (not fixed Sample Loop)').check();
 await p.getByLabel('Review explicit original-source Sc / Sh case references (straight pipe; not qualified code)').check();await p.getByLabel('Confirm reviewed original flexible source case comparison only').check();await p.getByRole('button',{name:'Review original project cases'}).click();await expect(p.getByTestId('native-allowable-reference-preview')).toContainText('8 cases/ranges');await p.getByRole('button',{name:'Run native project comparison'}).click();
 const exp=p.getByTestId('native-project-range-EXP');await expect(exp).toBeVisible({timeout:60000});await exp.locator(':scope > summary').click();const ref=exp.getByTestId('native-source-allowables-EXP');await ref.locator('summary').click();await expect(ref).toContainText('225.000000');await expect(ref).toContainText('fixture points');await expect(ref).toContainText('REFERENCE_ONLY');await expect(ref).toContainText('no code qualification');
 const exp2=p.getByTestId('native-project-range-EXP2');await exp2.locator(':scope > summary').click();const ref2=exp2.getByTestId('native-source-allowables-EXP2');await ref2.locator('summary').click();await expect(ref2).toContainText('250.000000');await expect(ref2).toContainText('PROVISIONAL');await expect(ref2).toContainText('SC_FALLBACK');await expect(page.getByTestId('3d-calc-model-disposition')).toHaveAttribute('data-model-state','HOLD');
});

test('typed complete source OPE2/HYD case variant editor exports exact original bytes and restores staged draft',async({page})=>{
 test.setTimeout(120000);await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await openApp(page);await openSketcher(page);
 const commands=page.getByRole('button',{name:'Commands',exact:true});if(await commands.getAttribute('aria-pressed')!=='true')await commands.click();
 await page.getByTestId('sketcher-source-import').setInputFiles('tests/fixtures/uxml/pts-ope2-group/source-project.uxml');await expect(page.getByTestId('sketcher-view-hud')).toContainText('4 nodes / 3 segments',{timeout:60000});await page.getByTestId('sketcher-push-to-3d-simplified').click();
 await page.getByRole('button',{name:'Native project comparison',exact:true}).click();const p=page.getByTestId('native-pts-project-cases');await p.getByLabel('Review original explicitly specified flexible source route (not fixed Sample Loop)').check();
 const e=p.getByTestId('native-case-profile-editor');await e.locator(':scope > summary').click();await e.getByRole('button',{name:'Load original case profile'}).click();await e.getByLabel('Include EXP12 operating range').uncheck();await e.getByLabel('Case common Operating temperature (°F)').fill('300');
 await e.getByLabel('Case member ID').selectOption('S2');await e.getByLabel('Case member Operating temperature (°F)').fill('315');await e.getByLabel('Case member Internal pressure (MPa)').fill('2.05');await e.getByLabel('Case member ID').selectOption('S3');await e.getByLabel('Case member Operating temperature (°F)').fill('340');await e.getByLabel('Case member Fluid density (kg/m³)').fill('750');
 await e.getByLabel('Case node ID').selectOption('N4');await e.getByLabel('Case node loads y',{exact:true}).fill('-1200');await e.getByLabel('Case node loads z',{exact:true}).fill('0');await e.getByLabel('Case node loads mx',{exact:true}).fill('-3000');await e.getByLabel('Case node movement x',{exact:true}).fill('0');
 await e.getByLabel('Hydro Fluid density (kg/m³)').fill('995');await e.getByLabel('Hydro Internal pressure (MPa)').fill('2.7');await e.getByLabel('Hydro member ID').selectOption('S1');await e.getByLabel('Hydro member pressure MPa').fill('');await e.getByLabel('Hydro member ID').selectOption('S2');await e.getByLabel('Hydro member pressure MPa').fill('2.9');
 await e.getByRole('button',{name:'Preview separate case variant'}).click();await expect(e.getByTestId('native-case-profile-ledger')).toContainText('OPE2.nodeOverrides.N4.loads.y: 1500 → -1200');await expect(e.getByTestId('native-case-profile-ledger')).toContainText('operatingRange: true → false');
 const [download]=await Promise.all([page.waitForEvent('download'),e.getByRole('button',{name:'Export separate case profile UXML'}).click()]);expect(fs.readFileSync(await download.path(),'utf8')).toBe(fs.readFileSync('tests/fixtures/uxml/pts-case-profile-variant/variant.uxml','utf8'));
 const [draft]=await Promise.all([page.waitForEvent('download'),e.getByRole('button',{name:'Save exact case profile draft'}).click()]);await e.getByLabel('Case common Operating temperature (°F)').fill('301');await e.getByLabel('Restore case profile draft JSON').setInputFiles(await draft.path());await e.getByRole('button',{name:'Apply restored case profile'}).click();await expect(e.getByLabel('Case common Operating temperature (°F)')).toHaveValue('300');await e.getByRole('button',{name:'Undo restored case profile'}).click();await expect(e.getByLabel('Case common Operating temperature (°F)')).toHaveValue('301');await expect(page.getByTestId('3d-calc-model-disposition')).toHaveAttribute('data-model-state','HOLD');
});

test('modern original finite normal REST source shows compression, energy and lift-off only in reviewed native comparison',async({page})=>{
 test.setTimeout(120000);await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await openApp(page);await openSketcher(page);
 const commands=page.getByRole('button',{name:'Commands',exact:true});if(await commands.getAttribute('aria-pressed')!=='true')await commands.click();
 await page.getByTestId('sketcher-source-import').setInputFiles('tests/fixtures/uxml/pts-reviewed-finite-rest/source-project.uxml');
 await expect(page.getByTestId('sketcher-view-hud')).toContainText('4 nodes / 3 segments',{timeout:60000});await page.getByTestId('sketcher-push-to-3d-simplified').click();
 await page.getByRole('button',{name:'Native project comparison',exact:true}).click();const panel=page.getByTestId('native-pts-project-cases');
 await panel.getByLabel('Review original explicitly specified flexible source route (not fixed Sample Loop)').check();await panel.getByLabel('Confirm reviewed original flexible source case comparison only').check();
 await panel.getByRole('button',{name:'Review original project cases'}).click();await expect(panel.getByTestId('native-project-preview')).toContainText('2 frictionless contact faces');
 await panel.getByRole('button',{name:'Run native project comparison'}).click();await expect(panel.getByTestId('native-project-result')).toContainText('CALCULATED_REVIEWED_ROUTE_FRAMES_ONLY',{timeout:30000});
 for(const [id,expected] of [['OPE1','N2:rest · N2 · NORMAL · 241.090142 N · signed clearance -0.482180 mm · finite bearing 500.000000 N/mm · compression 0.482180 mm · stored energy 58.124457 Nmm'],['OPE2','N2:rest · N2 · OPEN · 0.000000 N · signed clearance 0.019353 mm · finite bearing 500.000000 N/mm · compression 0.000000 mm · stored energy 0.000000 Nmm']]){const c=panel.getByTestId('native-project-case-'+id);await c.getByText('Source contact faces',{exact:true}).click();await expect(c).toContainText(expected);}
 await expect(page.getByTestId('3d-calc-model-disposition')).toHaveAttribute('data-model-state','HOLD');expect(await page.evaluate(()=>window.useAppStore.getState().activeReportContext??null)).toBeNull();
});

test('modern opposed finite hold-down shows signed uplift and bearing without flattening support restraint',async({page})=>{
 test.setTimeout(120000);await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await openApp(page);await openSketcher(page);
 const commands=page.getByRole('button',{name:'Commands',exact:true});if(await commands.getAttribute('aria-pressed')!=='true')await commands.click();
 await page.getByTestId('sketcher-source-import').setInputFiles('tests/fixtures/uxml/pts-reviewed-finite-holddown/source-project.uxml');
 await expect(page.getByTestId('sketcher-view-hud')).toContainText('4 nodes / 3 segments',{timeout:60000});await page.getByTestId('sketcher-push-to-3d-simplified').click();
 await page.getByRole('button',{name:'Native project comparison',exact:true}).click();const panel=page.getByTestId('native-pts-project-cases');
 await panel.getByLabel('Review original explicitly specified flexible source route (not fixed Sample Loop)').check();await panel.getByLabel('Confirm reviewed original flexible source case comparison only').check();
 await panel.getByRole('button',{name:'Review original project cases'}).click();await expect(panel.getByTestId('native-project-preview')).toContainText('4 frictionless contact faces');
 await panel.getByRole('button',{name:'Run native project comparison'}).click();await expect(panel.getByTestId('native-project-result')).toContainText('CALCULATED_REVIEWED_ROUTE_FRAMES_ONLY',{timeout:30000});
 for(const [id,face] of [['OPE1','N3:Z:-1'],['OPE2','N3:Z:1']]){const c=panel.getByTestId('native-project-case-'+id);await c.getByText('Source contact faces',{exact:true}).click();const row=c.getByText(face+' · N3 · NORMAL',{exact:false});await expect(row).toContainText('finite bearing 1100.000000 N/mm');await expect(row).toContainText(id==='OPE2'?'signed XYZ 0.000000 / 0.000000 / -110.257502 N':'signed XYZ 0.000000 / 0.000000 / 1510.624823 N');}
 await expect(page.getByTestId('3d-calc-model-disposition')).toHaveAttribute('data-model-state','HOLD');
});

test('original compound rest guide and stop preview retains exact signed gaps and all eight source faces',async({page})=>{
 test.setTimeout(120000);await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await openApp(page);await openSketcher(page);
 const edit=page.getByTestId('sketcher-mode-edit');if(await edit.getAttribute('aria-pressed')!=='true')await edit.click();
 const commands=page.getByRole('button',{name:'Commands',exact:true});if(await commands.getAttribute('aria-pressed')!=='true')await commands.click();
 await page.getByTestId('sketcher-source-import').setInputFiles('tests/fixtures/uxml/pts-reviewed-compound-stop/source-project.uxml');
 await expect(page.getByTestId('sketcher-view-hud')).toContainText('4 nodes / 3 segments',{timeout:60000});await page.getByTestId('sketcher-push-to-3d-simplified').click();
 await page.getByRole('button',{name:'Native project comparison',exact:true}).click();const panel=page.getByTestId('native-pts-project-cases');
 await panel.getByLabel('Review original explicitly specified flexible source route (not fixed Sample Loop)').check();await panel.getByLabel('Confirm reviewed original flexible source case comparison only').check();
 await panel.getByRole('button',{name:'Review original project cases'}).click();await expect(panel.getByTestId('native-project-preview')).toContainText('8 frictionless contact faces');await expect(panel.getByTestId('native-compound-support-preview')).toContainText('N3 · REST_GUIDE_STOP · tangent X · rest Z −1 / +free mm · guide Y −0.6 / +0.8 mm · stop X −2 / +4.5 mm');
 await panel.getByRole('button',{name:'Run native project comparison'}).click();await expect(panel.getByTestId('native-project-result')).toContainText('CALCULATED_REVIEWED_ROUTE_FRAMES_ONLY',{timeout:30000});
 for(const [id,expected] of [['SUS','N2:X:1 · N2 · OPEN · 0.000000 N'],['OPE1','N2:X:1 · N2 · NORMAL · 6209.669236 N'],['OPE2','N2:X:1 · N2 · NORMAL · 319338.385522 N']]){const c=panel.getByTestId('native-project-case-'+id);await c.getByText('Source contact faces',{exact:true}).click();await expect(c).toContainText(expected);if(id==='OPE1')await expect(c.getByText('N2:X:1 · N2 · NORMAL',{exact:false})).toContainText('signed XYZ -6209.669236 / 0.000000 / 0.000000 N');}
 await expect(page.getByTestId('3d-calc-model-disposition')).toHaveAttribute('data-model-state','HOLD');
});

test('actual original 45 degree source welding bend displays per-case applied factor trace without changing ordinary Calc',async({page})=>{
 test.setTimeout(120000);await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await openApp(page);await openSketcher(page);
 const edit=page.getByTestId('sketcher-mode-edit');if(await edit.getAttribute('aria-pressed')!=='true')await edit.click();
 const commands=page.getByRole('button',{name:'Commands',exact:true});if(await commands.getAttribute('aria-pressed')!=='true')await commands.click();
 await page.getByTestId('sketcher-source-import').setInputFiles('tests/fixtures/uxml/pts-reviewed-source-45-bend/source-project.uxml');
 await expect(page.getByTestId('sketcher-view-hud')).toContainText('4 nodes / 3 segments',{timeout:60000});await page.getByTestId('sketcher-push-to-3d-simplified').click();
 await page.getByRole('button',{name:'Native project comparison',exact:true}).click();const panel=page.getByTestId('native-pts-project-cases');
 await panel.getByLabel('Review original explicitly specified flexible source route (not fixed Sample Loop)').check();
 await panel.getByLabel('Review original 45–90 degree welding bend factor trace (separate pinned PTS solver, no rigid ends)').check();
 await panel.getByLabel('Confirm reviewed original flexible source case comparison only').check();
 await panel.getByRole('button',{name:'Review original project cases'}).click();await expect(panel.getByTestId('native-source-bend-preview')).toContainText('Separate pinned source PTS solver');
 await panel.getByRole('button',{name:'Run native project comparison'}).click();await expect(panel.getByTestId('native-project-result')).toContainText('CALCULATED_REVIEWED_SOURCE_BEND_FRAMES_ONLY',{timeout:30000});
 const f=panel.getByTestId('native-source-bend-factors-OPE1');await f.locator('summary').click();await expect(f).toContainText('S3 · B31J2017_WELDING_BEND · 45.000000° · R 300.000000 mm · 10 solved arc children · rigid ends 0');await expect(f).toContainText('k in/out 7.336761 / 7.336761 · SIF in/out 2.410243 / 2.008536');
 const hot=panel.getByTestId('native-source-bend-factors-OPE2');await hot.locator('summary').click();await expect(hot).toContainText('k in/out 7.244658 / 7.244658');
 await expect(page.getByTestId('3d-calc-model-disposition')).toHaveAttribute('data-model-state','HOLD');
});

test('explicit ISO Draw GUI exact material basis preview and native comparison match live original grade result',async({page})=>{
 test.setTimeout(120000);await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await openApp(page);await openSketcher(page);
 const cmd=page.getByRole('button',{name:'Commands',exact:true});if(await cmd.getAttribute('aria-pressed')!=='true')await cmd.click();await page.getByTestId('sketcher-source-import').setInputFiles('tests/fixtures/uxml/pts-reviewed-contact-route/source-project.uxml');await expect(page.getByTestId('sketcher-view-hud')).toContainText('4 nodes / 3 segments',{timeout:60000});await page.getByTestId('sketcher-push-to-3d-simplified').click();
 await page.getByRole('button',{name:'Native project comparison',exact:true}).click();const panel=page.getByTestId('native-pts-project-cases');await panel.getByLabel('Review original explicitly specified flexible source route (not fixed Sample Loop)').check();const exact=panel.getByLabel('Match ISO Draw GUI exact code-3 material library (straight flexible frame only)');await expect(exact).not.toBeChecked();await exact.check();await expect(panel.getByText('Verified material pack loaded; review exact source grade mapping before Run. No code authority.')).toBeVisible();await panel.getByLabel('Confirm reviewed original flexible source case comparison only').check();await panel.getByRole('button',{name:'Review original project cases'}).click();await expect(panel.getByTestId('native-gui-material-preview')).toContainText('S2 · ISO-MAT:3:106:623');await panel.getByRole('button',{name:'Run native project comparison'}).click();await expect(panel.getByTestId('native-gui-material-receipt')).toContainText('S2 → ISO-MAT:3:106:623',{timeout:30000});const c=panel.getByTestId('native-project-case-OPE2');await expect(c).toContainText('N4 movement [mm, rad]: 9.913222');await c.getByText('Source contact faces',{exact:true}).click();await expect(c).toContainText('2496.873909 N');await expect(page.getByTestId('3d-calc-model-disposition')).toHaveAttribute('data-model-state','HOLD');
});

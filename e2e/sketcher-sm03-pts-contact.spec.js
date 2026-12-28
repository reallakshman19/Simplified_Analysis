import fs from 'node:fs';import {gunzipSync} from 'node:zlib';
import {test,expect} from '@playwright/test';
import {openApp,openSketcher} from './helpers/appNavigation.js';
import {enableE2EMode} from './helpers/sketcherActions.js';
import {previewAuthoredSupport,commitAuthoredSupport} from '../src/sketcher/commands/authoredSupport.js';

function fixture(){
 const f={version:1,projectFrame:{upAxis:'Z',lengthUnit:'mm'},nodes:{A:{pos:[0,0,0],type:'anchor',supportType:'anchor'},B:{pos:[2000,0,0],type:'free'}},segments:[{id:'P',startNode:'A',endNode:'B',properties:{type:'PIPE',pipe:{od_mm:114.3,wall_mm:6.02,material:'Carbon Steel',materialDensity_kg_m3:7850},contents:{fluidDensity_kg_m3:0},insulation:{thickness_mm:0}}}],sourceModel:null,history:{past:[],future:[]},interactionMode:'edit',modelRevision:1,interactionEpoch:1,selectedNodeId:'B'};
 const input={tag:'SM03',rows:[{id:'R1',kind:'REST',axis:'Z',negativeGap:.5,friction:0},{id:'R2',kind:'GUIDE',axis:'Y',negativeGap:1,positiveGap:2,friction:0}]};
 const p=previewAuthoredSupport(f,{nodeId:'B'},input,'Z'),t=commitAuthoredSupport(f,p);
 return {...f,nodes:t.nodes,segments:t.segments};
}
test.beforeEach(async({page})=>{page.on('dialog',d=>/^Replace (current Sketcher model|without browser backup)\?/.test(d.message())?d.accept():d.dismiss());});
test('SM03 actual separate contact diagnostic, reviewed face signs and native HOLD retained',async({page},info)=>{
 test.setTimeout(120000);await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await openApp(page);await openSketcher(page);
 await page.getByTestId('sketcher-native-file-input').setInputFiles({name:'SM03-authored.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(fixture()))});
 await expect(page.getByText('Model loaded.',{exact:true})).toBeVisible({timeout:20000});await expect(page.getByTestId('sketcher-view-hud')).toContainText('2 nodes / 1 segments',{timeout:20000});
 await expect(page.getByTestId('sketcher-model-disposition')).toHaveAttribute('data-model-state','HOLD');
 await page.getByTestId('sketcher-push-to-3d-simplified').click();
 await expect(page.getByTestId('3d-calc-model-disposition')).toHaveAttribute('data-model-state','HOLD');
 await page.getByRole('button',{name:'Contact diagnostic',exact:true}).click();const d=page.getByTestId('pts-contact-diagnostic');await expect(d).toBeVisible();
 for(const [k,v] of Object.entries({path:'HISTORY',gravity:'ZERO',axialBasis:'UNSPECIFIED'}))await d.getByTestId('pts-contact-'+k).selectOption(v);
 for(const [k,v] of Object.entries({modulusMPa:'200000',poisson:'.3',internalMPa:'0',externalMPa:'0'}))await d.getByTestId('pts-contact-'+k).fill(v);
 for(const [id,y,z] of [['DOWN',1000,-500],['UP',-1000,500]]){
  await d.getByTestId('pts-stage-add').click();const row=d.getByTestId('pts-stage-row').last();
  await row.getByTestId('pts-stage-id').fill(id);await row.getByTestId('pts-stage-thermal-mode').selectOption('OFF');await row.getByTestId('pts-stage-strain').fill('0');
  await row.getByTestId('pts-stage-add-load').click();await row.getByTestId('pts-stage-load-node').selectOption('B');
  for(const [k,v] of Object.entries({x:0,y,z,rx:0,ry:0,rz:0}))await row.getByTestId('pts-stage-load-'+k).fill(String(v));
 }
 await d.getByRole('button',{name:'Move stage 2 up'}).click();
 await expect(d.getByTestId('pts-stage-id').first()).toHaveValue('UP');
 await d.getByRole('button',{name:'Move stage 1 down'}).click();

 await d.getByTestId('pts-contact-preview').click();await expect(d).toContainText('NOT_QUALIFIED');
 await d.getByTestId('pts-contact-positive-free').check();await d.getByTestId('pts-contact-preview').click();await expect(d).toContainText('Input: READY');
 await expect(d).toContainText('inward normal +Z');await expect(d).toContainText('inward normal −Y');await d.getByTestId('pts-contact-run').click();
 await expect(d.getByTestId('pts-contact-result')).toContainText('CALCULATED',{timeout:30000});await expect(d.getByTestId('pts-contact-result')).toContainText('Last accepted stage: UP');
 const fixedInventory=d.getByTestId('pts-contact-inventory');await expect(fixedInventory).toContainText('Typed contact evidence · CALCULATED');
 await expect(fixedInventory.getByTestId('pts-inventory-accepted')).toHaveCount(2);
 await fixedInventory.getByTestId('pts-inventory-accepted').first().locator('summary').click();
 await expect(fixedInventory.getByTestId('pts-inventory-face').first()).toContainText('Coulomb bound');
 await fixedInventory.getByTestId('pts-inventory-link').first().click();
 await expect(d.getByTestId('pts-contact-row').first()).toHaveAttribute('data-contact-located','true');
 await expect(d.getByTestId('pts-contact-row').first()).toBeFocused();
 await d.getByTestId('pts-contact-poisson').fill('.31');
 await expect(fixedInventory).toHaveCount(0);
 await expect(d.getByTestId('pts-contact-run')).toBeDisabled();
 await expect(page.getByTestId('3d-calc-model-disposition')).toHaveAttribute('data-model-state','HOLD');
 expect(await page.evaluate(()=>window.useAppStore.getState().activeReportContext??null)).toBeNull();
 await info.attach('sm03-contact-diagnostic',{body:await page.screenshot(),contentType:'image/png'});
 const rack=d.getByTestId('pts-industrial-rack-reference');await rack.locator('summary').click();await rack.getByRole('button',{name:'Run fixed rack comparison'}).click();
 const rackResult=rack.getByTestId('pts-industrial-rack-result');await expect(rackResult).toContainText('MIGRATED_SOURCE_REFERENCE_VERIFIED',{timeout:60000});await expect(rackResult).toContainText('237 source comparisons');await expect(rackResult).toContainText('Native direct: PARTIAL · last SUS · HOLD_INCOMPLETE_NATIVE_HISTORY');await expect(rackResult).toContainText('Native explicit accepted-stage replay: PARTIAL · last SUS · HOLD_INCOMPLETE_NATIVE_HISTORY');await expect(page.getByTestId('3d-calc-model-disposition')).toHaveAttribute('data-model-state','HOLD');

 await page.getByRole('button',{name:'Close contact diagnostic'}).click();
 await page.getByTestId('3d-simplified-run').click();await expect(page.getByTestId('3d-calc-model-disposition')).toHaveAttribute('data-model-state','HOLD');
});
test('SM04 typed adaptive stages, explicit controls, source HOLD and exact checkpoints',async({page},info)=>{
 test.setTimeout(120000);await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await openApp(page);await openSketcher(page);
 await page.getByTestId('sketcher-native-file-input').setInputFiles({name:'SM04-authored.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(fixture()))});
 await expect(page.getByText('Model loaded.',{exact:true})).toBeVisible({timeout:20000});await expect(page.getByTestId('sketcher-view-hud')).toContainText('2 nodes / 1 segments',{timeout:20000});
 await page.getByTestId('sketcher-push-to-3d-simplified').click();
 await expect(page.getByTestId('3d-calc-model-disposition')).toHaveAttribute('data-model-state','HOLD');
 await page.getByRole('button',{name:'Contact diagnostic',exact:true}).click();const d=page.getByTestId('pts-contact-diagnostic');
 for(const [k,v] of Object.entries({path:'ADAPTIVE_HISTORY',gravity:'ZERO',axialBasis:'UNSPECIFIED'}))await d.getByTestId('pts-contact-'+k).selectOption(v);
 for(const [k,v] of Object.entries({modulusMPa:'200000',poisson:'.3',internalMPa:'0',externalMPa:'0'}))await d.getByTestId('pts-contact-'+k).fill(v);
 await d.getByTestId('pts-contact-positive-free').check();
 for(const [id,mode,strain] of [['SUS','OFF','0'],['OPE','UNIFORM_STRAIN','.0003']]){
  await d.getByTestId('pts-stage-add').click();const row=d.getByTestId('pts-stage-row').last();
  await row.getByTestId('pts-stage-id').fill(id);await row.getByTestId('pts-stage-thermal-mode').selectOption(mode);await row.getByTestId('pts-stage-strain').fill(strain);
  await row.getByTestId('pts-stage-add-load').click();await row.getByTestId('pts-stage-load-node').selectOption('B');
  for(const [k,v] of Object.entries({x:0,y:1000,z:-500,rx:0,ry:0,rz:0}))await row.getByTestId('pts-stage-load-'+k).fill(String(v));
 }
 await d.getByTestId('pts-contact-preview').click();await expect(d).toContainText('Choose explicitly');
 await expect(d.getByTestId('pts-contact-run')).toBeDisabled();
 for(const [k,v] of Object.entries({incrementsMode:'AUTO',rampSustained:'YES',warmStart:'YES',refine:'YES',sustainedFriction:'YES',cycleMode:'REVERSE'}))await d.getByTestId('pts-history-'+k).selectOption(v);
 for(const [k,v] of Object.entries({maxIterations:'100',forceToleranceN:'0.000001',gapToleranceMm:'0.0000001',thermalSubsteps:'1',reverseThermalFactor:'-.5'}))await d.getByTestId('pts-history-'+k).fill(v);
 await d.getByTestId('pts-contact-preview').click();await expect(d).toContainText('Input: READY');await d.getByTestId('pts-contact-run').click();
 const receipt=d.getByTestId('pts-history-receipt');await expect(receipt).toContainText('COMPLETE_DIAGNOSTIC',{timeout:30000});await expect(receipt.getByTestId('pts-history-checkpoint')).toHaveCount(5);await expect(receipt).toContainText('REHEAT');
 await expect(receipt.getByTestId('pts-history-accepted').first()).toBeVisible();
 const inventory=d.getByTestId('pts-contact-inventory');await expect(inventory).toContainText('Typed contact evidence · CALCULATED');
 await inventory.getByTestId('pts-inventory-accepted').first().locator('summary').click();
 await expect(inventory.getByTestId('pts-inventory-face').first()).toContainText('Force residual:');
 await inventory.getByTestId('pts-inventory-link').first().click();
 await expect(d.getByTestId('pts-contact-row').first()).toHaveAttribute('data-contact-located','true');

 await d.getByTestId('pts-history-incrementsMode').selectOption('MANUAL');await expect(d.getByTestId('pts-contact-run')).toBeDisabled();await expect(receipt).toHaveCount(0);await expect(inventory).toHaveCount(0);
 await d.getByTestId('pts-history-operatingIncrements').fill('3');await d.getByTestId('pts-history-warmStart').selectOption('NO');await d.getByTestId('pts-contact-preview').click();await expect(d).toContainText('Input: READY');await d.getByTestId('pts-contact-run').click();
 await expect(receipt).toContainText('COMPLETE_DIAGNOSTIC',{timeout:30000});await expect(receipt).toContainText('OPE@1/3');
 await expect(page.getByTestId('3d-calc-model-disposition')).toHaveAttribute('data-model-state','HOLD');
 expect(await page.evaluate(()=>window.useAppStore.getState().activeReportContext??null)).toBeNull();
 await info.attach('sm04-typed-history',{body:await page.screenshot(),contentType:'image/png'});
 await d.getByTestId('pts-history-maxIterations').fill('1');
 await d.getByTestId('pts-history-operatingIncrements').fill('1');
 await d.getByTestId('pts-history-rampSustained').selectOption('NO');await d.getByTestId('pts-history-refine').selectOption('NO');
 await d.getByTestId('pts-contact-preview').click();await expect(d).toContainText('Input: READY');await d.getByTestId('pts-contact-run').click();
 await expect(inventory).toContainText('Typed contact evidence · PARTIAL',{timeout:30000});
 const rejected=inventory.getByTestId('pts-inventory-rejected').first();await rejected.locator('summary').click();
 await expect(rejected.getByTestId('pts-inventory-physical').first()).toHaveText('Physical values withheld');
 await expect(rejected.getByTestId('pts-inventory-face').first()).toContainText('Force residual:');
 await d.getByTestId('pts-history-maxIterations').fill('100');
 await d.getByTestId('pts-history-operatingIncrements').fill('32');
 await d.getByTestId('pts-contact-preview').click();await expect(d).toContainText('Input: READY');
 // Cancel after the actual run begins; no previous result can be reused.
 await d.getByTestId('pts-contact-run').click();
 await d.getByTestId('pts-contact-cancel').click();
 await expect(inventory).toHaveCount(0);await expect(d.getByTestId('pts-contact-run')).toBeDisabled();
 await expect(page.getByTestId('3d-calc-model-disposition')).toHaveAttribute('data-model-state','HOLD');
});

test('actual original N48 UXML finite tangential friction restraints through source-bound rack comparison',async({page})=>{
 test.setTimeout(120000);await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await openApp(page);await openSketcher(page);
 const cmd=page.getByRole('button',{name:'Commands',exact:true});if(await cmd.getAttribute('aria-pressed')!=='true')await cmd.click();
 const f=JSON.parse(fs.readFileSync('tests/fixtures/pts-iso3d/rack/source-uxml-gzip-base64.json','utf8'));
 await page.getByTestId('sketcher-source-import').setInputFiles({name:'N48-original.uxml',mimeType:'application/xml',buffer:gunzipSync(Buffer.from(f[48],'base64'))});
 await expect(page.getByTestId('sketcher-view-hud')).toContainText('49 nodes / 48 segments',{timeout:60000});await page.getByTestId('sketcher-push-to-3d-simplified').click();
 await expect(page.getByTestId('3d-calc-model-disposition')).toHaveAttribute('data-model-state','HOLD');
 await page.getByRole('button',{name:'Contact diagnostic',exact:true}).click();const rack=page.getByTestId('pts-industrial-rack-reference');await rack.locator('summary').click();
 await rack.getByLabel('Verify and run current exact original rack UXML instead of standalone reference').check();await rack.getByRole('button',{name:'Run current original rack comparison'}).click();
 const result=rack.getByTestId('pts-industrial-rack-result');await expect(result).toContainText('MIGRATED_SOURCE_REFERENCE_VERIFIED',{timeout:60000});await expect(result).toContainText('8 exact retained finite-stiffness friction rests');await expect(result).toContainText('61d1b5fd233f1c92492ad00c1ae487a1303f3cca18001bebd83128028fcab801');await expect(page.getByTestId('3d-calc-model-disposition')).toHaveAttribute('data-model-state','HOLD');
});

test('actual custom original UXML explicit reviewed source friction history, accepted stages and ordinary HOLD',async({page})=>{
 test.setTimeout(120000);await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await openApp(page);await openSketcher(page);
 const cmd=page.getByRole('button',{name:'Commands',exact:true});if(await cmd.getAttribute('aria-pressed')!=='true')await cmd.click();
 await page.getByTestId('sketcher-source-import').setInputFiles('tests/fixtures/uxml/pts-reviewed-source-friction/source-project.uxml');
 await expect(page.getByTestId('sketcher-view-hud')).toContainText('7 nodes / 6 segments',{timeout:60000});await page.getByTestId('sketcher-push-to-3d-simplified').click();
 await expect(page.getByTestId('3d-calc-model-disposition')).toHaveAttribute('data-model-state','HOLD');
 await page.getByRole('button',{name:'Contact diagnostic',exact:true}).click();const p=page.getByTestId('pts-reviewed-source-friction');await p.locator('summary').click();
 await p.getByLabel('Confirm exact original source history and screening basis').check();await p.getByRole('button',{name:'Review source friction inputs'}).click();await expect(p.getByTestId('pts-reviewed-friction-preview')).toContainText('7 nodes · 6 pipes · 3 exact contacts');
 await p.getByRole('button',{name:'Run reviewed source friction history'}).click();const result=p.getByTestId('pts-reviewed-friction-result');await expect(result).toContainText('CALCULATED_REVIEWED_SOURCE_HISTORY',{timeout:60000});await expect(result).toContainText('Last accepted OPE · 7 accepted');await expect(result).toContainText('10990.14 Nmm');await result.getByTestId('pts-reviewed-friction-stage-OPE').locator('summary').click();await expect(result.getByTestId('pts-reviewed-friction-stage-OPE')).toContainText('N2:rest · SLIP');await expect(page.getByTestId('3d-calc-model-disposition')).toHaveAttribute('data-model-state','HOLD');
});

test('actual modern upper finite friction shoe source history presents signed force and spring energy',async({page})=>{
 test.setTimeout(120000);await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await openApp(page);await openSketcher(page);
 const edit=page.getByTestId('sketcher-mode-edit');if(await edit.getAttribute('aria-pressed')!=='true')await edit.click();
 const cmd=page.getByRole('button',{name:'Commands',exact:true});if(await cmd.getAttribute('aria-pressed')!=='true')await cmd.click();
 await page.getByTestId('sketcher-source-import').setInputFiles('tests/fixtures/uxml/pts-reviewed-source-shoe/source-project.uxml');
 await expect(page.getByTestId('sketcher-view-hud')).toContainText('4 nodes / 3 segments',{timeout:60000});await page.getByTestId('sketcher-push-to-3d-simplified').click();
 await expect(page.getByTestId('3d-calc-model-disposition')).toHaveAttribute('data-model-state','HOLD');
 await page.getByRole('button',{name:'Contact diagnostic',exact:true}).click();const p=page.getByTestId('pts-reviewed-source-friction');await p.locator('summary').click();
 await p.getByLabel('Confirm exact original source history and screening basis').check();await p.getByRole('button',{name:'Review source friction inputs'}).click();await expect(p.getByTestId('pts-reviewed-friction-preview')).toContainText('4 nodes · 3 pipes · 2 exact contacts');await expect(p.getByTestId('pts-reviewed-friction-law-preview')).toContainText('N3 · upper (-Z) finite shoe');await expect(p.getByTestId('pts-reviewed-friction-law-preview')).toContainText('z=3000.000 N / x=200.0000 N');
 await p.getByRole('button',{name:'Run reviewed source friction history'}).click();const result=p.getByTestId('pts-reviewed-friction-result');await expect(result).toContainText('CALCULATED_REVIEWED_SOURCE_HISTORY',{timeout:60000});await expect(result).toContainText('Last accepted OPE · 7 accepted');await expect(result).toContainText('4240.233 Nmm');
 const sus=result.getByTestId('pts-reviewed-friction-stage-SUS');await sus.locator('summary').click();await expect(sus).toContainText('N3:shoe · STICK');
 const ope=result.getByTestId('pts-reviewed-friction-stage-OPE');await ope.locator('summary').click();const f=ope.getByText('N3:shoe · SLIP',{exact:false});await expect(f).toContainText('signed XYZ -603.6574 / 0.000000 / -2012.191 N');await expect(f).toContainText('kn 1800.000 N/mm · kt 1100.000 N/mm');await expect(f).toContainText('normal energy 1124.698 Nmm · friction spring energy 165.6374 Nmm');
 await expect(page.getByTestId('3d-calc-model-disposition')).toHaveAttribute('data-model-state','HOLD');
});

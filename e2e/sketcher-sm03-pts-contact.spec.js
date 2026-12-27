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
 await expect(page.getByTestId('3d-calc-model-disposition')).toHaveAttribute('data-model-state','HOLD');
 expect(await page.evaluate(()=>window.useAppStore.getState().activeReportContext??null)).toBeNull();
 await info.attach('sm03-contact-diagnostic',{body:await page.screenshot(),contentType:'image/png'});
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
 await d.getByTestId('pts-history-incrementsMode').selectOption('MANUAL');await expect(d.getByTestId('pts-contact-run')).toBeDisabled();await expect(receipt).toHaveCount(0);
 await d.getByTestId('pts-history-operatingIncrements').fill('3');await d.getByTestId('pts-history-warmStart').selectOption('NO');await d.getByTestId('pts-contact-preview').click();await expect(d).toContainText('Input: READY');await d.getByTestId('pts-contact-run').click();
 await expect(receipt).toContainText('COMPLETE_DIAGNOSTIC',{timeout:30000});await expect(receipt).toContainText('OPE@1/3');
 await expect(page.getByTestId('3d-calc-model-disposition')).toHaveAttribute('data-model-state','HOLD');
 expect(await page.evaluate(()=>window.useAppStore.getState().activeReportContext??null)).toBeNull();
 await info.attach('sm04-typed-history',{body:await page.screenshot(),contentType:'image/png'});
});

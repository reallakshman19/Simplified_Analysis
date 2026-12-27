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
 await expect(page.getByText('Model loaded.',{exact:true})).toBeVisible({timeout:20000});await expect(page.getByTestId('sketcher-view-hud')).toContainText('2 nodes / 1 segments');
 await expect(page.getByTestId('sketcher-model-disposition')).toHaveAttribute('data-model-state','HOLD');
 await page.getByTestId('sketcher-push-to-3d-simplified').click();
 await expect(page.getByTestId('3d-calc-model-disposition')).toHaveAttribute('data-model-state','HOLD');
 await page.getByRole('button',{name:'Contact diagnostic',exact:true}).click();const d=page.getByTestId('pts-contact-diagnostic');await expect(d).toBeVisible();
 for(const [k,v] of Object.entries({path:'HISTORY',gravity:'ZERO',axialBasis:'UNSPECIFIED'}))await d.getByTestId('pts-contact-'+k).selectOption(v);
 for(const [k,v] of Object.entries({modulusMPa:'200000',poisson:'.3',internalMPa:'0',externalMPa:'0'}))await d.getByTestId('pts-contact-'+k).fill(v);
 await d.getByTestId('pts-contact-stages').fill(JSON.stringify([{id:'DOWN',thermalMode:'OFF',thermalStrain:0,loads:{B:{z:-500,y:1000}}},{id:'UP',thermalMode:'OFF',thermalStrain:0,loads:{B:{z:500,y:-1000}}}]));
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

import {test,expect} from '@playwright/test';
import {openApp,openSketcher} from './helpers/appNavigation.js';
import {enableE2EMode} from './helpers/sketcherActions.js';
import {chooseSolveMode} from './helpers/solveMode.js';
import {authoredStraightPressure,authoredTeeLegs} from '../tests/fixtures/sm05/authoredComponents.js';
async function boot(page){await enableE2EMode(page);await page.setViewportSize({width:1440,height:900});await openApp(page);await page.getByTestId('nav-tab-3d-analysis').click();await chooseSolveMode(page,'FULL');await openSketcher(page);}
async function send(page,fixture,count){
 await page.getByTestId('sketcher-native-file-input').setInputFiles({name:'sm05-authored-components.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(fixture()))});
 await expect(page.getByText('Model loaded.',{exact:true})).toBeVisible({timeout:20000});
 await expect(page.getByTestId('sketcher-view-hud')).toContainText(count);
 if(await page.getByTestId('sketcher-readiness-toggle').getAttribute('aria-pressed')!=='true')await page.getByTestId('sketcher-readiness-toggle').click();
 await page.getByTestId('sketch-readiness-tray').getByRole('button',{name:'Send reviewed input to 3D Calc'}).click();
 await expect(page.getByTestId('3d-simplified-calc-method')).toHaveValue('CODE_PCD');
 await expect(page.getByTestId('3d-simplified-run')).not.toContainText('Running…',{timeout:30000});
 await expect.poll(()=>page.evaluate(()=>window.useAppStore.getState().activeReportContext?.input?.model?.segments?.map(s=>s.id).sort()??[]),{timeout:30000}).toEqual(fixture().segments.map(s=>s.id).sort());
 await expect.poll(()=>page.evaluate(()=>window.useAppStore.getState().activeReportContext?.result?.supportLoads?.loadCases?.status??null),{timeout:30000}).toBe('CALCULATED');
}
async function openPanel(page){await page.getByRole('button',{name:'Physical fitting diagnostic',exact:true}).click();const panel=page.getByTestId('pts-physical-component-panel');await panel.locator('summary').first().click();return panel;}
async function fill(panel,family,tip='B'){
 await panel.getByTestId('pts-physical-component-family').selectOption(family);
 const fields=family==='STRAIGHT_TERMINAL_PRESSURE'?{modulusMPa:'200000',poisson:'.3',internalMPa:'2',externalMPa:'0',surfaceId:'CAP-B',actionId:'CAP-B-ONLY'}:{modulusMPa:'200000',poisson:'.3',ax:'0',ay:'0',az:'0',fx:'0',fy:'0',fz:'-1000',mx:'0',my:'0',mz:'0'};
 for(const [k,v] of Object.entries(fields))await panel.getByTestId('pts-physical-component-'+k).fill(v);
 await panel.getByTestId('pts-physical-component-tipNodeId').selectOption(tip===null?{index:1}:tip);
 await expect(panel.getByTestId('pts-physical-component-run')).toBeDisabled();
 await panel.getByTestId('pts-physical-component-review').check();
}
for(const [fixture,count,family,expected] of [[authoredStraightPressure,'2 nodes / 1 segments','STRAIGHT_TERMINAL_PRESSURE','CAP-B-ONLY'],[authoredTeeLegs,'4 nodes / 3 segments','CONNECTED_TEE_LEGS','Physical mass']])test('SM05 authored '+family+' actual Calc Worker, receipt and isolated native defaults',async({page})=>{
 test.setTimeout(120000);await boot(page);await send(page,fixture,count);
 const before=await page.evaluate(()=>window.useAppStore.getState().activeReportContext);
 const panel=await openPanel(page);await fill(panel,family);await panel.getByTestId('pts-physical-component-run').click();
 const result=panel.getByTestId('pts-physical-component-result');await expect(result).toContainText('CALCULATED · Diagnostic only',{timeout:30000});await expect(result).toContainText(expected);await expect(result).toContainText(/Archive SHA-256: [a-f0-9]{64}/);
 await result.getByText('Signed node reactions and displacement').click();await expect(result).toContainText('Reaction (N / Nmm)');
 expect(await page.evaluate(()=>window.useAppStore.getState().activeReportContext)).toEqual(before);
 await panel.getByTestId('pts-physical-component-poisson').fill('.29');await expect(result).toHaveCount(0);await expect(panel.getByTestId('pts-physical-component-run')).toBeDisabled();
});
test('SM05 actual WT01 source cannot enter physical fitting diagnostic',async({page})=>{
 test.setTimeout(120000);await boot(page);await page.getByTestId('sketcher-source-import').setInputFiles('tests/fixtures/uxml/editor-wt01-c2.uxml');
 await expect(page.getByTestId('sketcher-view-hud')).toContainText('35 nodes / 34 segments',{timeout:45000});await expect(page.getByTestId('sketcher-model-disposition')).toHaveAttribute('data-model-state','HOLD');
 await page.getByTestId('sketcher-push-to-3d-simplified').click();
 const panel=await openPanel(page);await fill(panel,'STRAIGHT_TERMINAL_PRESSURE',null);await panel.getByTestId('pts-physical-component-run').click();
 const result=panel.getByTestId('pts-physical-component-result');await expect(result).toContainText('NOT_QUALIFIED');await expect(result).not.toContainText('Physical mass');
});

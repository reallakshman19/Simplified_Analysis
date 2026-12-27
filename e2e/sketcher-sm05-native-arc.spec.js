import {test,expect} from '@playwright/test';
import {openApp,openSketcher} from './helpers/appNavigation.js';
import {enableE2EMode} from './helpers/sketcherActions.js';
import {chooseSolveMode} from './helpers/solveMode.js';
import {authoredArc} from '../tests/fixtures/sm05/authoredArc.js';
async function boot(page){
 await enableE2EMode(page);await page.setViewportSize({width:1440,height:900});await openApp(page);
 await page.getByTestId('nav-tab-3d-analysis').click();await chooseSolveMode(page,'FULL');await openSketcher(page);
}
async function openDiagnostic(page){
 // Integration: an explicit toolbar/menu action named "Native arc diagnostic"
 // opens a separate Calc floating panel, never a default solver selection.
 await page.getByRole('button',{name:'Native arc diagnostic',exact:true}).click();
 const panel=page.getByTestId('pts-native-arc-panel');await panel.locator('summary').first().click();return panel;
}
async function fill(panel){
 const values={modulusMPa:'200000',poisson:'.3',pressureInternalMPa:'2',pressureExternalMPa:'0',ax:'0',ay:'0',az:'0',fx:'0',fy:'0',fz:'0',mx:'0',my:'0',mz:'240000'};
 for(const [k,v] of Object.entries(values))await panel.getByTestId('pts-native-arc-'+k).fill(v);
 await panel.getByTestId('pts-native-arc-pressureBasis').selectOption('OPEN_END');
 await panel.getByTestId('pts-native-arc-pressureCorrection').selectOption('NO');
 await panel.getByTestId('pts-native-arc-review').check();
}
test('SM05 authored circular archive: actual browser Calc worker, signed pressure/curve evidence and no native result replacement',async({page})=>{
 test.setTimeout(120000);await boot(page);
 await page.getByTestId('sketcher-native-file-input').setInputFiles({name:'sm05-authored-arc.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(authoredArc()))});
 await expect(page.getByText('Model loaded.',{exact:true})).toBeVisible({timeout:20000});
 await expect(page.getByTestId('sketcher-view-hud')).toContainText('2 nodes / 1 segments');
 if(await page.getByTestId('sketcher-readiness-toggle').getAttribute('aria-pressed')!=='true')await page.getByTestId('sketcher-readiness-toggle').click();
 await page.getByTestId('sketch-readiness-tray').getByRole('button',{name:'Send reviewed input to 3D Calc'}).click();
 await expect(page.getByTestId('3d-simplified-calc-method')).toHaveValue('CODE_PCD');
 // Await actual native background report completion; diagnostic must leave that settled report unchanged.
 await expect.poll(()=>page.evaluate(()=>window.useAppStore.getState().activeReportContext?.result?.supportLoads?.loadCases?.status),{timeout:30000}).toBe('CALCULATED');
 const n=await page.evaluate(()=>window.useAppStore.getState().activeReportContext);
 const panel=await openDiagnostic(page);
 await expect(panel.getByTestId('pts-native-arc-run')).toBeDisabled();
 await fill(panel);await panel.getByTestId('pts-native-arc-run').click();
 const result=panel.getByTestId('pts-native-arc-result');await expect(result).toContainText('CALCULATED · Diagnostic only',{timeout:30000});
 await expect(result).toContainText('1570.796 mm');await expect(result).toContainText('21.15690 MPa');
 await expect(result).toContainText(/Archive SHA-256: [a-f0-9]{64}/);
 await result.getByText('Signed physical station extrema').click();await expect(result).toContainText('bendingZNmm');
 expect(await page.evaluate(()=>window.useAppStore.getState().activeReportContext)).toEqual(n);
 await panel.getByTestId('pts-native-arc-pressureBasis').selectOption('CLOSED_END_EXTENSION');await expect(result).toHaveCount(0);await expect(panel.getByTestId('pts-native-arc-run')).toBeDisabled();
 await panel.getByTestId('pts-native-arc-review').check();await panel.getByTestId('pts-native-arc-run').click();await expect(result).toContainText('CALCULATED · Diagnostic only');
});
test('SM05 real WT01 cannot use isolated arc diagnostic as HOLD bypass',async({page})=>{
 test.setTimeout(120000);await boot(page);
 await page.getByTestId('sketcher-source-import').setInputFiles('tests/fixtures/uxml/editor-wt01-c2.uxml');
 await expect(page.getByTestId('sketcher-view-hud')).toContainText('35 nodes / 34 segments',{timeout:45000});
 await expect(page.getByTestId('sketcher-model-disposition')).toHaveAttribute('data-model-state','HOLD');
 await page.getByTestId('sketcher-push-to-3d-simplified').click();
 const panel=await openDiagnostic(page);await fill(panel);await panel.getByTestId('pts-native-arc-run').click();
 const result=panel.getByTestId('pts-native-arc-result');await expect(result).toContainText('NOT_QUALIFIED');await expect(result).not.toContainText('NATIVE_CIRCULAR_FLEXIBILITY');
});

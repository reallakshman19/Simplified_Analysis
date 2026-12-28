import {test,expect} from '@playwright/test';import {openApp,openSketcher} from './helpers/appNavigation.js';import {enableE2EMode} from './helpers/sketcherActions.js';
test('ISO05C actual legacy source rigid import and held Calc handoff',async({page})=>{
 test.setTimeout(120000);await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await openApp(page);await openSketcher(page);
 const command=page.getByRole('button',{name:'Commands',exact:true});if(await command.getAttribute('aria-pressed')!=='true')await command.click();await page.getByTestId('sketcher-source-import').setInputFiles('tests/fixtures/uxml/cii-rigid-source-control.uxml');await expect(page.getByTestId('sketcher-view-hud')).toContainText('3 nodes / 2 segments',{timeout:30000});
 await page.getByTestId('sketcher-engineering-table-toggle').click();await page.getByTestId('engineering-row-body').getByRole('button',{name:'body',exact:true}).click();await expect(page.getByTestId('cii-rigid-witness')).toContainText('13.256311 kg');await expect(page.getByTestId('sketcher-model-disposition')).toHaveAttribute('data-model-state','HOLD');
 await page.getByTestId('sketcher-push-to-3d-simplified').click();await expect(page.getByTestId('3d-calc-model-disposition')).toHaveAttribute('data-model-state','HOLD');await expect(page.getByTestId('3d-calc-import-preview')).toBeVisible();
});

test('CII14 blocked review preserves explicit station route and short unknown rigid geometry without unblocking Calc',async({page})=>{
 test.setTimeout(120000);await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await openApp(page);await openSketcher(page);
 const edit=page.getByTestId('sketcher-mode-edit');if(await edit.getAttribute('aria-pressed')!=='true')await edit.click();
 const command=page.getByRole('button',{name:'Commands',exact:true});if(await command.getAttribute('aria-pressed')!=='true')await command.click();await page.getByTestId('sketcher-source-import').setInputFiles('tests/fixtures/uxml/cii14-geometry-review-control.uxml');
 await expect(page.getByTestId('sketcher-view-hud')).toContainText('6 nodes / 4 segments',{timeout:30000});await expect(page.getByTestId('sketcher-model-disposition')).toHaveAttribute('data-model-state','HOLD');
 await page.getByTestId('sketcher-push-to-3d-simplified').click();await expect(page.getByTestId('3d-calc-model-disposition')).toHaveAttribute('data-model-state','HOLD');await expect(page.getByTestId('3d-calc-import-preview')).toBeVisible();
 expect(await page.evaluate(()=>window.useAppStore.getState().activeReportContext??null)).toBeNull();
});

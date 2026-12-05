import {test,expect} from '@playwright/test';
test('BM12 registry, actual worker calculation and native frame editor',async({page})=>{
 await page.goto('/Simplified_Analysis/');page.on('dialog',d=>d.accept());
 await page.getByTestId('load-engineering-sample').click();
 await page.getByLabel('Engineering sample',{exact:true}).selectOption('BM-12');
 await page.getByTestId('sample-bm12-load').click();
 await expect(page.getByTestId('sample-validation-summary')).toContainText('4953/4953',{timeout:30000});
 await page.getByLabel('Close sample panel').click();
 await page.getByTestId('nav-tab-simpAnalysis').click();await page.getByTestId('pipe-solver-subtab-spatial-frame').click();
 const workerPromise=page.waitForEvent('worker');await page.getByTestId('calculate-integrated-project').click();await workerPromise;
 await expect(page.getByText(/Elements: 252/)).toBeVisible({timeout:30000});
 await page.getByText('Native component and restraint properties',{exact:true}).click();
 await page.getByLabel('Frame component',{exact:true}).selectOption('U0-BM02-S01');
 await expect(page.getByLabel('Frame OD (mm)',{exact:true})).toHaveValue('219.075');
});

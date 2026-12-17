import {test,expect} from '@playwright/test';

test('Pipe Solver opens the 3D Calc workspaces and keeps both legacy calculations accessible', async ({ page }) => {
  await page.goto('/Simplified_Analysis/');
  const pipeSolver = page.getByTestId('nav-tab-simpAnalysis');
  await pipeSolver.click();
  const legacy = page.getByRole('group', { name: 'Legacy calculations' });
  await expect(legacy.getByTestId('pipe-solver-subtab-spatial-frame')).toBeVisible();
  await expect(legacy.getByTestId('pipe-solver-subtab-equipment')).toBeVisible();

  await page.getByTestId('pipe-solver-open-3d-calc').click();
  await expect(page.getByTestId('3d-simplified-status-bar')).toBeVisible();
  await pipeSolver.click();
  await page.getByTestId('pipe-solver-open-equipment-in-3d-calc').click();
  await expect(page.getByTestId('3d-simplified-results-tab-equipment')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('3d-simplified-equipment-loads')).toBeVisible();
});

test('BM12 registry, actual worker calculation and native frame editor',async({page})=>{
 await page.setViewportSize({width:1280,height:720});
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

test('sample remains accessible on narrow screen without nav overlap',async({page})=>{await page.setViewportSize({width:390,height:844});await page.goto('/Simplified_Analysis/');await page.getByTestId('load-engineering-sample').click();await expect(page.getByLabel('Engineering sample',{exact:true})).toBeVisible();await page.getByLabel('Close sample panel').click();await page.getByTestId('nav-tab-simpAnalysis').click();await page.getByTestId('pipe-solver-subtab-spatial-frame').click();await expect(page.getByTestId('calculate-integrated-project')).toBeVisible();});

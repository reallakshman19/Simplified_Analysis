import { test, expect } from '@playwright/test';
import { PIPE_SOLVER_MOCKS } from '../src/calc-extended/mocks/pipeSolverMocks.js';

// Step 5 of the 3D merge plan: 3D Solver fixtures in the 3D Calc mock bar, Save/Open of a 3D
// Calc project, and an old Pipe Solver 3D Solver project opening in 3D Calc. [SIMULATED]
test('3D Calc: 3D Solver mocks, save and reopen a project, open an old 3D Solver project [SIMULATED]', async ({ page }) => {
  await page.goto('/Simplified_Analysis/');
  await page.getByTestId('nav-tab-3d-analysis').click();
  const result = async () => page.evaluate(() => window.useAppStore.getState().activeReportContext?.result);

  await page.getByTestId('3d-simplified-mock-ps-3d-ten-leg').click();
  await expect(page.getByTestId('3d-simplified-calc-method')).toHaveValue('LUMPED_GUIDED_CANTILEVER');
  await expect.poll(async () => (await result())?.meta?.forceConvention).toBe('3EI');
  await expect.poll(async () => (await result())?.nozzleChecks?.length).toBe(1);
  await expect(page.getByTestId('3d-simplified-gc3d-status').first()).toContainText('Lumped GC:');
  const axes = (await result()).axes;

  const downloadPromise = page.waitForEvent('download');
  await page.getByTestId('3d-simplified-save-project').click();
  const saved = await (await downloadPromise).path();

  await page.getByTestId('3d-simplified-mock-l-bend').click();
  await expect(page.getByTestId('3d-simplified-calc-method')).toHaveValue('LUMPED_GUIDED_CANTILEVER');
  await page.getByTestId('3d-simplified-open-project-input').setInputFiles(saved);
  await expect(page.getByTestId('3d-simplified-project-message')).toContainText('Opened');
  await expect.poll(async () => (await result())?.axes).toEqual(axes);

  const old = { schemaVersion: 'pipe-solver-project-v1', projectVariant: '3d', methodology: '2D_BUNDLE', extended: PIPE_SOLVER_MOCKS['3d'][0].inputs };
  await page.getByTestId('3d-simplified-open-project-input').setInputFiles({ name: 'old-3d-solver.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(old)) });
  await expect(page.getByTestId('3d-simplified-project-message')).toContainText('3EI');
  await expect(page.getByTestId('3d-simplified-calc-method')).toHaveValue('LUMPED_2D_BUNDLE');

  await page.getByTestId('3d-simplified-open-project-input').setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{"schemaVersion":"x"}') });
  await expect(page.getByTestId('3d-simplified-project-message')).toContainText('Could not open bad.json');
});

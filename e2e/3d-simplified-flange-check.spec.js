import { test, expect } from '@playwright/test';
import { chooseCalcSample } from './calc3d-viewport-helpers.js';
import { chooseMethod } from './helpers/solveMode.js';

// Flange check, step S8a of docs/PLAN_3D_ONE_TAB_2026-12-10.md, on the BM-01 [SIMULATED] mock: the
// shown ratio is re-worked by hand from the shown F, M, G and P_R (UG-44(b) form, P_D = 0, F_M = 1).
const NMM_PER_INLBF = 112.98482933, N_PER_LBF = 4.4482216152605;
const koves = ({ F, M, G_mm, P_R, P_D = 0 }) => {
  const G = G_mm / 25.4;
  return (16 * (M * 1000) / NMM_PER_INLBF + 4 * (Math.abs(F) / N_PER_LBF) * G) / (Math.PI * G ** 3 * (2 * P_R - P_D));
};

async function rowOf(page, id) {
  const row = page.getByTestId(`3d-simplified-flange-row-${id}`);
  const cells = row.locator('td');
  return {
    G_mm: Number(await page.getByTestId(`3d-simplified-flange-G-${id}`).inputValue() || await page.getByTestId(`3d-simplified-flange-G-${id}`).getAttribute('placeholder')),
    P_R: Number(await page.getByTestId(`3d-simplified-flange-rating-${id}`).inputValue() || await page.getByTestId(`3d-simplified-flange-rating-${id}`).getAttribute('placeholder')),
    F: Number(await cells.nth(6).innerText()), M: Number(await cells.nth(7).innerText()),
    ratio: Number(await page.getByTestId(`3d-simplified-flange-ratio-${id}`).innerText()),
  };
}

test('Flange check at every BM-01 flange: spiral wound by default, RTJ and a typed G per flange, three bases [SIMULATED]', async ({ page }) => {
  await page.goto('/Simplified_Analysis/');
  await page.getByTestId('nav-tab-3d-analysis').click();
  await chooseCalcSample(page, 'bm01');
  await page.getByTestId('3d-simplified-results-drawer-toggle').click();
  await page.getByTestId('3d-simplified-results-tab-flanges').click();

  const table = page.getByTestId('3d-simplified-flange-table');
  await expect(page.getByTestId('3d-simplified-flange-max')).toBeVisible({ timeout: 30000 });
  await expect(table.locator('tbody tr')).toHaveCount(4);
  await expect(page.getByTestId('3d-simplified-flange-row-BM01-S14')).toContainText('4 / 150*');

  // Spiral wound 4" class 150 by App 2: G = 138.2 mm; Group 1.1 rating at the operating temperature.
  let r = await rowOf(page, 'BM01-S14');
  expect(r.G_mm).toBeCloseTo(138.2, 1);
  expect(r.ratio).toBeCloseTo(koves(r), 1);

  // Ring joint for this flange: G = the R-37 ring pitch, 5.875 in.
  await page.getByTestId('3d-simplified-flange-gasket-BM01-S14').selectOption('RTJ');
  await expect(page.getByTestId('3d-simplified-flange-G-BM01-S14')).toHaveAttribute('placeholder', '149.2', { timeout: 30000 });
  r = await rowOf(page, 'BM01-S14');
  expect(r.ratio).toBeCloseTo(koves(r), 1);

  // A typed G and rating win over the catalog.
  await page.getByTestId('3d-simplified-flange-G-BM01-S14').fill('127');
  await page.getByTestId('3d-simplified-flange-G-BM01-S14').press('Enter');
  await page.getByTestId('3d-simplified-flange-rating-BM01-S14').fill('200');
  await page.getByTestId('3d-simplified-flange-rating-BM01-S14').press('Enter');
  await expect(page.getByTestId('3d-simplified-flange-running')).toHaveCount(0, { timeout: 30000 });
  r = await rowOf(page, 'BM01-S14');
  expect([r.G_mm, r.P_R]).toEqual([127, 200]);
  expect(r.ratio).toBeCloseTo(koves(r), 1);

  // Frame (PCD) basis: one weight + heat case.
  await chooseMethod(page, '3d-simplified-flange-basis', 'FRAME_PCD');
  await expect(page.getByTestId('3d-simplified-flange-max')).toBeVisible({ timeout: 30000 });
  await expect(page.getByTestId('3d-simplified-flange-row-BM01-S03').locator('td').nth(5)).toHaveText('OPE');
});

import { test, expect } from '@playwright/test';

const storageKey = 'simp-analysis-storage';

test('editing settings invalidates results and reload restores only settings', async ({ page }) => {
  test.setTimeout(90000);
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.locator('textarea').first().fill([
    'PIPE',
    '    END-POINT    0 0 0 100',
    '    END-POINT    1000 0 0 100',
    '    ITEM-CODE    SETTINGS-PERSISTENCE-WITNESS',
  ].join('\n'));
  await page.getByRole('button', { name: /Generate 3D/i }).click();
  await expect(page.getByText(/1 components rendered/i)).toBeVisible();

  // Use the same user path as the tab integration workflow to produce live results.
  await page.getByRole('button', { name: /Edit in 2D Sketcher/i }).click();
  await page.getByTestId('sketcher-push-to-3d-simplified').click();
  await expect(page.getByTestId('3d-simplified-analysis-tab')).toBeVisible();
  await page.getByTestId('nav-tab-reports').click();
  await expect(page.getByTestId('report-preview')).toContainText('3D Simplified Calculation');

  const openSettings = async () => {
    const tab = page.getByTestId('nav-tab-settings');
    await tab.click();
    await expect(tab).toHaveAttribute('aria-current', 'page');
    await expect(page.getByRole('heading', { name: 'Settings / Defaults' })).toBeVisible();
  };
  await openSettings();
  const field = page.getByTestId('settings-field-shortDropLimit_ft');
  const badge = page.getByTestId('settings-contract-hash');
  await expect(page.getByTestId('settings-results-stale-banner')).toHaveCount(0);
  const before = await badge.innerText();
  const nextValue = (await field.inputValue()) === '2' ? '3' : '2';
  await field.fill(nextValue);
  await expect(page.getByTestId('settings-results-stale-banner')).toBeVisible();
  await expect(badge).not.toHaveText(before);

  const readSettings = () => page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? 'null')?.state, storageKey);
  await expect.poll(async () => (await readSettings())?.engineeringDefaults?.shortDropLimit_ft).toBe(Number(nextValue));
  const saved = await readSettings();
  expect(Object.keys(saved).sort()).toEqual(['engineeringDefaults', 'projectFrame', 'supportRules']);
  expect(JSON.stringify(saved)).not.toContain('SETTINGS-PERSISTENCE-WITNESS');

  await page.reload();
  await openSettings();
  await expect(field).toHaveValue(nextValue);
  await page.getByTestId('nav-tab-home').click();
  await expect(page.locator('textarea').first()).not.toHaveValue(/SETTINGS-PERSISTENCE-WITNESS/);
});

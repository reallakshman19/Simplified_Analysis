/** 3D Calc solve mode (owner, 2026-12-18): the method dropdowns show only in Custom. */
export const SOLVE_MODE = '3d-simplified-solve-mode';

/** Picks a method dropdown; opens Custom first when the dropdown is hidden by a named mode. */
export async function chooseMethod(page, testId, value) {
  const select = page.getByTestId(testId);
  await select.waitFor({ state: 'attached' });
  if (!(await select.isVisible())) await page.getByTestId(SOLVE_MODE).selectOption('CUSTOM');
  await select.selectOption(value);
}

export const chooseSolveMode = (page, id) => page.getByTestId(SOLVE_MODE).selectOption(id);

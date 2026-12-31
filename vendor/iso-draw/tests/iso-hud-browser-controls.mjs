export async function revealIsoControl(locator, touch = false) {
  while (await locator.locator('xpath=ancestor::details[not(@open)]/summary').count()) {
    const summary = locator.locator('xpath=ancestor::details[not(@open)]/summary').first();
    if (touch) await summary.tap();
    else await summary.click();
  }
  return locator;
}

export async function pressIsoControl(page, selector, touch = (page.viewportSize()?.width ?? 1440)<480) {
  const control = await revealIsoControl(page.locator(selector).first(), touch);
  if (touch) await control.tap();
  else await control.click();
}

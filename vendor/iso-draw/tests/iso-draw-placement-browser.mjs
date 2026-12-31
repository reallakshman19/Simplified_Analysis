import assert from 'node:assert/strict';
import { pressIsoControl, revealIsoControl } from './iso-hud-browser-controls.mjs';
import path from 'node:path';
import { openIsoHudMore } from './iso-draw-browser-journeys.mjs';

export async function exerciseIsoPlacement(page, out, width) {
  const loc = selector => page.locator(selector);
  const press = selector => pressIsoControl(page,selector,width<480);
  const segments = loc('#iso3d-svg [data-seg-id]'), preview = loc('#iso3d-svg [data-iso-placement-preview]');
  const message = loc('[data-iso-placement-message]'), panel = loc('[data-iso-placement]');
  const edit = '[data-iso-strip] [data-iso-toggle-edit-mode]';
  if (await loc(edit).getAttribute('aria-pressed') !== 'true') await press(edit);
  await press('[data-iso-action="clear"]');
  await press('[data-iso-mode="DRAW"]');
  await press('[data-iso-open="settings"]');
  await loc('[data-iso-route-direction]').selectOption('+X');
  await loc('[data-iso-range-len]').fill('1000');
  await press('[data-iso-add-leg]');
  assert.equal(await segments.count(), 1);
  assert.match(await loc('[data-iso-open="spec"]').textContent(), /Properties \(S1\)/);
  await openIsoHudMore(page);
  await press('[data-iso-quick-open="spec"]');
  await loc('[data-iso-spec-od]').fill('88.9');
  await loc('[data-iso-spec-wt]').fill('5.49');
  await press('[data-iso-apply-manual-spec]');
  await press('[data-iso-comp="VALVE"]');
  await press('[data-iso-convert-seg="inline"]');
  await panel.waitFor();
  const rows = loc('[data-iso-pick-row]');
  await rows.first().waitFor();
  assert.match(await rows.first().textContent(), / · 3"/);
  await loc('[data-iso-placement-length]').fill('500');
  await preview.waitFor({ state:'attached' });
  for (const [snap, expected] of [['start','0 mm pipe + 500 mm fitting + 500 mm pipe'], ['centre','250 mm pipe + 500 mm fitting + 250 mm pipe'], ['end','500 mm pipe + 500 mm fitting + 0 mm pipe']]) {
    await press(`[data-iso-placement-snap="${snap}"]`);
    assert.match(await message.textContent(), new RegExp(expected.replaceAll('+', '\\+')));
    assert.equal(await segments.count(), 1);
  }
  await loc('[data-iso-placement-length]').fill('1200');
  assert.equal(await loc('[data-iso-placement-apply]').isDisabled(), true);
  assert.match(await message.textContent(), /longer than the 1000 mm span/);
  await press('[data-iso-placement-cancel]');
  assert.equal(await preview.count(), 0);
  assert.equal(await segments.count(), 1);
  await press('[data-iso-convert-seg="replace"]');
  await loc('[data-iso-placement-length]').fill('500');
  assert.match(await message.textContent(), /500 mm fitting · 1 downstream node/);
  await page.screenshot({ path:path.join(out, `iso-placement-${width}.png`), fullPage:true });
  await press('[data-iso-open="process"]');
  assert.equal(await loc('[data-iso-open="process"].active').count(), 1);
  await press('[data-iso-placement-apply]');
  assert.equal(await loc('[data-iso-open="process"].active').count(),1);
  assert.match(await loc('[data-iso-open="spec"]').textContent(), /Properties \(S1\)/);
  assert.equal(await segments.count(), 1);
  assert.equal(await loc('#iso3d-svg [data-iso-label-for="S1"]').textContent(), 'S1 · 500 mm');
  await press('[data-iso-action="undo"]');
  await press('[data-iso-open="spec"]');
  await press('[data-iso-comp="VALVE"]');
  await press('[data-iso-convert-seg="inline"]');
  const choice = loc('[data-iso-pick-row]').filter({ hasText: /F2F.*mm/ }).first();
  const label = await choice.textContent();
  const actual = Number(label.match(/F2F[^:]*:\s*([\d.]+)\s*mm/)?.[1]);
  assert.ok(actual > 0 && actual < 1000, label);
  await revealIsoControl(choice,width<480);
  if (width<480) await choice.tap(); else await choice.click();
  await preview.waitFor({ state:'attached' });
  assert.equal(await segments.count(), 1);
  await press('[data-iso-placement-apply]');
  assert.equal(await segments.count(), 3);
  const fittingLabel = loc('#iso3d-svg [data-iso-label-for="S2"]');
  try { await fittingLabel.waitFor({ state:'attached',timeout:2500 }); }
  catch (error) {
    const canvas = await page.evaluate(() => {
      const svg = document.querySelector('#iso3d-svg');
      const valve = svg.querySelector('[data-seg-id="S2"]');
      return { view:svg.getAttribute('viewBox'), valve:valve?.outerHTML.slice(0,600), labels:[...svg.querySelectorAll('[data-iso-label-for]')].map(l => l.textContent) };
    });
    throw new Error(`Placed fitting label is missing: ${JSON.stringify(canvas)}`, { cause:error });
  }
  assert.equal(await fittingLabel.textContent(), `S2 · ${actual} mm`);
  assert.match(await loc('[data-iso-open="spec"].active').textContent(), /Properties \(S2\)/);
  await loc('#iso3d-svg .iso-cad-valve [data-iso-valve-symbol]').waitFor({state:'attached'});
  await press('[data-iso-open="support"]');
  await loc('[data-iso-sup-node]').selectOption('N1');
  await press('[data-iso-support-preset="ANCHOR"]');
  await loc('[data-iso-sup-node]').selectOption('N2');
  await press('[data-iso-support-preset="REST_GUIDE"]');
  assert.equal(await loc('[data-iso-open="support"].active').count(), 1);
  assert.equal(await loc('#iso3d-svg [data-node-support="N1"] [data-iso-anchor-symbol]').count(), 1);
  assert.equal(await loc('#iso3d-svg [data-node-support="N2"][data-iso-vertical-lock="unilateral"]').count(), 1);
  await press('[data-iso-support-preset="VERTICAL"]');
  assert.equal(await loc('#iso3d-svg [data-node-support="N2"][data-iso-vertical-lock="bilateral"]').count(), 1);
  await press('[data-iso-support-preset="REST"]');
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path:path.join(out, `iso-symbols-${width}.png`), fullPage:true });
}

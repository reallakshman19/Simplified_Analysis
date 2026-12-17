import {expect} from '@playwright/test';
export async function openModel(page,id='l-bend'){
  await page.addInitScript(()=>{window.__SIMPLIFIED_ANALYSIS_E2E__=true;});await page.goto('/Simplified_Analysis/');await page.getByTestId('nav-tab-3d-analysis').click();await loadModel(page,id);
}
export async function loadModel(page,id){await chooseCalcSample(page,id);await page.waitForFunction(()=>Object.keys(window.__SIMPLIFIED_ANALYSIS_VIEW__?.project?.()??{}).length>0);await settle(page);}
export const settle=page=>page.waitForTimeout(650);
export const probe=page=>page.evaluate(()=>{const v=window.__SIMPLIFIED_ANALYSIS_VIEW__;return {points:v.project(),size:v.size(),camera:v.camera()};});
export async function chooseCalcSample(page, id) {
  await page.getByTestId('3d-simplified-mock-bar').click();
  await page.getByTestId(`3d-simplified-mock-${id}`).click();
}
export async function openScreening(page) {
  const window = page.getByRole('dialog', { name: 'Model and Inputs' });
  if (!await window.isVisible()) await page.getByRole('button', { name: 'Model and Inputs', exact: true }).click();
  return window;
}
export async function closeScreening(page) {
  const close = page.getByRole('button', { name: 'Close Model and Inputs', exact: true });
  if (await close.isVisible()) await close.click();
}
export async function openResults(page) {
  const toggle = page.getByTestId('3d-simplified-results-drawer-toggle');
  if (await toggle.getAttribute('aria-expanded') !== 'true') await toggle.click();
  return page.getByTestId('3d-simplified-results-drawer');
}
export async function openResultDetail(page, name) {
  const results = await openResults(page);
  if (name === 'Support Reactions') await results.getByTestId('3d-simplified-results-tab-supports').click();
  const button = results.getByRole('button', { name, exact: true });
  if (await button.getAttribute('aria-expanded') !== 'true') await button.click();
}
export async function openToolGroup(page, group) {
  const button = page.getByTestId(`3d-simplified-tool-group-${group}`);
  if (await button.getAttribute('aria-expanded') !== 'true') await button.click();
}
export async function clickView(page, id) {
  await openToolGroup(page, 'camera');
  await page.getByTestId(`3d-simplified-view-${id}`).click();
}
export const canvas=page=>page.locator('[data-testid="3d-simplified-analysis-tab"] canvas').first();
export function checkFit({points,size}){const p=Object.values(points);for(const [x,y] of p){expect(x).toBeGreaterThanOrEqual(.05*size.width);expect(x).toBeLessThanOrEqual(.95*size.width);expect(y).toBeGreaterThanOrEqual(.05*size.height);expect(y).toBeLessThanOrEqual(.95*size.height);}const span=i=>Math.max(...p.map(v=>v[i]))-Math.min(...p.map(v=>v[i]));expect(Math.max(span(0)/size.width,span(1)/size.height)).toBeGreaterThanOrEqual(.4);}
export async function drag(page,button,dx,dy){const b=await canvas(page).boundingBox();await page.mouse.move(b.x+b.width*.48,b.y+b.height*.55);await page.mouse.down({button});await page.mouse.move(b.x+b.width*.48+dx,b.y+b.height*.55+dy,{steps:10});await page.mouse.up({button});}
export async function box(page,from,to){const b=await canvas(page).boundingBox();await page.mouse.move(b.x+from[0],b.y+from[1]);await page.mouse.down();await page.mouse.move(b.x+to[0],b.y+to[1],{steps:10});await page.mouse.up();}
export const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
// Main's WT-01 design: the up axis sits in Project settings and needs Apply.
export async function setUpAxis(page, axis) {
  const panel = page.getByTestId('project-frame');
  if (!await panel.evaluate(d => d.open)) await panel.locator('summary').click();
  await page.getByTestId('3d-simplified-support-load-vertical-axis').selectOption(axis);
  const apply = page.getByRole('button', { name: 'Apply project up-axis' });
  if (await apply.count()) await apply.click();
  if (await panel.evaluate(d => d.open)) await panel.locator('summary').click();
}

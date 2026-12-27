import {test,expect} from '@playwright/test';import fs from 'node:fs';import {openApp,openSketcher} from './helpers/appNavigation.js';import {enableE2EMode} from './helpers/sketcherActions.js';
test('ISO02B actual native vector SVG download, current geometry independent of solver',async({page})=>{
 test.setTimeout(120000);await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await openApp(page);await openSketcher(page);
 const command=page.getByRole('button',{name:'Commands',exact:true});if(await command.getAttribute('aria-pressed')!=='true')await command.click();await page.getByTestId('sketcher-source-import').setInputFiles('tests/fixtures/uxml/editor-wt01-c2.uxml');await expect(page.getByTestId('sketcher-view-hud')).toContainText('35 nodes / 34 segments',{timeout:60000});
 const panel=page.getByTestId('iso02-vector-svg');await panel.locator('summary').click();const pending=page.waitForEvent('download');await panel.getByRole('button',{name:'Download SVG'}).click();const text=fs.readFileSync(await (await pending).path(),'utf8');expect(text.startsWith('<svg')).toBe(true);expect((text.match(/data-member-id=/g)??[]).length).toBe(34);expect(text.includes('<image')).toBe(false);await expect(panel.getByRole('status')).toContainText('34 members, 4 unresolved');
 await page.getByTestId('sketcher-view-XY').click();await page.getByTestId('sketcher-fit-all').click();await panel.getByLabel('SVG view mode').selectOption('current');
 const pendingView=page.waitForEvent('download');await panel.getByRole('button',{name:'Download SVG'}).click();const current=fs.readFileSync(await (await pendingView).path(),'utf8');
 const result=await page.evaluate(xml=>{const d=new DOMParser().parseFromString(xml,'image/svg+xml');return {metadata:JSON.parse(d.querySelector('metadata').textContent),paths:d.querySelectorAll('[data-member-id]').length};},current);
 expect(result.metadata.camera.view).toBe('XY');expect(result.metadata.members).toBe(34);expect(result.paths).toBeGreaterThan(0);expect(result.metadata.overlay.lines).toBe(0);
 await page.getByTestId('sketcher-view-Perspective').click();await page.getByTestId('sketcher-fit-all').click();const pendingPerspective=page.waitForEvent('download');await panel.getByRole('button',{name:'Download SVG'}).click();const perspective=fs.readFileSync(await (await pendingPerspective).path(),'utf8');
 expect(perspective).not.toBe(current);expect(perspective).toContain('Perspective');

});

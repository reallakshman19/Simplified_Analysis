import {test,expect} from '@playwright/test';import {openApp,openSketcher} from './helpers/appNavigation.js';import {enableE2EMode} from './helpers/sketcherActions.js';
const pipe={type:'PIPE',od_mm:114.3,wall_mm:6.02,material:'A106'},n=x=>({pos:[x,0,0],type:'free'}),fixture={version:1,nodes:{A:n(0),B:n(100),C:n(100.5),D:n(200)},segments:[{id:'P',startNode:'A',endNode:'B',properties:pipe},{id:'Q',startNode:'C',endNode:'D',properties:pipe}]};
test('TopoFix model tree enumerates real groups, close pair and selection; no geometry edit',async({page},info)=>{
 await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await openApp(page);await openSketcher(page);
 await page.getByTestId('sketcher-native-file-input').setInputFiles({name:'topofix.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(fixture))});
 await expect(page.getByTestId('sketcher-view-hud')).toContainText('4 nodes / 2 segments');const tree=page.getByTestId('sketcher-model-explorer');if(await tree.getAttribute('aria-pressed')!=='true')await tree.click();
 await page.getByText('TopoFix · connectivity inventory').click();const panel=page.getByTestId('topofix-inventory');await expect(panel).toContainText('2 groups · 4 ends · 0 orphans · 1 close pairs');
 await expect(panel).toContainText('B / C · 0.500 mm');await panel.getByRole('button',{name:'Focus'}).click();
 const actual=await page.evaluate(()=>{const s=window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__.getState();return {selected:s.selectedItems.nodes,nodes:Object.keys(s.nodes),segments:s.segments.length};});expect(actual.selected.sort()).toEqual(['B','C']);expect(actual.nodes).toHaveLength(4);expect(actual.segments).toBe(2);
 await panel.getByLabel('TopoFix audit tolerance').fill('0');await expect(panel).toContainText('0 close pairs');await panel.getByLabel('TopoFix inventory type').selectOption('groups');await expect(panel).toContainText('Group 1');await info.attach('topofix-inventory',{body:await page.screenshot(),contentType:'image/png'});
});

test('EF03 user selects, previews, cancels, applies and undoes a connection from TopoFix itself',async({page},info)=>{
 await page.setViewportSize({width:1440,height:900});await openApp(page);await openSketcher(page);
 const edit=page.getByTestId('sketcher-mode-edit');if(await edit.getAttribute('aria-pressed')!=='true')await edit.click();
 await page.getByTestId('sketcher-native-file-input').setInputFiles({name:'topofix.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(fixture))});
 await expect(page.getByTestId('sketcher-view-hud')).toContainText('4 nodes / 2 segments');
 const tree=page.getByTestId('sketcher-model-explorer');if(await tree.getAttribute('aria-pressed')!=='true')await tree.click();
 await page.getByText('TopoFix · connectivity inventory').click();const panel=page.getByTestId('topofix-inventory');
 await panel.getByLabel('Show topology on canvas').check();await expect(panel.getByTestId('topofix-legend')).toBeVisible();
 await panel.getByRole('button',{name:'Focus',exact:true}).click();await expect(panel.getByTestId('topofix-pair-xyz')).toContainText('Δ XYZ: 0.5 / 0 / 0 mm');
 await panel.getByRole('button',{name:'Review eligible connections'}).click();
 const review=panel.getByTestId('topofix-connection-review');await review.getByRole('button',{name:'Scan eligible pairs'}).click();
 await review.getByLabel('Select C to B').check();
 await review.getByRole('button',{name:'Preview selected connections'}).click();
 await expect(review.getByTestId('topofix-selected-preview')).toContainText('Groups 2 → 1');await expect(review.getByTestId('topofix-selected-preview')).toContainText('99.5 → 100 mm');
 await expect(page.getByTestId('sketcher-view-hud')).toContainText('4 nodes / 2 segments');
 await info.attach('topofix-preview',{body:await page.screenshot(),contentType:'image/png'});
 await review.getByRole('button',{name:'Cancel preview'}).click();await expect(review.getByTestId('topofix-selected-preview')).toHaveCount(0);await expect(page.getByTestId('sketcher-view-hud')).toContainText('4 nodes / 2 segments');
 await review.getByRole('button',{name:'Preview selected connections'}).click();await review.getByRole('button',{name:'Apply selected connections'}).click();
 await expect(panel).toContainText('1 groups · 2 ends');await expect(page.getByTestId('sketcher-view-hud')).toContainText('3 nodes / 2 segments');
 await page.getByRole('button',{name:'Undo edit',exact:true}).click();await expect(panel).toContainText('2 groups · 4 ends');await expect(page.getByTestId('sketcher-view-hud')).toContainText('4 nodes / 2 segments');
 if(await page.getByTestId('sketcher-readiness-toggle').getAttribute('aria-pressed')!=='true')await page.getByTestId('sketcher-readiness-toggle').click();
 await page.getByTestId('sketch-readiness-tray').getByRole('button',{name:'Repair history',exact:true}).click();
 const history=page.getByTestId('ui-repair-history');await expect(history).toContainText('APPLY · TopoFix selected connections');await expect(history).toContainText('UNDO · Model history');
 await history.getByRole('button',{name:'Record current recheck'}).click();await expect(history).toContainText('RECHECK · Error Check');
 const download=page.waitForEvent('download');await history.getByRole('button',{name:'Export repair evidence'}).click();expect((await download).suggestedFilename()).toBe('sketcher-repair-evidence.json');
});

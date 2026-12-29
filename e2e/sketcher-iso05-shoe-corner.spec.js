import {test,expect} from '@playwright/test';import fs from 'node:fs';import {fromUxmlXml,toUxmlXml} from '../src/core/pcd/pcdApi.js';
import {openApp,openSketcher} from './helpers/appNavigation.js';import {enableE2EMode} from './helpers/sketcherActions.js';
const raw=fs.readFileSync('tests/fixtures/uxml/editor-wt01-c2.uxml','utf8').replace(/^\s*<\?xml[^>]*\?>\s*/i,'');
test('ISO05E1 source SHOE corner anchor: explicit midpoint preview and apply',async({page})=>{
 test.setTimeout(120000);await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await openApp(page);await openSketcher(page);
 const g=fromUxmlXml(raw),c=g.components.find(x=>x.id==='S-01'),s=g.supports.find(x=>x.componentId===c.id),a=g.anchors.find(x=>x.id===s.supportAnchorId),elbow=g.components.find(x=>x.type==='ELBOW'),corner=g.anchors.find(x=>x.componentId===elbow.id&&x.role==='CP');
 s.supportKind='SHOE';s.restraint={};s.hostCandidates=[];a.point=corner.point;Object.assign(c.rawAttributes,{TYPE:'ANCHOR',KIND:'ANCHOR',supportType:'ANCHOR','SUPPORT-KIND':'SHOE',SUPPORT_KIND:'SHOE'});delete c.rawAttributes['ENGINEERING-RESTRAINTS'];
 const command=page.getByRole('button',{name:'Commands',exact:true});if(await command.getAttribute('aria-pressed')!=='true')await command.click();
 await page.getByTestId('sketcher-source-import').setInputFiles({name:'shoe-corner-control.uxml',mimeType:'application/xml',buffer:Buffer.from(toUxmlXml(g))});
 await expect(page.getByTestId('sketcher-view-hud')).toContainText(/nodes \/ .*segments/,{timeout:60000});
 const frame=page.getByTestId('project-frame');await frame.locator('summary').click();await frame.getByRole('button',{name:'Support Mapper',exact:true}).click();
 const panel=page.getByRole('complementary',{name:'Support Mapper'});await panel.getByLabel('Find support mapping row').fill('SHOE');await panel.getByRole('button',{name:/S-01 · SHOE/}).click();
 const area=panel.getByRole('region',{name:'SHOE corner geometry review'});await area.getByLabel('SHOE corner attachment').selectOption('midpoint');
 await area.getByRole('button',{name:'Preview corner attachment'}).click();await expect(area.getByTestId('shoe-corner-receipt')).toContainText('103.553391 mm');await expect(area.getByTestId('shoe-corner-receipt')).toContainText('Preview only');
 await area.getByRole('button',{name:'Apply corner attachment'}).click();await expect(area.getByTestId('shoe-corner-receipt')).toHaveCount(1);await expect(area.getByTestId('shoe-corner-receipt')).toContainText('Applied');
 const result=await page.evaluate(()=>{const t=window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__.getState(),r=t.sourceModel.shoeCornerReviews[0];return {arcCount:r.arcIds.length,anchor:t.nodes[r.anchorNodeId].type,weight:t.segments.find(x=>x.id===r.armId).properties.componentWeight_kg};});
 expect(result).toEqual({arcCount:2,anchor:'anchor',weight:0});
});

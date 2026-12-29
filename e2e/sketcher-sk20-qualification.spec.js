import {test,expect} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {openApp,openSketcher} from './helpers/appNavigation.js';
import {enableE2EMode} from './helpers/sketcherActions.js';
import {chooseSolveMode} from './helpers/solveMode.js';
const c=JSON.parse(readFileSync('tests/fixtures/sk20/independent-control.json','utf8'));
const fixture={version:1,projectFrame:{upAxis:'Z',lengthUnit:'mm'},nodes:{A:{pos:[0,0,0],type:'anchor'},B:{pos:[c.L_m*1000,0,0],type:'free'}},segments:[{id:'P',startNode:'A',endNode:'B',properties:{type:'PIPE',od_mm:c.od_mm,wall_mm:c.wall_mm,material:'A106-B',materialDensity_kg_m3:c.steel_density,fluidDensity_kg_m3:c.fluid_density,insulationThickness_mm:c.insulation_mm,insulationDensity_kg_m3:c.insulation_density,operating:{designTemperature_C:21,designPressure_barg:0}}}],sourceModel:null};
async function boot(page){await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await openApp(page);await page.getByTestId('nav-tab-3d-analysis').click();await chooseSolveMode(page,'FULL');await openSketcher(page);}
async function tray(page){if(await page.getByTestId('sketcher-readiness-toggle').getAttribute('aria-pressed')!=='true')await page.getByTestId('sketcher-readiness-toggle').click();return page.getByTestId('sketch-readiness-tray');}
test('SK20 actual WT01 import, mechanical HOLD and manual Run refusal with saved raw custody',async({page},info)=>{
 test.setTimeout(120000);await boot(page);
 await page.getByTestId('sketcher-source-import').setInputFiles('tests/fixtures/uxml/editor-wt01-c2.uxml');
 await expect(page.getByTestId('sketcher-view-hud')).toContainText('35 nodes / 34 segments');
 await expect(page.getByTestId('sketcher-model-disposition')).toHaveAttribute('data-model-state','HOLD');
 const qa=page.getByTestId('tab-qualification-banner').getByTestId('tab-qualification-sketcher');
 await expect(qa).toContainText('Software QA:');await expect(qa).toHaveAttribute('title',/Not approval of the current model/);
 const t=await tray(page);await expect(t.getByTestId('sketch-model-readiness')).toHaveAttribute('data-model-state','HOLD');await expect(t).toContainText('S-05: declared GUIDE clearance 3 mm');await expect(t).toContainText('S-06: declared spring requires explicit positive rate');
 await info.attach('WT01-source-readiness',{body:await page.screenshot(),contentType:'image/png'});
 await page.getByTestId('sketcher-push-to-3d-simplified').click();
 await expect(page.getByTestId('3d-calc-import-preview')).toBeVisible();
 await expect(page.getByTestId('3d-calc-model-disposition')).toHaveAttribute('data-model-state','HOLD');
 await expect(page.getByTestId('tab-qualification-banner').getByTestId('tab-qualification-3d-analysis')).toContainText('Software QA:');
 // The status must remain visible when result and inspector panes are closed.
 await page.getByTestId('3d-simplified-run').click();
 await expect(page.getByTestId('3d-calc-import-preview')).toBeVisible();
 expect(await page.evaluate(()=>window.useAppStore.getState().activeReportContext??null)).toBeNull();
 const pending=page.waitForEvent('download');await page.getByTestId('3d-simplified-save-project').click();const doc=JSON.parse(readFileSync(await (await pending).path(),'utf8'));
 expect(doc.awaitingReview).toBe(true);expect(doc.importDiagnostics.filter(d=>d.code==='ANALYSIS_SOURCE_MECHANICS_HOLD')).toHaveLength(2);
 expect(doc.model.nodes.U22.rawProperties.sketcherSourceMeta.uxmlSupportRecords[0].rows[1].gap).toBe(3);
 expect(doc.model.nodes.U24.rawProperties.sketcherSourceMeta.uxmlSupportRecords[0].rows[0].stiffness).toBeNull();
 await info.attach('WT01-Calc-held',{body:await page.screenshot(),contentType:'image/png'});
 // Actual project reopen: diagnostic and derived rows removed from a test copy;
 // original archived source remains untouched. Manual run must stay held.
 const altered=structuredClone(doc);
 delete altered.importDiagnostics;delete altered.sourceCriticalHolds;delete altered.sourceCustodyWitness;
 for(const n of Object.values(altered.model.nodes))if(n.rawProperties?.sketcherSourceMeta)delete n.rawProperties.sketcherSourceMeta.uxmlSupportRecords;
 await page.getByTestId('3d-simplified-open-project-input').setInputFiles({name:'WT01-custody-falsifier.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(altered))});
 await expect(page.getByTestId('3d-simplified-project-message')).toContainText('Opened');
 await page.getByTestId('3d-simplified-run').click();
 await expect(page.getByTestId('3d-calc-model-disposition')).toHaveAttribute('data-model-state','HOLD');
 expect(await page.evaluate(()=>window.useAppStore.getState().activeReportContext??null)).toBeNull();
 await info.attach('WT01-archive-custody-held',{body:await page.screenshot(),contentType:'image/png'});
});
test('SK20 positive source-dimension-only nominal cantilever in actual Full Calc, signed SUS equilibrium',async({page},info)=>{
 test.setTimeout(120000);await boot(page);
 await page.getByTestId('sketcher-native-file-input').setInputFiles({name:'sk20-independent-control.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(fixture))});
 await expect(page.getByTestId('sketcher-view-hud')).toContainText('2 nodes / 1 segments');
 await expect(page.getByTestId('sketcher-model-disposition')).toHaveAttribute('data-model-state',/^(INPUT_READY|REVIEW)$/);
 const t=await tray(page);await t.getByRole('button',{name:'Send reviewed input to 3D Calc'}).click();
 await expect.poll(()=>page.evaluate(()=>window.useAppStore.getState().activeReportContext?.result?.supportLoads?.loadCases?.status),{timeout:30000}).toBe('CALCULATED');
 await expect(page.getByTestId('3d-calc-model-disposition')).toHaveAttribute('data-model-state',/^(CALCULATED|REVIEW)$/);
 await expect(page.getByTestId('3d-calc-model-disposition')).not.toContainText(/qualified|passed/i);
 const sus=await page.evaluate(()=>window.useAppStore.getState().activeReportContext.result.supportLoads.loadCases.cases.find(c=>c.id==='SUS'));
 const r=sus.rows.find(x=>x.nodeId==='A');expect(Math.abs(r.F_N.Z-c.reaction_z_N)/c.reaction_z_N).toBeLessThan(c.reaction_rel_tol);
 expect(Math.abs(r.M_Nm.Y-c.reaction_y_Nm)/Math.abs(c.reaction_y_Nm)).toBeLessThan(c.reaction_rel_tol);
 for(const v of [r.F_N.X,r.F_N.Y,r.M_Nm.X,r.M_Nm.Z])expect(Math.abs(v)).toBeLessThan(.00001);
 await info.attach('positive-independent-SUS',{body:await page.screenshot(),contentType:'image/png'});
 console.log('SK20_BROWSER_CONTROL '+JSON.stringify({r,expected:c,d:sus.nodeDisplacements.B}));
});

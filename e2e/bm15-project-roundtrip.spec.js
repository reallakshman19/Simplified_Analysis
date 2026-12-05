import {test,expect} from '@playwright/test';
import {readFileSync} from 'node:fs';
const segmentId="BM02-S01";
async function exportReport(page,format='JSON'){const event=page.waitForEvent('download');await page.getByRole('button',{name:'Export '+format+' report',exact:true}).click();const d=await event;return readFileSync(await d.path(),'utf8');}
async function editMass(page,mass){const detail=page.getByText('Native component and restraint properties',{exact:true});if(!(await page.getByLabel('Frame component',{exact:true}).isVisible()))await detail.click();await page.getByLabel('Frame component',{exact:true}).selectOption(segmentId);await page.getByLabel('Frame Metal/component mass (kg)',{exact:true}).fill(String(mass));}
async function calculate(page){await page.getByTestId('calculate-integrated-project').click();await expect(page.getByTestId('integrated-result-freshness')).toContainText('CURRENT');return JSON.parse(await exportReport(page));}
test('BM15 native edited integrated project save/reopen/recalculate and historical export',async({page,browser},testInfo)=>{
 await page.goto('/Simplified_Analysis/');page.on('dialog',d=>d.accept());
 await page.getByTestId('load-engineering-sample').click();await page.getByLabel('Engineering sample',{exact:true}).selectOption('BM-15');await page.getByTestId('sample-bm15-load').click();
 await expect(page.getByTestId('sample-validation-summary')).toContainText('2892/2892');await page.getByLabel('Close sample panel').click();
 await page.getByTestId('nav-tab-simpAnalysis').click();await page.getByTestId('pipe-solver-subtab-spatial-frame').click();await editMass(page,123);
 const a=await calculate(page);expect(a.input.geometry.segments.find(s=>s.id===segmentId).meta.massKg).toBe(123);expect(a.input.calculationProvenance.freshness).toBe('CURRENT');expect(a.result.frame.totalMassKg).toBeGreaterThan(0);
 const download=page.waitForEvent('download');await page.getByTestId('pipe-solver-save-project').click();const saved=await download,path=testInfo.outputPath('bm15-project.json');await saved.saveAs(path);
 const context=await browser.newContext();try{const p=await context.newPage();await p.goto('/Simplified_Analysis/');await p.getByTestId('nav-tab-simpAnalysis').click();await p.getByTestId('pipe-solver-open-project-input').setInputFiles(path);await p.getByTestId('pipe-solver-subtab-spatial-frame').click();const b=await calculate(p);
 expect(b.input.geometry.segments.find(s=>s.id===segmentId).meta.massKg).toBe(123);expect(b.result.frame.totalMassKg).toBeCloseTo(a.result.frame.totalMassKg,7);
 for(const [id,n] of Object.entries(a.result.frame.nodeResults)){const q=b.result.frame.nodeResults[id];expect(q).toBeDefined();n.displacement.forEach((v,i)=>expect(q.displacement[i]).toBeCloseTo(v,7));n.reaction.forEach((v,i)=>expect(q.reaction[i]).toBeCloseTo(v,3));}
 await editMass(p,124);await expect(p.getByTestId('integrated-result-freshness')).toContainText('HISTORICAL');const old=JSON.parse(await exportReport(p));expect(old.input.calculationProvenance.freshness).toBe('HISTORICAL');expect(old.input.geometry.segments.find(s=>s.id===segmentId).meta.massKg).toBe(123);expect(await exportReport(p,'CSV')).toContain('HISTORICAL');expect(await exportReport(p,'MD')).toContain('HISTORICAL');const c=await calculate(p);expect(c.result.frame.totalMassKg).toBeCloseTo(b.result.frame.totalMassKg+1,7);
 }finally{await context.close();}
});

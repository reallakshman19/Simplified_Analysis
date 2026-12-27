import fs from 'node:fs';
import {test,expect} from '@playwright/test';
import {openApp,openSketcher} from './helpers/appNavigation.js';
import {enableE2EMode} from './helpers/sketcherActions.js';
import {chooseSolveMode} from './helpers/solveMode.js';
const p={type:'PIPE',od_mm:114.3,wall_mm:6.02,material:'A106-B',bore:100,operating:{designTemperature_C:100,designPressure_barg:1}};
const fixture={version:1,projectFrame:{upAxis:'Z',lengthUnit:'mm'},nodes:{A:{pos:[0,0,0],type:'anchor'},B:{pos:[3000,0,0],type:'free'},C:{pos:[3000,3000,0],type:'anchor'}},segments:[{id:'P',startNode:'A',endNode:'B',properties:p},{id:'Q',startNode:'B',endNode:'C',properties:p}],sourceModel:null};
const graph=page=>page.evaluate(()=>window.__SKETCHER_RESULT_GRAPHICS__?.()??[]);
const pipeColors=page=>page.evaluate(()=>window.__SKETCHER_PIPE_COLORS__?.()??{});
const expectedColor=r=>r==null?'#64748b':r>1?'#ef4444':r>=.95?'#fb923c':r>=.8?'#facc15':r>=.5?'#14b8a6':'#60a5fa';
const fmt=n=>Number.isFinite(n)?Number(n.toPrecision(5)).toString():'unknown';
test('actual Full Calc → case-specific Sketcher stress, signed reaction/action arrows, nodal chords, stale refusal',async({page},info)=>{
 test.setTimeout(120000);
 await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await openApp(page);
 await page.getByTestId('nav-tab-3d-analysis').click();await chooseSolveMode(page,'FULL');
 await openSketcher(page);await page.getByTestId('sketcher-native-file-input').setInputFiles({name:'sk17.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(fixture))});
 await expect(page.getByTestId('sketcher-view-hud')).toContainText('3 nodes / 2 segments');
 await page.getByTestId('sketcher-readiness-toggle').click();let tray=page.getByTestId('sketch-readiness-tray');
 await tray.getByRole('button',{name:'Send reviewed input to 3D Calc'}).click();await expect(page.getByTestId('3d-simplified-analysis-tab')).toBeVisible();
 await expect.poll(()=>page.evaluate(()=>window.useAppStore.getState().activeReportContext?.result?.supportLoads?.loadCases?.status),{timeout:30000}).toBe('CALCULATED');
 let cases=await page.evaluate(()=>window.useAppStore.getState().activeReportContext.result.supportLoads.loadCases);
 await page.getByTestId('nav-tab-sketcher').click();if(await page.getByTestId('sketcher-readiness-toggle').getAttribute('aria-pressed')!=='true')await page.getByTestId('sketcher-readiness-toggle').click();
 tray=page.getByTestId('sketch-readiness-tray');await tray.getByRole('button',{name:/Mapped results/}).click();await tray.getByLabel('Canvas method-result labels').check();
 const mode=tray.getByLabel('Sketch result type'),pick=tray.getByLabel('Sketch result case');
 await mode.selectOption('stress');await expect(tray).toContainText('CURRENT_CASE_RESULTS');await pick.selectOption('EXP');
 let row=tray.locator('[data-testid="sketch-mapped-result-row"][data-result-id="P"]');
 let expected=cases.code.find(c=>c.id==='EXP').rows.find(r=>r.segmentId==='P');
 await expect(row).toHaveAttribute('data-result-case','EXP');expect(expected.ratio).toBeNull();await expect(row).toContainText('Ratio unavailable');
 await expect.poll(async()=> (await graph(page))[0]?.positions.length).toBe(12);
 await expect.poll(async()=> (await pipeColors(page)).P).toBe('#64748b');
 await info.attach('EXP-no-allowable-source-grey',{body:await page.screenshot(),contentType:'image/png'});
 // A test-only explicit source, as in the existing Calc qualification tests.
 // A changed Calc-only basis must not display through the previous handoff.
 await page.getByTestId('nav-tab-3d-analysis').click();await page.getByRole('button',{name:'Params',exact:true}).click();
 await page.getByTestId('3d-simplified-code-source').fill('Test basis [SIMULATED]');
 await expect(page.getByTestId('3d-simplified-code-status')).toContainText('Code ratios are on');
 await expect.poll(()=>page.evaluate(()=>window.useAppStore.getState().activeReportContext?.result?.supportLoads?.loadCases?.code?.find(c=>c.id==='EXP')?.rows.find(r=>r.segmentId==='P')?.ratio),{timeout:30000}).toBeGreaterThan(0);
 await page.getByTestId('nav-tab-sketcher').click();if(await page.getByTestId('sketcher-readiness-toggle').getAttribute('aria-pressed')!=='true')await page.getByTestId('sketcher-readiness-toggle').click();
 tray=page.getByTestId('sketch-readiness-tray');await tray.getByRole('button',{name:/Mapped results/}).click();await tray.getByLabel('Sketch result type').selectOption('stress');
 await expect(tray).toContainText(/CALC_ONLY_INPUT_CHANGED|STALE_OR_HELD/);
 await tray.getByRole('button',{name:'Send reviewed input to 3D Calc'}).click();
 await expect.poll(()=>page.evaluate(()=>window.useAppStore.getState().activeReportContext?.result?.supportLoads?.loadCases?.code?.find(c=>c.id==='EXP')?.rows.find(r=>r.segmentId==='P')?.ratio),{timeout:30000}).toBeGreaterThan(0);
 cases=await page.evaluate(()=>window.useAppStore.getState().activeReportContext.result.supportLoads.loadCases);
 await page.getByTestId('nav-tab-sketcher').click();if(await page.getByTestId('sketcher-readiness-toggle').getAttribute('aria-pressed')!=='true')await page.getByTestId('sketcher-readiness-toggle').click();
 tray=page.getByTestId('sketch-readiness-tray');await tray.getByRole('button',{name:/Mapped results/}).click();await tray.getByLabel('Canvas method-result labels').check();
 await mode.selectOption('stress');await pick.selectOption('EXP');row=tray.locator('[data-testid="sketch-mapped-result-row"][data-result-id="P"]');
 expected=cases.code.find(c=>c.id==='EXP').rows.find(r=>r.segmentId==='P');expect(expected.ratio).toBeGreaterThan(0);
 await expect(row).toHaveAttribute('data-result-case','EXP');await expect(row).toContainText('Ratio '+fmt(expected.ratio));await expect(row).toContainText(fmt(expected.position_mm)+' mm');
 await row.getByRole('button',{name:'P',exact:true}).click();await expect.poll(()=>page.evaluate(()=>window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__.getState().selectedSegmentId)).toBe('P');
 await expect.poll(async()=> (await graph(page))[0]?.positions.length).toBe(12);await expect.poll(async()=> (await pipeColors(page)).P).toBe(expectedColor(expected.ratio));await info.attach('EXP-overlay',{body:await page.screenshot(),contentType:'image/png'});
 await mode.selectOption('support');await pick.selectOption('OPE');await tray.getByLabel('Sketch support convention').selectOption('reaction');const a=tray.locator('[data-testid="sketch-mapped-result-row"][data-result-id="A"]');
 const raw=cases.cases.find(c=>c.id==='OPE').rows.find(r=>r.nodeId==='A'),vals=Object.values(raw.F_N);
 await expect(a).toContainText('F XYZ ('+vals.map(fmt).join(', ')+') N');await expect.poll(async()=> (await graph(page))[0]?.mode).toBe('support');
 const reaction=(await graph(page))[0];await tray.getByLabel('Sketch support convention').selectOption('action');
 await expect(a).toContainText('F XYZ ('+vals.map(v=>fmt(-v)).join(', ')+') N');
 await expect.poll(async()=> (await graph(page))[0]?.positions.join(',')).not.toBe(reaction.positions.join(','));
 const action=(await graph(page))[0];for(let i=0;i<3;i++)expect(action.positions[3+i]-action.positions[i]).toBeCloseTo(-(reaction.positions[3+i]-reaction.positions[i]),2);
 await info.attach('OPE-load-on-support',{body:await page.screenshot(),contentType:'image/png'});
 // Actual current-view vector export of the same committed signed action lines.
 const commands=page.getByRole('button',{name:'Commands',exact:true});if(await commands.getAttribute('aria-pressed')!=='true')await commands.click();
 await page.getByTestId('sketcher-fit-all').click();const svgPanel=page.getByTestId('iso02-vector-svg');await svgPanel.locator('summary').click();await svgPanel.getByLabel('SVG view mode').selectOption('current');await svgPanel.getByLabel('Include current committed result lines').check();
 const svgDownload=page.waitForEvent('download');await svgPanel.getByRole('button',{name:'Download SVG'}).click();const svg=fs.readFileSync(await (await svgDownload).path(),'utf8');
 const exported=await page.evaluate(xml=>JSON.parse(new DOMParser().parseFromString(xml,'image/svg+xml').querySelector('metadata').textContent),svg);
 expect(exported.overlay.status).toBe('CURRENT_CASE_RESULTS');expect(exported.overlay.convention).toBe('action');const rendered=(await graph(page))[0],total=rendered.positions.length/6;expect(exported.overlay.totalLines).toBe(total);expect(total).toBe(6);
 // Independently clip the actual rendered WebGL line coordinates using the
 // exported live camera matrix, not a fitted drawing or a fixed line count.
 const transform=p=>[0,1,2,3].map(i=>[...p,1].reduce((sum,x,j)=>sum+x*exported.camera.matrix[j*4+i],0));
 const half=v=>[v[3]+v[0],v[3]-v[0],v[3]+v[1],v[3]-v[1],v[3]+v[2],v[3]-v[2],v[3]-1e-10];
 let visible=0;for(let i=0;i<rendered.positions.length;i+=6){const a=half(transform(rendered.positions.slice(i,i+3).map((x,j)=>x+rendered.origin[j]))),b=half(transform(rendered.positions.slice(i+3,i+6).map((x,j)=>x+rendered.origin[j])));let lo=0,hi=1,ok=true;for(let j=0;j<a.length;j++){if(a[j]<0&&b[j]<0){ok=false;break;}if(a[j]<0)lo=Math.max(lo,a[j]/(a[j]-b[j]));else if(b[j]<0)hi=Math.min(hi,a[j]/(a[j]-b[j]));}if(ok&&lo<=hi)visible++;}
 expect(exported.overlay.lines).toBe(visible);expect(exported.overlay.lines).toBeGreaterThan(0);expect(exported.overlay.clippedLines).toBe(total-visible);await svgPanel.locator('summary').click();

 await mode.selectOption('movement');await pick.selectOption('OPE');const b=tray.locator('[data-testid="sketch-mapped-result-row"][data-result-id="B"]');
 const d=cases.cases.find(c=>c.id==='OPE').nodeDisplacements.B;await expect(b).toContainText('XYZ ('+[d.dx_mm,d.dy_mm,d.dz_mm].map(fmt).join(', ')+') mm');
 await tray.getByLabel('Sketch movement scale').selectOption('100');await expect.poll(async()=> (await graph(page))[0]?.mode).toBe('movement');
 await expect(tray).toContainText('Displayed ×100');await b.getByRole('button',{name:'B',exact:true}).click();await expect.poll(async()=>{const g=(await graph(page))[0];return g?.positions[3];}).toBeCloseTo(3000+100*d.dx_mm,2);await info.attach('OPE-displacement-chords',{body:await page.screenshot(),contentType:'image/png'});
 await pick.selectOption('OCC');await expect(tray).toContainText('CASE_UNAVAILABLE');await expect.poll(()=>graph(page)).toEqual([]);
 await pick.selectOption('OPE');await page.getByLabel('Node X coordinate mm').fill('3100');await page.getByRole('button',{name:'Apply XYZ'}).click();await expect(tray).toContainText('STALE_OR_HELD');await expect.poll(()=>graph(page)).toEqual([]);
});

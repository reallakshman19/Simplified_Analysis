import {test,expect} from '@playwright/test';import {openApp,openSketcher} from './helpers/appNavigation.js';import {enableE2EMode} from './helpers/sketcherActions.js';
test('ISO05C actual legacy source rigid import and held Calc handoff',async({page})=>{
 test.setTimeout(120000);await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await openApp(page);await openSketcher(page);
 const command=page.getByRole('button',{name:'Commands',exact:true});if(await command.getAttribute('aria-pressed')!=='true')await command.click();await page.getByTestId('sketcher-source-import').setInputFiles('tests/fixtures/uxml/cii-rigid-source-control.uxml');await expect(page.getByTestId('sketcher-view-hud')).toContainText('3 nodes / 2 segments',{timeout:30000});
 await page.getByTestId('sketcher-engineering-table-toggle').click();await page.getByTestId('engineering-row-body').getByRole('button',{name:'body',exact:true}).click();await expect(page.getByTestId('cii-rigid-witness')).toContainText('13.256311 kg');await expect(page.getByTestId('sketcher-model-disposition')).toHaveAttribute('data-model-state','HOLD');
 await page.getByTestId('sketcher-push-to-3d-simplified').click();await expect(page.getByTestId('3d-calc-model-disposition')).toHaveAttribute('data-model-state','HOLD');await expect(page.getByTestId('3d-calc-import-preview')).toBeVisible();
});

test('CII14 blocked review preserves explicit station route and short unknown rigid geometry without unblocking Calc',async({page})=>{
 test.setTimeout(120000);await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await openApp(page);await openSketcher(page);
 const edit=page.getByTestId('sketcher-mode-edit');if(await edit.getAttribute('aria-pressed')!=='true')await edit.click();
 const command=page.getByRole('button',{name:'Commands',exact:true});if(await command.getAttribute('aria-pressed')!=='true')await command.click();await page.getByTestId('sketcher-source-import').setInputFiles('tests/fixtures/uxml/cii14-geometry-review-control.uxml');
 await expect(page.getByTestId('sketcher-view-hud')).toContainText('6 nodes / 4 segments',{timeout:30000});await expect(page.getByTestId('sketcher-model-disposition')).toHaveAttribute('data-model-state','HOLD');
 await page.getByTestId('sketcher-push-to-3d-simplified').click();await expect(page.getByTestId('3d-calc-model-disposition')).toHaveAttribute('data-model-state','HOLD');await expect(page.getByTestId('3d-calc-import-preview')).toBeVisible();
 expect(await page.evaluate(()=>window.useAppStore.getState().activeReportContext??null)).toBeNull();
});

test('CII14 UI detects same-station coordinate conflict and focuses source anchors without any repair',async({page})=>{
 test.setTimeout(120000);await page.setViewportSize({width:1440,height:900});await openApp(page);await openSketcher(page);
 const command=page.getByRole('button',{name:'Commands',exact:true});if(await command.getAttribute('aria-pressed')!=='true')await command.click();
 await page.getByTestId('sketcher-source-import').setInputFiles('tests/fixtures/uxml/cii14-station-conflict-control.uxml');
 await expect(page.getByTestId('sketcher-view-hud')).toContainText('7 nodes / 4 segments',{timeout:30000});
 await page.getByTestId('sketcher-readiness-toggle').click();
 await page.getByLabel('Filter readiness rows').fill('CII14_STATION_COORDINATE_CONFLICT');
 const row=page.getByTestId('sketch-readiness-tray').getByText('CII14_STATION_COORDINATE_CONFLICT',{exact:false});
 await expect(row).toContainText('0.0100000 mm apart');
 await page.getByTestId('sketch-readiness-tray').getByRole('button',{name:'Sketcher TopoFix',exact:true}).click();
 const inventory=page.getByTestId('topofix-inventory');await expect(inventory).toContainText('Station 20');
 await expect(inventory).toContainText('P1:EP2 / R1:EP1');
 await inventory.getByRole('button',{name:'Focus',exact:true}).click();
 await expect(page.getByTestId('sketcher-view-hud')).toContainText('7 nodes / 4 segments');
 await expect(page.getByTestId('sketcher-model-disposition')).toHaveAttribute('data-model-state','HOLD');
});

test('EF02 user-visible source conflict is carried to Calc Error Check with review guidance',async({page})=>{
 test.setTimeout(120000);await page.setViewportSize({width:1440,height:900});await openApp(page);await openSketcher(page);
 const command=page.getByRole('button',{name:'Commands',exact:true});if(await command.getAttribute('aria-pressed')!=='true')await command.click();
 await page.getByTestId('sketcher-source-import').setInputFiles('tests/fixtures/uxml/cii14-station-conflict-control.uxml');
 await expect(page.getByTestId('sketcher-view-hud')).toContainText('7 nodes / 4 segments',{timeout:30000});
 await page.getByTestId('sketcher-push-to-3d-simplified').click();
 await expect(page.getByTestId('3d-calc-model-disposition')).toHaveAttribute('data-model-state','HOLD');
 await page.getByRole('button',{name:'Error Check',exact:true}).click();
 const group=page.getByTestId('3d-calc-error-group-CII14_STATION_COORDINATE_CONFLICT');
 await expect(group).toBeVisible();await group.getByRole('button',{name:/Distinct source station coordinates/}).click();
 await expect(group.getByTestId('issue-repair-guidance')).toContainText('GRAPHICAL REVIEW');
 await expect(group).toContainText('0.0100000 mm apart');
});

test('EF04 source fitting reviewed through visible per-record preview and apply, Undo retains original source HOLD',async({page},info)=>{
 test.setTimeout(120000);await page.setViewportSize({width:1440,height:900});await openApp(page);await openSketcher(page);
 const edit=page.getByTestId('sketcher-mode-edit');if(await edit.getAttribute('aria-pressed')!=='true')await edit.click();
 const command=page.getByRole('button',{name:'Commands',exact:true});if(await command.getAttribute('aria-pressed')!=='true')await command.click();
 await page.getByTestId('sketcher-source-import').setInputFiles('tests/fixtures/uxml/cii14-fitting-review-control.uxml');
 await expect(page.getByTestId('sketcher-view-hud')).toContainText('3 nodes / 2 segments',{timeout:30000});
 await page.getByTestId('sketcher-readiness-toggle').click();await page.getByLabel('Filter readiness rows').fill('CII14_FITTING_REVIEW_REQUIRED');
 await page.getByTestId('sketch-readiness-tray').getByRole('button',{name:'Sketcher source fitting review',exact:true}).click();
 const panel=page.getByTestId('cii14-fitting-review');await expect(panel.getByLabel('Source fitting record')).toHaveValue('SyntheticBend');
 await panel.getByRole('button',{name:'Preview selected fitting'}).click();
 await expect(panel.getByTestId('cii14-fitting-preview')).toContainText('300.000000 → 200.000000 mm');
 await expect(panel.getByRole('img',{name:'Original corner and proposed circular elbow'})).toBeVisible();
 await expect(page.getByTestId('sketcher-view-hud')).toContainText('3 nodes / 2 segments');
 await info.attach('fitting-review-preview',{body:await page.screenshot(),contentType:'image/png'});
 await panel.getByRole('button',{name:'Cancel fitting preview'}).click();await expect(panel.getByTestId('cii14-fitting-preview')).toHaveCount(0);
 await panel.getByRole('button',{name:'Preview selected fitting'}).click();await panel.getByRole('button',{name:'Apply selected fitting'}).click();
 await expect(page.getByTestId('sketcher-view-hud')).toContainText('4 nodes / 3 segments');await expect(page.getByTestId('sketcher-model-disposition')).toHaveAttribute('data-model-state','HOLD');
 await page.getByRole('button',{name:'Undo edit',exact:true}).click();await expect(page.getByTestId('sketcher-view-hud')).toContainText('3 nodes / 2 segments');await expect(page.getByTestId('sketcher-model-disposition')).toHaveAttribute('data-model-state','HOLD');
});

test('EF05 source support issue opens the exact mapper record and displays original law without edits',async({page},info)=>{
 test.setTimeout(120000);await page.setViewportSize({width:1440,height:900});await openApp(page);await openSketcher(page);
 const edit=page.getByTestId('sketcher-mode-edit');if(await edit.getAttribute('aria-pressed')!=='true')await edit.click();
 const command=page.getByRole('button',{name:'Commands',exact:true});if(await command.getAttribute('aria-pressed')!=='true')await command.click();
 await page.getByTestId('sketcher-source-import').setInputFiles('tests/fixtures/uxml/cii14-geometry-review-control.uxml');
 await expect(page.getByTestId('sketcher-view-hud')).toContainText('6 nodes / 4 segments',{timeout:30000});
 await page.getByTestId('sketcher-readiness-toggle').click();await page.getByLabel('Filter readiness rows').fill('CII14_SUPPORT_REVIEW_REQUIRED');
 await page.getByTestId('sketch-readiness-tray').getByRole('button',{name:'Sketcher Support Mapper',exact:true}).click();
 const mapper=page.getByRole('complementary',{name:'Support Mapper'});await expect(mapper.getByLabel('Find support mapping row')).toHaveValue('SUP');
 await mapper.getByRole('button',{name:/row 1 · Rest/}).click();const witness=mapper.getByTestId('cii14-support-source-witness');
 await expect(witness).toContainText('Original signed direction: Z');await expect(witness).toContainText('Original gap: 2 · friction: 0.3 · stiffness: Missing · preload: Missing');await expect(mapper.getByTestId('cii14-support-review-hold')).toContainText('BLOCKED');
 await info.attach('source-support-witness',{body:await page.screenshot(),contentType:'image/png'});
 await mapper.getByRole('button',{name:'Close Support Mapper'}).click();await expect(page.getByTestId('sketcher-view-hud')).toContainText('6 nodes / 4 segments');await expect(page.getByTestId('sketcher-model-disposition')).toHaveAttribute('data-model-state','HOLD');
});

test('EF11 selected converter rest gap preview, cancel, apply, and Undo preserve original gap and HOLD',async({page})=>{
 test.setTimeout(120000);await page.setViewportSize({width:1440,height:900});await openApp(page);await openSketcher(page);
 const edit=page.getByTestId('sketcher-mode-edit');if(await edit.getAttribute('aria-pressed')!=='true')await edit.click();const cmd=page.getByRole('button',{name:'Commands',exact:true});if(await cmd.getAttribute('aria-pressed')!=='true')await cmd.click();
 await page.getByTestId('sketcher-source-import').setInputFiles('tests/fixtures/uxml/cii14-contact-gap-review-control.uxml');await expect(page.getByTestId('sketcher-view-hud')).toContainText('6 nodes / 4 segments',{timeout:30000});
 await page.getByTestId('project-frame').locator('summary').click();await page.getByRole('button',{name:'Support Mapper',exact:true}).click();const mapper=page.getByRole('complementary',{name:'Support Mapper'});
 await mapper.getByLabel('Filter contact gaps').selectOption('converter');await mapper.getByRole('button',{name:/SUP · row 1 · Rest/}).click();const witness=mapper.getByTestId('cii14-contact-gap-witness');await expect(witness).toContainText('Original engineering gap: Missing');await expect(witness).toContainText('Converter declared lower gap: 0');await expect(witness).toContainText('Current working gap: Missing');await expect(mapper.getByRole('button',{name:'Accept source mapping'})).toBeDisabled();
 await mapper.getByRole('button',{name:'Select eligible filtered converter gaps'}).click();await mapper.getByRole('button',{name:'Preview selected converter gaps (1)'}).click();const preview=mapper.getByTestId('cii14-gap-batch-preview');await expect(preview).toContainText('original Missing → proposed 0 mm · μ 0.3');await mapper.getByRole('button',{name:'Cancel gap preview'}).click();await expect(mapper.getByLabel('Support review totals')).toContainText('0 assignment decisions');
 await mapper.getByRole('button',{name:'Preview selected converter gaps (1)'}).click();await mapper.getByRole('button',{name:'Apply selected converter gap decisions'}).click();await expect(mapper.getByLabel('Support review totals')).toContainText('1 assignment decisions');await expect(witness).toContainText('Original engineering gap: Missing');await expect(mapper.getByTestId('cii14-support-review-hold')).toContainText('BLOCKED');
 await mapper.getByRole('button',{name:'Close Support Mapper'}).click();await page.getByRole('button',{name:'Undo edit',exact:true}).click();await page.getByTestId('project-frame').locator('summary').click();await page.getByRole('button',{name:'Support Mapper',exact:true}).click();await expect(mapper.getByLabel('Support review totals')).toContainText('0 assignment decisions');await expect(page.getByTestId('sketcher-model-disposition')).toHaveAttribute('data-model-state','HOLD');
});

test('EF12 long Support Mapper list remains pointer-accessible and exact rigid junction remains held',async({page},info)=>{
 test.setTimeout(120000);await page.setViewportSize({width:1440,height:900});await openApp(page);await openSketcher(page);
 const edit=page.getByTestId('sketcher-mode-edit');if(await edit.getAttribute('aria-pressed')!=='true')await edit.click();const cmd=page.getByRole('button',{name:'Commands',exact:true});if(await cmd.getAttribute('aria-pressed')!=='true')await cmd.click();
 await page.getByTestId('sketcher-source-import').setInputFiles('tests/fixtures/uxml/cii14-host-review-control.uxml');await expect(page.getByTestId('sketcher-view-hud')).toContainText('6 nodes / 4 segments',{timeout:30000});
 await page.getByTestId('project-frame').locator('summary').click();await page.getByRole('button',{name:'Support Mapper',exact:true}).click();
 const mapper=page.getByRole('complementary',{name:'Support Mapper'});await mapper.getByLabel('Filter contact gaps').selectOption('positive');
 await mapper.getByRole('button',{name:/SUP · row 1 · Rest/}).click();
 const witness=mapper.getByTestId('cii14-blocked-host-witness');await expect(witness).toContainText('Rigid joint');await expect(witness).toContainText('Live incident members (2)');await expect(witness).toContainText('R1:SEG · RIGID_AXIS');await expect(witness).toContainText('P2:SEG · RIGID_AXIS');await expect(witness).toContainText('EXPLICIT_ENGINEERING');await expect(mapper.getByRole('button',{name:'Accept source mapping'})).toBeDisabled();
 const r1=mapper.getByRole('button',{name:/Review01 · row 1 · Rest/});const r2=mapper.getByRole('button',{name:/Review02 · row 1 · Rest/});
 // Genuine mouse pointer clicks, not force or dispatchEvent, with selected
 // evidence open and the list constrained to the scrollable panel.
 await r1.click();await expect(r1).toHaveAttribute('aria-pressed','true');
 await r2.click();await expect(r2).toHaveAttribute('aria-pressed','true');
 await page.setViewportSize({width:1280,height:720});await r1.click();await expect(r1).toHaveAttribute('aria-pressed','true');
 await mapper.getByRole('button',{name:/SUP · row 1 · Rest/}).click();await expect(witness).toContainText('No restraint transfer or solve release');
 await expect(mapper.getByLabel('Support review totals')).toContainText('0 assignment decisions');await expect(mapper.getByTestId('cii14-support-review-hold')).toContainText('BLOCKED');
 await info.attach('held-rigid-host-review',{body:await page.screenshot(),contentType:'image/png'});
});

test('EF14 sloped source vector witness and separate fixed contact benchmarks preserve current source HOLD',async({page},info)=>{
 test.setTimeout(180000);await page.setViewportSize({width:1440,height:900});await openApp(page);await openSketcher(page);
 const edit=page.getByTestId('sketcher-mode-edit');if(await edit.getAttribute('aria-pressed')!=='true')await edit.click();const cmd=page.getByRole('button',{name:'Commands',exact:true});if(await cmd.getAttribute('aria-pressed')!=='true')await cmd.click();
 await page.getByTestId('sketcher-source-import').setInputFiles('tests/fixtures/uxml/cii14-compound-vector-control.uxml');await expect(page.getByTestId('sketcher-view-hud')).toContainText('6 nodes / 4 segments',{timeout:30000});
 await page.getByTestId('project-frame').locator('summary').click();await page.getByRole('button',{name:'Support Mapper',exact:true}).click();
 const m=page.getByRole('complementary',{name:'Support Mapper'}),w=m.getByTestId('cii14-compound-side-witness');
 await m.getByRole('button',{name:/SUP · row 2 · Guide/}).click();await expect(w).toContainText('no blank-to-zero assignment');await expect(w).toContainText('Original explicit carrier: P2:SEG');await expect(m.getByRole('button',{name:'Accept source mapping'})).toBeDisabled();
 await m.getByRole('button',{name:/SUP · row 3 · Line stop/}).click();await expect(w).toContainText('0.00499994');await expect(w).toContainText('outside native cardinal support mapping');await expect(m.getByRole('button',{name:'Accept source mapping'})).toBeDisabled();
 await expect(m.getByLabel('Support review totals')).toContainText('0 assignment decisions');await info.attach('held-vector-source',{body:await page.screenshot(),contentType:'image/png'});
 await m.getByRole('button',{name:'Close Support Mapper'}).click();await page.getByTestId('sketcher-push-to-3d-simplified').click();await expect(page.getByTestId('3d-calc-model-disposition')).toHaveAttribute('data-model-state','HOLD');
 await page.getByRole('button',{name:'Contact diagnostic',exact:true}).click();const d=page.getByTestId('pts-compound-reference');await d.locator('summary').click();const sel=d.getByLabel('Compound reference case'),out=d.getByTestId('pts-compound-reference-result');
 for(const [id,status,phrase] of [['SLOPE_005_Z_SLIP','REFERENCE_VERIFIED','94 signed independent comparisons'],['RIGID_JOINT_Z_SLIP','REFERENCE_VERIFIED','R1 · rigid cut force'],['SLOPE_025_Z_REVERSE','NOT_QUALIFIED','Rejected physical values withheld'],['LOCKED_COMPOUND','NOT_QUALIFIED','not uniquely determined']]){
  await sel.selectOption(id);await d.getByRole('button',{name:'Run fixed compound reference'}).click();await expect(out).toContainText(status,{timeout:30000});await expect(out).toContainText(phrase);
  await expect(page.getByTestId('3d-calc-model-disposition')).toHaveAttribute('data-model-state','HOLD');
 }
 await info.attach('nonunique-reference-held',{body:await page.screenshot(),contentType:'image/png'});
});

test('EF15 verify embedded original CII native numeric zero and locate omitted restraint without assigning it',async({page},info)=>{
 test.setTimeout(180000);await page.setViewportSize({width:1440,height:900});await openApp(page);await openSketcher(page);
 const edit=page.getByTestId('sketcher-mode-edit');if(await edit.getAttribute('aria-pressed')!=='true')await edit.click();const cmd=page.getByRole('button',{name:'Commands',exact:true});if(await cmd.getAttribute('aria-pressed')!=='true')await cmd.click();
 await page.getByTestId('sketcher-source-import').setInputFiles('tests/fixtures/uxml/cii14-native-evidence-control.uxml');await expect(page.getByTestId('sketcher-view-hud')).toContainText('6 nodes / 4 segments',{timeout:30000});
 await page.getByTestId('project-frame').locator('summary').click();await page.getByRole('button',{name:'Support Mapper',exact:true}).click();const m=page.getByRole('complementary',{name:'Support Mapper'});
 await m.getByRole('button',{name:/SUP · row 2 · Guide/}).click();const native=m.getByTestId('cii14-native-support-evidence');
 await native.getByRole('button',{name:'Verify embedded CII restraints'}).click();await expect(native).toContainText('3/3 exact positive REST / compound side native matches');await expect(native.getByTestId('cii14-native-selected-match')).toContainText('Recorded gap 0 mm');
 await expect(m.getByRole('button',{name:'Accept source mapping'})).toBeDisabled();await expect(m.getByLabel('Support review totals')).toContainText('0 assignment decisions');
 await m.getByRole('button',{name:'Close Support Mapper'}).click();await page.getByTestId('sketcher-readiness-toggle').click();await page.getByLabel('Filter readiness rows').fill('Synthetic omitted raw type');
 await page.getByTestId('sketch-readiness-tray').getByRole('button',{name:'Sketcher source review'}).click();
 const review=page.getByTestId('cii14-original-issue-review');await expect(review.getByTestId('cii14-original-issue-detail')).toContainText('Synthetic omitted raw type');
 await review.getByRole('button',{name:'Focus exact source evidence'}).click();await review.getByRole('button',{name:'Verify embedded CII restraints'}).click();await expect(review.getByTestId('cii14-original-native-status')).toContainText('1 native records match exact station/type/CNode');
 await expect(review.getByTestId('cii14-native-slot')).toContainText('Raw fields 3 / 4 / 5: 100 / 12 / 500');
 await expect(review.getByTestId('cii14-native-slot')).toContainText('Do not interpret field 5 as friction');
 await expect(page.getByTestId('sketcher-model-disposition')).toHaveAttribute('data-model-state','HOLD');
 await info.attach('omitted-source-native-review',{body:await page.screenshot(),contentType:'image/png'});
});

test('EF16 native bilinear, hanger design request and signed vectors are visible without source release',async({page})=>{
 test.setTimeout(180000);await page.setViewportSize({width:1440,height:900});await openApp(page);await openSketcher(page);
 const {auxiliaryEnvelope}=await import('../tests/fixtures/uxml/cii14-native-auxiliary-control.mjs');
 const cmd=page.getByRole('button',{name:'Commands',exact:true});if(await cmd.getAttribute('aria-pressed')!=='true')await cmd.click();
 await page.getByTestId('sketcher-source-import').setInputFiles({name:'native-aux-review.uxml',mimeType:'text/xml',buffer:Buffer.from(await auxiliaryEnvelope())});
 const review=page.getByTestId('cii14-original-issue-review');if(!await review.isVisible())await page.getByTestId('sketcher-model-explorer').click();
 await review.locator('summary').click();await review.getByRole('button',{name:'Verify embedded CII restraints'}).click();
 const aux=review.getByTestId('cii14-native-auxiliary-review');await expect(aux).toContainText('1 bilinear laws · 1 with checked stiffness units');
 await expect(aux.getByTestId('cii14-native-hanger')).toContainText('DESIGN_REQUIRED_NOT_PREDEFINED');
 await aux.getByLabel('Native auxiliary record').selectOption('native:0:3');await expect(aux.getByTestId('cii14-bilinear-law')).toContainText('K1 10 N/mm · K2 1.2 N/mm · Fy 500 N');
 await aux.getByLabel('Native auxiliary kind').selectOption('FORCE');await aux.getByLabel('Native auxiliary record').selectOption('FORCMNT:0:0');await expect(aux.getByTestId('cii14-native-vector')).toContainText('F1: 1 / -2 / 3 / 4000 / -5000 / 6000');
 await aux.getByLabel('Native auxiliary kind').selectOption('DISPLACEMENT');await aux.getByLabel('Native auxiliary record').selectOption('DISPLMNT:0:0');await expect(aux.getByTestId('cii14-native-vector')).toContainText('D1: 35 / FREE / 0 / FREE / FREE / FREE');
 await expect(page.getByTestId('sketcher-model-disposition')).toHaveAttribute('data-model-state','HOLD');
 await page.getByTestId('sketcher-push-to-3d-simplified').click();await expect(page.getByTestId('3d-calc-model-disposition')).toHaveAttribute('data-model-state','HOLD');
});

test('EF17 owner constant-effort report preview apply and Undo maintain original input and Calc HOLD',async({page})=>{
 test.setTimeout(180000);await page.setViewportSize({width:1440,height:900});await openApp(page);await openSketcher(page);
 const edit=page.getByTestId('sketcher-mode-edit');if(await edit.getAttribute('aria-pressed')!=='true')await edit.click();
 const {auxiliaryEnvelope,syntheticReport}=await import('../tests/fixtures/uxml/cii14-native-auxiliary-control.mjs');
 const cmd=page.getByRole('button',{name:'Commands',exact:true});if(await cmd.getAttribute('aria-pressed')!=='true')await cmd.click();
 await page.getByTestId('sketcher-source-import').setInputFiles({name:'native-hanger-review.uxml',mimeType:'text/xml',buffer:Buffer.from(await auxiliaryEnvelope())});
 const review=page.getByTestId('cii14-original-issue-review');if(!await review.isVisible())await page.getByTestId('sketcher-model-explorer').click();await review.locator('summary').click();await review.getByRole('button',{name:'Verify embedded CII restraints'}).click();
 const h=review.getByTestId('cii14-hanger-design-review');await h.locator('summary').click();
 await h.getByLabel('CAESAR hanger report').fill(syntheticReport);await expect(h.getByRole('button',{name:'Preview hanger design result'})).toBeDisabled();
 await h.getByLabel('I confirm the report belongs to this original source model').check();await h.getByRole('button',{name:'Preview hanger design result'}).click();
 const p=h.getByTestId('cii14-hanger-design-preview');await expect(p).toContainText('Proposed H load 0 / 0 / 87.5 N');
 await h.getByRole('button',{name:'Cancel design preview'}).click();await expect(h.getByTestId('cii14-hanger-design-receipt')).toHaveCount(0);
 await h.getByRole('button',{name:'Preview hanger design result'}).click();await h.getByRole('button',{name:'Accept design report evidence'}).click();await expect(h.getByTestId('cii14-hanger-design-receipt')).toContainText('reported hot load 87.5 N');
 await expect(review.getByTestId('cii14-native-hanger')).toContainText('DESIGN_REQUIRED_NOT_PREDEFINED');await expect(page.getByTestId('sketcher-model-disposition')).toHaveAttribute('data-model-state','HOLD');
 await page.getByRole('button',{name:'Undo edit',exact:true}).click();await expect(h.getByTestId('cii14-hanger-design-receipt')).toHaveCount(0);
 await page.getByTestId('sketcher-push-to-3d-simplified').click();await expect(page.getByTestId('3d-calc-model-disposition')).toHaveAttribute('data-model-state','HOLD');
});

test('EF18 user runs independent native-law bilinear reference without solving held source model',async({page})=>{
 test.setTimeout(180000);await page.setViewportSize({width:1440,height:900});await openApp(page);await openSketcher(page);
 const {auxiliaryEnvelope}=await import('../tests/fixtures/uxml/cii14-native-auxiliary-control.mjs');
 const cmd=page.getByRole('button',{name:'Commands',exact:true});if(await cmd.getAttribute('aria-pressed')!=='true')await cmd.click();
 await page.getByTestId('sketcher-source-import').setInputFiles({name:'native-bilinear-review.uxml',mimeType:'text/xml',buffer:Buffer.from(await auxiliaryEnvelope())});
 const review=page.getByTestId('cii14-original-issue-review');if(!await review.isVisible())await page.getByTestId('sketcher-model-explorer').click();await review.locator('summary').click();await review.getByRole('button',{name:'Verify embedded CII restraints'}).click();
 const aux=review.getByTestId('cii14-native-auxiliary-review');await aux.getByLabel('Native auxiliary record').selectOption('native:0:3');
 const witness=aux.getByTestId('cii14-bilinear-reference');await witness.getByRole('button',{name:'Run independent bilinear reference'}).click();
 const r=witness.getByTestId('cii14-bilinear-reference-result');await expect(r).toContainText('REFERENCE_VERIFIED');await expect(r).toContainText('YIELD_NEGATIVE');await expect(r).toContainText('YIELD_POSITIVE');await expect(r).toContainText('Current source model remains HOLD');
 await expect(page.getByTestId('sketcher-model-disposition')).toHaveAttribute('data-model-state','HOLD');
});

test('EF19 native loop alternative and separate coincident connected-anchor review are visible and undoable',async({page})=>{
 test.setTimeout(180000);await page.setViewportSize({width:1440,height:900});await openApp(page);await openSketcher(page);
 const edit=page.getByTestId('sketcher-mode-edit');if(await edit.getAttribute('aria-pressed')!=='true')await edit.click();
 const {topologyEnvelope}=await import('../tests/fixtures/uxml/cii14-native-topology-control.mjs');
 const cmd=page.getByRole('button',{name:'Commands',exact:true});if(await cmd.getAttribute('aria-pressed')!=='true')await cmd.click();await page.getByTestId('sketcher-source-import').setInputFiles({name:'native-topology-review.uxml',mimeType:'text/xml',buffer:Buffer.from(await topologyEnvelope())});
 const review=page.getByTestId('cii14-original-issue-review');if(!await review.isVisible())await page.getByTestId('sketcher-model-explorer').click();await review.locator('summary').click();await review.getByRole('button',{name:'Verify embedded CII restraints'}).click();
 const t=review.getByTestId('cii14-native-topology-review');await t.locator('summary').click();await expect(t).toContainText('5 original element rows · 6 stations · 2 pipe components · 1 independent loops · 1 explicit coordinate anchors');
 const cy=t.getByLabel('Native source cycle');await cy.selectOption({index:1});await expect(t.getByTestId('cii14-cycle-detail')).toContainText('magnitude 1 mm');await t.getByRole('button',{name:'Focus original loop'}).click();
 await t.getByLabel('Candidate correction element').selectOption({index:1});await t.getByLabel('Explicit review tolerance (mm)').fill('0.5');await t.getByRole('button',{name:'Preview loop delta alternative'}).click();await expect(t.getByTestId('cii14-loop-alternative')).toContainText('Outside explicit tolerance');await expect(t.getByTestId('cii14-loop-alternative')).toContainText('No model edit or release');
 await t.getByLabel('Native connected anchor').selectOption({index:1});await expect(t.getByTestId('cii14-cnode-placement')).toContainText('current displayed separation 0 mm');await t.getByRole('button',{name:'Focus connected anchor stations'}).click();
 await t.getByLabel('Review and accept coincident displayed placement only').check();await t.getByRole('button',{name:'Preview connected anchor review'}).click();await expect(t.getByTestId('cii14-cnode-preview')).toContainText('No model-node merge');await t.getByRole('button',{name:'Cancel connected preview'}).click();await expect(t.getByTestId('cii14-cnode-placement-receipt')).toHaveCount(0);
 await t.getByRole('button',{name:'Preview connected anchor review'}).click();await t.getByRole('button',{name:'Accept connected placement evidence'}).click();await expect(t.getByTestId('cii14-cnode-placement-receipt')).toContainText('mechanical connection still HOLD');
 await t.getByRole('button',{name:'Run fixed coincident anchor reference'}).click();await expect(t.getByTestId('cii14-cnode-reference-result')).toContainText('REFERENCE_VERIFIED · 792 signed comparisons',{timeout:30000});
 await page.getByRole('button',{name:'Undo edit',exact:true}).click();await expect(t.getByTestId('cii14-cnode-placement-receipt')).toHaveCount(0);await expect(page.getByTestId('sketcher-model-disposition')).toHaveAttribute('data-model-state','HOLD');
});

test('EF20 native member properties show exact units, absent source code and explicit material shard comparison',async({page})=>{
 test.setTimeout(180000);await page.setViewportSize({width:1440,height:900});await openApp(page);await openSketcher(page);
 const {memberEnvelope}=await import('../tests/fixtures/uxml/cii14-native-member-control.mjs');
 const cmd=page.getByRole('button',{name:'Commands',exact:true});if(await cmd.getAttribute('aria-pressed')!=='true')await cmd.click();await page.getByTestId('sketcher-source-import').setInputFiles({name:'native-member-review.uxml',mimeType:'text/xml',buffer:Buffer.from(await memberEnvelope({bar:true}))});
 const review=page.getByTestId('cii14-original-issue-review');if(!await review.isVisible())await page.getByTestId('sketcher-model-explorer').click();await review.locator('summary').click();await review.getByRole('button',{name:'Verify embedded CII restraints'}).click();
 const t=review.getByTestId('cii14-native-member-inputs');await t.locator('summary').click();await expect(t).toContainText('Native pressure BARS × 0.1 = MPa');await t.getByLabel('Native member input record').selectOption('1');const m=t.getByTestId('cii14-native-member-detail');await expect(m).toContainText('Pressure vectors (MPa): 0.2 / 1');await expect(m).toContainText('Cold E 203400 MPa');await expect(m).toContainText('explicit native code 53');
 await m.getByRole('button',{name:'Check exact material ID in shard'}).click();await expect(m.getByTestId('cii14-native-material-candidate')).toContainText('NO_EXACT_MATERIAL_RECORD',{timeout:30000});
 await m.getByLabel('Native material data shard').fill('3');await m.getByRole('button',{name:'Check exact material ID in shard'}).click();await expect(m.getByTestId('cii14-native-material-candidate')).toContainText('A106 Grade B',{timeout:30000});await expect(m.getByTestId('cii14-native-material-candidate')).toContainText('not native code; comparison only');
 await t.getByLabel('Native member input record').selectOption('2');await expect(m).toContainText('Cold E Missing MPa (raw 0)');await expect(m).toContainText('explicit native code Missing');
 await expect(page.getByTestId('sketcher-model-disposition')).toHaveAttribute('data-model-state','HOLD');
});

test('EF21 atomic elbow group previews exact tangent reuse and explicit far support relocation with Undo',async({page})=>{
 test.setTimeout(180000);await page.setViewportSize({width:1440,height:900});await openApp(page);await openSketcher(page);
 const edit=page.getByTestId('sketcher-mode-edit');if(await edit.getAttribute('aria-pressed')!=='true')await edit.click();const {farSupportFixture}=await import('../tests/fixtures/uxml/cii14-fitting-group-control.mjs');
 const cmd=page.getByRole('button',{name:'Commands',exact:true});if(await cmd.getAttribute('aria-pressed')!=='true')await cmd.click();await page.getByTestId('sketcher-source-import').setInputFiles({name:'far-support-elbow-review.uxml',mimeType:'text/xml',buffer:Buffer.from(farSupportFixture())});
 const panel=page.getByTestId('cii14-fitting-review');if(!await panel.isVisible())await page.getByTestId('sketcher-model-explorer').click();await panel.locator('summary').click();const g=panel.getByTestId('cii14-fitting-group-review');await g.getByText('Atomic original elbow group',{exact:true}).click();await g.getByRole('button',{name:'Select all original unreviewed elbows'}).click();
 await g.getByRole('button',{name:'Preview original elbow group'}).click();await expect(g.getByRole('status')).toContainText('Protected bend support requires explicit');
 await g.getByLabel('Include only explicitly source-identified far-tangent support relocation').check();await g.getByRole('button',{name:'Preview original elbow group'}).click();
 const p=g.getByTestId('cii14-fitting-group-preview');await expect(p).toContainText('1 circular elbows');await expect(p).toContainText('fully consumed straight leg accounted for');await expect(p).toContainText('Support station 20: corner 300 / 0 / 0 → physical far tangent 300 / 100 / 0');
 await g.getByRole('button',{name:'Cancel elbow group preview'}).click();await expect(p).toHaveCount(0);await g.getByRole('button',{name:'Preview original elbow group'}).click();await g.getByRole('button',{name:'Apply reviewed elbow group'}).click();await expect(g.getByRole('status')).toContainText('Applied reviewed elbow group');
 await expect(page.getByTestId('sketcher-model-disposition')).toHaveAttribute('data-model-state','HOLD');await page.getByRole('button',{name:'Undo edit',exact:true}).click();await expect(g).toContainText('SyntheticBend');await expect(page.getByTestId('sketcher-model-disposition')).toHaveAttribute('data-model-state','HOLD');
});

test('EF22 exact dry rigid owner group previews and reviews with Undo without source solve release',async({page})=>{
 test.setTimeout(180000);await page.setViewportSize({width:1440,height:900});await openApp(page);await openSketcher(page);
 const edit=page.getByTestId('sketcher-mode-edit');if(await edit.getAttribute('aria-pressed')!=='true')await edit.click();const {rigidEnvelope}=await import('../tests/fixtures/uxml/cii14-native-rigid-control.mjs');
 const cmd=page.getByRole('button',{name:'Commands',exact:true});if(await cmd.getAttribute('aria-pressed')!=='true')await cmd.click();await page.getByTestId('sketcher-source-import').setInputFiles({name:'native-rigid-review.uxml',mimeType:'text/xml',buffer:Buffer.from(await rigidEnvelope())});
 const review=page.getByTestId('cii14-original-issue-review');if(!await review.isVisible())await page.getByTestId('sketcher-model-explorer').click();await review.locator('summary').click();await review.getByRole('button',{name:'Verify embedded CII restraints'}).click();
 const panel=review.getByTestId('cii14-native-rigid-weights');await panel.locator('summary').click();await expect(panel).toContainText('1/1 native rigid owners');await panel.getByLabel('Native rigid owner').selectOption('2');await expect(panel.getByTestId('cii14-native-rigid-detail')).toContainText('12.34567 N');await expect(panel.getByTestId('cii14-native-rigid-detail')).toContainText('rounded weight 12.3457 N');
 await expect(panel.getByRole('button',{name:'Preview native rigid weight group'})).toBeDisabled();await panel.getByLabel('Confirm native dry body weight basis only').check();await panel.getByRole('button',{name:'Preview native rigid weight group'}).click();await expect(panel.getByTestId('cii14-native-rigid-preview')).toContainText('1 matched owners');await panel.getByRole('button',{name:'Cancel rigid weight preview'}).click();await expect(panel.getByTestId('cii14-native-rigid-preview')).toHaveCount(0);await panel.getByRole('button',{name:'Preview native rigid weight group'}).click();await panel.getByRole('button',{name:'Accept native rigid weight evidence'}).click();await expect(panel.getByTestId('cii14-native-rigid-receipt')).toContainText('mechanical solve remains HOLD');await page.getByRole('button',{name:'Undo edit',exact:true}).click();await expect(panel.getByTestId('cii14-native-rigid-receipt')).toHaveCount(0);
 await page.getByTestId('sketcher-push-to-3d-simplified').click();await expect(page.getByTestId('3d-calc-model-disposition')).toHaveAttribute('data-model-state','HOLD',{timeout:30000});
});

test('EF23 W plus H reference displays signed original restraint rows and duplicate disposition with Undo',async({page})=>{
 test.setTimeout(180000);await page.setViewportSize({width:1440,height:900});await openApp(page);await openSketcher(page);
 const edit=page.getByTestId('sketcher-mode-edit');if(await edit.getAttribute('aria-pressed')!=='true')await edit.click();const {weightHangerEnvelope,syntheticReport}=await import('../tests/fixtures/uxml/cii14-native-weight-hanger-control.mjs');
 const cmd=page.getByRole('button',{name:'Commands',exact:true});if(await cmd.getAttribute('aria-pressed')!=='true')await cmd.click();await page.getByTestId('sketcher-source-import').setInputFiles({name:'native-wh-review.uxml',mimeType:'text/xml',buffer:Buffer.from(await weightHangerEnvelope())});
 const review=page.getByTestId('cii14-original-issue-review');if(!await review.isVisible())await page.getByTestId('sketcher-model-explorer').click();await review.locator('summary').click();await review.getByRole('button',{name:'Verify embedded CII restraints'}).click();
 const h=review.getByTestId('cii14-hanger-design-review');await h.locator('summary').click();await h.getByLabel('CAESAR hanger report').fill(syntheticReport);await h.getByLabel('I confirm the report belongs to this original source model').check();await h.getByRole('button',{name:'Preview hanger design result'}).click();await h.getByRole('button',{name:'Accept design report evidence'}).click();
 const t=review.getByTestId('cii14-native-wh-case');await t.locator('summary').click();await expect(t.getByRole('button',{name:'Preview W+H reference inputs'})).toBeDisabled();await t.getByLabel('Confirm ideal zero-gap W+H reference basis').check();await t.getByRole('button',{name:'Preview W+H reference inputs'}).click();const p=t.getByTestId('cii14-wh-preview');await expect(p).toContainText('4 original restraint slots · 3 independent groups · 1 exact duplicate');await expect(p).toContainText('force 0 / 0 / 87.5 N');await expect(p).toContainText('ONE_WAY_TRANSLATION 0 / 0 / 1');await t.getByRole('button',{name:'Accept W+H reference inputs'}).click();await expect(t.getByTestId('cii14-wh-receipt')).toContainText('mechanical solve still HOLD');await page.getByRole('button',{name:'Undo edit',exact:true}).click();await expect(t.getByTestId('cii14-wh-receipt')).toHaveCount(0);await expect(h.getByTestId('cii14-hanger-design-receipt')).toHaveCount(1);
});

test('EF24 reviewed W plus H physical reference runs and exports exact input; held source remains separate',async({page},testInfo)=>{
 test.setTimeout(180000);await page.setViewportSize({width:1440,height:900});await openApp(page);await openSketcher(page);
 const edit=page.getByTestId('sketcher-mode-edit');if(await edit.getAttribute('aria-pressed')!=='true')await edit.click();const {weightHangerBenchmarkEnvelope,syntheticReport}=await import('../tests/fixtures/uxml/cii14-native-wh-benchmark-control.mjs');
 const cmd=page.getByRole('button',{name:'Commands',exact:true});if(await cmd.getAttribute('aria-pressed')!=='true')await cmd.click();await page.getByTestId('sketcher-source-import').setInputFiles({name:'native-wh-benchmark.uxml',mimeType:'text/xml',buffer:Buffer.from(await weightHangerBenchmarkEnvelope())});
 const review=page.getByTestId('cii14-original-issue-review');if(!await review.isVisible())await page.getByTestId('sketcher-model-explorer').click();await review.locator('summary').click();await review.getByRole('button',{name:'Verify embedded CII restraints'}).click();
 const h=review.getByTestId('cii14-hanger-design-review');await h.locator('summary').click();await h.getByLabel('CAESAR hanger report').fill(syntheticReport);await h.getByLabel('I confirm the report belongs to this original source model').check();await h.getByRole('button',{name:'Preview hanger design result'}).click();await h.getByRole('button',{name:'Accept design report evidence'}).click();
 const t=review.getByTestId('cii14-native-wh-case');await t.locator('summary').click();await t.getByLabel('Confirm ideal zero-gap W+H reference basis').check();await t.getByRole('button',{name:'Preview W+H reference inputs'}).click();await t.getByRole('button',{name:'Accept W+H reference inputs'}).click();
 const b=review.getByTestId('cii14-wh-benchmark');await b.locator('summary').click();await expect(b.getByRole('button',{name:'Preview reviewed W+H benchmark'})).toBeDisabled();await b.getByLabel('Equivalent rigid insulation factor').selectOption('1.75');await b.getByLabel('Native loop tolerance (mm)').fill('0.001');await b.getByLabel('Confirm all listed mechanical-reference idealizations').check();await b.getByRole('button',{name:'Preview reviewed W+H benchmark'}).click();await expect(b.getByTestId('cii14-wh-benchmark-preview')).toContainText('1 native element rows accounted · 2 nodes · 1 reference members');await b.getByRole('button',{name:'Run reviewed W+H reference'}).click();await expect(b.getByTestId('cii14-wh-benchmark-result')).toContainText('REFERENCE_CALCULATED',{timeout:30000});
 // The nonstandard local headless shell can cancel Playwright-managed
 // filesystem downloads. Still verify the exact exported Blob, and in hosted
 // CI independently require the actual downloaded file bytes to match it.
 await page.evaluate(()=>{const create=URL.createObjectURL.bind(URL);URL.createObjectURL=blob=>{if(blob.type==='application/json')window.__whExportBytes=blob.text();return create(blob);};});
 const d=page.waitForEvent('download');await b.getByRole('button',{name:'Export exact reference input and results'}).click();const f=await d;expect(f.suggestedFilename()).toBe('cii14-wh-reference-result.json');const bytes=await page.evaluate(()=>window.__whExportBytes);const r=JSON.parse(bytes);
 if(process.env.CI){const file=await f.path(),fs=await import('node:fs/promises');expect(await fs.readFile(file,'utf8')).toBe(bytes);}
 await testInfo.attach('wh-reference.json',{body:bytes,contentType:'application/json'});expect(r.status).toBe('REFERENCE_CALCULATED');expect(r.engineeringQualified).toBe(false);expect(r.sourceRelease).toBe('BLOCKED');expect(r.inputSha256).toMatch(/^[a-f0-9]{64}$/);expect(Math.abs(r.netReactionZ-r.expectedReactionZ)).toBeLessThan(1e-6);
 await page.getByRole('button',{name:'Undo edit',exact:true}).click();await expect(b.getByTestId('cii14-wh-benchmark-result')).toHaveCount(0);await page.getByTestId('sketcher-push-to-3d-simplified').click();await expect(page.getByTestId('3d-calc-model-disposition')).toHaveAttribute('data-model-state','HOLD',{timeout:30000});
});

test('EF25 versioned peer reviewed UXML imports exact geometry and exports unchanged bytes with Calc HOLD',async({page},testInfo)=>{
 test.setTimeout(180000);await page.setViewportSize({width:1440,height:900});await openApp(page);await openSketcher(page);
 const edit=page.getByTestId('sketcher-mode-edit');if(await edit.getAttribute('aria-pressed')!=='true')await edit.click();const cmd=page.getByRole('button',{name:'Commands',exact:true});if(await cmd.getAttribute('aria-pressed')!=='true')await cmd.click();
 const fs=await import('node:fs/promises'),file='tests/fixtures/uxml/cii14-reviewed-pts-roundtrip-control.uxml',raw=await fs.readFile(file,'utf8');
 await page.getByTestId('sketcher-source-import').setInputFiles(file);await expect(page.getByTestId('sketcher-import-summary')).toContainText('Reopened verified CII14 review exchange',{timeout:60000});await expect(page.getByTestId('sketcher-view-hud')).toContainText('4 nodes / 3 segments');await page.evaluate(()=>{const create=URL.createObjectURL.bind(URL);URL.createObjectURL=blob=>{if(blob.type==='application/xml')window.__ciiReviewExport=blob.text();return create(blob);};});
 const pending=page.waitForEvent('download');await page.getByRole('button',{name:'Export reviewed UXML (unchanged)'}).click();const dl=await pending;expect(dl.suggestedFilename()).toBe('cii14-reviewed-roundtrip.uxml');const bytes=await page.evaluate(()=>window.__ciiReviewExport);expect(bytes).toBe(raw);if(process.env.CI)expect(await fs.readFile(await dl.path(),'utf8')).toBe(raw);await testInfo.attach('reviewed-roundtrip.uxml',{body:bytes,contentType:'application/xml'});
 await page.getByTestId('sketcher-push-to-3d-simplified').click();await expect(page.getByTestId('3d-calc-model-disposition')).toHaveAttribute('data-model-state','HOLD',{timeout:30000});
});

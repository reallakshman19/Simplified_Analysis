import {test,expect} from '@playwright/test';
import {openApp,openSketcher} from './helpers/appNavigation.js';
import {enableE2EMode} from './helpers/sketcherActions.js';
test('authored archive named physical states, signed range and explicit refusal',async({page})=>{
 test.setTimeout(120000);
 await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await openApp(page);await openSketcher(page);
 const p={type:'PIPE',od_mm:114.3,wall_mm:6.02,material:'A106-B',materialDensity_kg_m3:7850,contents:{fluidDensity_kg_m3:0},insulation:{thickness_mm:0},operating:{designTemperature_C:20,designPressure_barg:0,pressure_barg:0,temperature_C:20}};
 const fixture={version:1,projectFrame:{upAxis:'Z',lengthUnit:'mm'},nodes:{A:{pos:[0,0,0],type:'anchor'},B:{pos:[3000,0,0],type:'free'}},segments:[{id:'P',startNode:'A',endNode:'B',properties:p}],sourceModel:null};
 await page.getByTestId('sketcher-native-file-input').setInputFiles({name:'SM06-authored-cases.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(fixture))});
 await expect(page.getByText('Model loaded.',{exact:true})).toBeVisible({timeout:20000});await expect(page.getByTestId('sketcher-view-hud')).toContainText('2 nodes / 1 segments');
 await page.getByTestId('sketcher-push-to-3d-simplified').click();
 await expect(page.getByTestId('3d-simplified-analysis-tab')).toBeVisible();
 await page.getByRole('button',{name:'Named-case diagnostic',exact:true}).click();
 const panel=page.getByTestId('pts-case-panel');await panel.locator('summary').click();
 const id=k=>page.getByTestId('pts-case-'+k);
 await id('modulus').fill('200000');await id('poisson').fill('.3');await id('separateStates').check();await id('massComplete').check();
 for(const [name,strain,rho,p,az] of [['SUS','0','0','0','-9806.65'],['OPE1','.001','100','1','-9806.65'],['OPE2','.002','100','1','-9806.65'],['HYD','0','1000','2','-9806.65'],['OCC1','0','100','1','5000']]){
  await id(name+'-source').fill('Independent analytical control');await id(name+'-ax').fill('0');await id(name+'-ay').fill('0');await id(name+'-az').fill(az);await id(name+'-strain').fill(strain);await id(name+'-fluid').fill(rho);await id(name+'-pressure').fill(p);await id(name+'-axialBasis').selectOption('CLOSED_END_EXTENSION');
 }
 await id('range-0-id').fill('EXP');await id('range-0-from').selectOption('OPE1');await id('range-0-to').selectOption('OPE2');
 await id('run').click();await expect(id('result')).toContainText('CALCULATED — DIAGNOSTIC ONLY',{timeout:30000});
 await expect(id('result')).toContainText('5 physical states · 1 signed ranges · 5 member-state coverage rows');
 await expect(id('result')).toContainText('Component/code authority WITHHELD');
 await id('result').getByText('EXP · OPE1 → OPE2',{exact:true}).click();
 await expect(id('result')).toContainText('THERMAL_ONLY_SIGNED_LINEAR_DIFFERENCE');await expect(id('result')).toContainText('signed reaction difference');
 await id('OPE2-memberOverrides').fill(JSON.stringify({P:{thermalStrain:.004,modulusMPa:100000,fluidDensityKgM3:200}}));await id('OPE2-nodeOverrides').fill(JSON.stringify({B:{loads:{x:1000,y:0,z:0,rx:0,ry:0,rz:0}}}));await id('run').click();await expect(id('result')).toContainText('CALCULATED — DIAGNOSTIC ONLY',{timeout:30000});
 await id('result').getByText(/OPE2 ·/).click();await expect(id('result')).toContainText('strain 0.0040000');await id('result').getByText('EXP · OPE1 → OPE2',{exact:true}).click();await expect(id('result')).toContainText('MULTI_EFFECT_SIGNED_STATE_DIFFERENCE_NOT_EXPANSION_RANGE');
 await panel.getByRole('button',{name:'Save named inputs to project'}).click();await expect(panel.getByTestId('pts-case-profile-note')).toContainText(/Saved input profile loaded|Named input profile saved/);await expect(id('OPE2-memberOverrides')).toHaveValue(JSON.stringify({P:{thermalStrain:.004,modulusMPa:100000,fluidDensityKgM3:200}}));await expect(id('result')).toHaveCount(0);await id('run').click();await expect(id('result')).toContainText('CALCULATED — DIAGNOSTIC ONLY',{timeout:30000});

 await id('HYD-fluid').fill('');await expect(id('result')).toHaveCount(0);await id('run').click();await expect(id('result')).toContainText('NOT_QUALIFIED');
});

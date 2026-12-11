import test from 'node:test';import assert from 'node:assert/strict';import {convertDisplay,unitOnlyChange} from '../src/3d-analysis/advanced/units.js';import {legendFor} from '../src/3d-analysis/view/resultView.js';
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-9);
test('25.4 mm = 1 inch, signs preserved',()=>{assert.equal(convertDisplay(25.4,'length','imperial').value,1);assert.equal(convertDisplay(-25.4,'length','imperial').value,-1);});
test('4.4482216152605 N = 1 lbf',()=>close(convertDisplay(4.4482216152605,'force','imperial').value,1));
test('0.1129848290276167 N m = 1 lbf in',()=>close(convertDisplay(.1129848290276167,'moment','imperial').value,1));
test('MPa to psi and SI remains unchanged',()=>{close(convertDisplay(.006894757293168,'stress','imperial').value,1);assert.equal(convertDisplay(50,'stress','si').value,50);});
test('unit-only change distinguished from simultaneous engineering setting changes',()=>{const p={projectUnitSystem:'metric',E:200000};assert.equal(unitOnlyChange({...p,projectUnitSystem:'imperial'},p),true);assert.equal(unitOnlyChange({...p,projectUnitSystem:'imperial',E:210000},p),false);assert.equal(unitOnlyChange(p,p),false);});
test('null/NaN not converted to zero',()=>{assert.equal(convertDisplay(null,'force','si').value,null);assert.equal(convertDisplay(NaN,'length','imperial').value,null);});
test('movement legend displays inches while original value remains mm',()=>{const args={colorMode:'disp',maxMove_mm:25.4,unitSystem:'imperial',caseId:'OPE'};const r=legendFor(args);assert.match(r.title,/\(in\)/);assert.match(r.items.at(-1).label,/1\.00$/);assert.equal(args.maxMove_mm,25.4);});

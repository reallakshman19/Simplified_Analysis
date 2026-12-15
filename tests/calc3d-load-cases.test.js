// Step S4b of docs/PLAN_3D_ONE_TAB_2026-12-10.md (owner option A): load cases SUS, OPE, EXP and an
// optional OCC. Temperatures and pressure keep the unit they were typed in; the OPE temperature
// writes the temperature change every method reads, so a file or model without cases moves nothing.
import test from 'node:test';
import assert from 'node:assert/strict';
import { applyLoadCaseEdit, caseList, caseTemperatures, DEFAULT_LOAD_CASES, fromF, fromPsig, normalizeLoadCases, toF, toPsig } from '../src/3d-analysis/model/loadCases.js';
import { useAnalysisStore } from '../src/3d-analysis/AnalysisStore.js';
import { useAppStore } from '../src/store/appStore.js';
import { loadMockModel } from '../src/3d-analysis/mockModels.js';
import { buildCalc3DProject, parseCalc3DProject } from '../src/3d-analysis/project/calc3DProject.js';

const store = () => useAnalysisStore.getState();
const near = (a, b, tol, label) => assert.ok(Math.abs(a - b) <= tol, `${label}: ${a} vs ${b}`);

test('units: °C/°F and barg/psig, both ways', () => {
  assert.equal(toF({ value: 20, unit: 'C' }), 68);
  assert.equal(toF({ value: 100, unit: 'C' }), 212);
  assert.equal(fromF(212, 'C'), 100);
  near(toPsig({ value: 1, unit: 'barg' }), 14.503773773, 1e-8, '1 barg');
  near(fromPsig(toPsig({ value: 12.5, unit: 'barg' }), 'barg'), 12.5, 1e-12, 'barg round trip');
  near(fromF(toF({ value: 37.7, unit: 'C' }), 'C'), 37.7, 1e-12, '°C round trip');
});

test('temperatures: shown from params until typed; typed values kept while they still match', () => {
  const params = { installTemp_F: 70, deltaT_F: 380 };
  assert.deepEqual(caseTemperatures(params, DEFAULT_LOAD_CASES).operating, { value: 450, unit: 'F' });
  near(caseTemperatures(params, DEFAULT_LOAD_CASES, 'C').operating.value, 232.2222222, 1e-6, 'shown in °C');
  const { loadCases, params: written } = applyLoadCaseEdit(params, DEFAULT_LOAD_CASES, { install: { value: 21, unit: 'C' }, operating: { value: 230, unit: 'C' } });
  near(written.deltaT_F, (230 - 21) * 1.8, 1e-9, 'ΔT');
  near(written.installTemp_F, 69.8, 1e-9, 'install');
  near(written.designTemp_F, 446, 1e-9, 'operating');
  const typed = caseTemperatures(written, loadCases);
  assert.equal(typed.typed, true);
  assert.deepEqual(typed.operating, { value: 230, unit: 'C' });
  // Something else changed the temperature (an old 3D Solver project): the params win.
  const stale = caseTemperatures({ ...written, deltaT_F: 300 }, loadCases);
  assert.equal(stale.typed, false);
  near(stale.operating.value, 69.8 + 300, 1e-9, 'from params');
});

test('editing one temperature keeps the other as shown', () => {
  const { loadCases, params } = applyLoadCaseEdit({ installTemp_F: 70, deltaT_F: 380 }, DEFAULT_LOAD_CASES, { operating: { value: 200, unit: 'C' } }, 'C');
  near(loadCases.install.value, 21.1111111, 1e-6, 'install kept, in °C');
  assert.equal(loadCases.install.unit, 'C');
  near(params.deltaT_F, 392 - 70, 1e-9, 'ΔT');
  const pressureOnly = applyLoadCaseEdit({ installTemp_F: 70, deltaT_F: 380 }, DEFAULT_LOAD_CASES, { pressure: { value: 10, unit: 'barg' } });
  assert.equal(pressureOnly.params, null, 'pressure moves no number now');
});

test('case list: SUS, OPE, EXP always; OCC only when on', () => {
  const params = { installTemp_F: 70, deltaT_F: 380 };
  assert.deepEqual(caseList(params).map((c) => c.id), ['SUS', 'OPE', 'EXP']);
  assert.equal(caseList(params).find((c) => c.id === 'EXP').deltaT_F, 380);
  const occ = caseList(params, { ...DEFAULT_LOAD_CASES, occasional: { enabled: true, gx: 0.1, gy: 0, gz: 0 } });
  assert.deepEqual(occ.at(-1).g, [0.1, 0, 0]);
});

test('store: the OPE temperature drives every method; the same temperature moves nothing', () => {
  loadMockModel(store(), 'l-bend');
  const before = JSON.stringify(useAppStore.getState().activeReportContext.result.results);
  const deltaBefore = store().params.deltaT_F;
  const { install, operating } = caseTemperatures(store().params, store().loadCases);
  store().setLoadCases({ install, operating });
  assert.equal(store().params.deltaT_F, deltaBefore);
  assert.equal(JSON.stringify(useAppStore.getState().activeReportContext.result.results), before, 'same temperature, same results');
  store().setLoadCases({ operating: { value: toF(operating) + 100, unit: 'F' } });
  assert.equal(store().params.deltaT_F, deltaBefore + 100);
  assert.notEqual(JSON.stringify(useAppStore.getState().activeReportContext.result.results), before, 'a hotter OPE moves the stress');
});

test('Save and Open keep the cases; a file without cases opens with the same temperature change', () => {
  loadMockModel(store(), 'z-shape');
  store().setLoadCases({ install: { value: 20, unit: 'C' }, operating: { value: 180, unit: 'C' }, pressure: { value: 15, unit: 'barg' }, occasional: { enabled: true, gx: 0.2 } });
  const saved = buildCalc3DProject(store());
  const parsed = parseCalc3DProject(JSON.stringify(saved));
  assert.deepEqual(parsed.notes, []);
  store().setLoadCases({ operating: { value: 100, unit: 'C' } });
  store().loadCalc3DProject(parsed);
  assert.deepEqual(store().loadCases.operating, { value: 180, unit: 'C' });
  assert.deepEqual(store().loadCases.pressure, { value: 15, unit: 'barg' });
  assert.equal(store().loadCases.occasional.gx, 0.2);
  near(store().params.deltaT_F, 160 * 1.8, 1e-9, 'ΔT');

  const { loadCases: _dropped, ...old } = saved;
  const oldParsed = parseCalc3DProject(JSON.stringify(old));
  store().loadCalc3DProject(oldParsed);
  assert.deepEqual(store().loadCases, { ...DEFAULT_LOAD_CASES });
  near(store().params.deltaT_F, 160 * 1.8, 1e-9, 'ΔT from the file params');
  const notes = [];
  normalizeLoadCases({ install: { value: 'hot', unit: 'C' }, operating: { value: 100, unit: 'K' }, pressure: { value: 1, unit: 'kPa' } }, notes);
  assert.equal(notes.length, 2, 'bad temperatures and pressure each get a plain note');
});

test('28 C ambient survives a project reopen and changes the calculated thermal result', () => {
  loadMockModel(store(), 'l-bend');
  store().setLoadCases({ install: { value: 21, unit: 'C' }, operating: { value: 120, unit: 'C' } });
  const before=JSON.stringify(useAppStore.getState().activeReportContext.result.results);
  store().setLoadCases({install:{value:28,unit:'C'}});
  near(store().params.installTemp_F,82.4,1e-9,'ambient in solver units');
  near(store().params.deltaT_F,92*1.8,1e-9,'thermal delta');
  assert.notEqual(JSON.stringify(useAppStore.getState().activeReportContext.result.results),before);
  const parsed=parseCalc3DProject(JSON.stringify(buildCalc3DProject(store())));
  store().setLoadCases({install:{value:21,unit:'C'}});
  store().loadCalc3DProject(parsed);
  assert.deepEqual(store().loadCases.install,{value:28,unit:'C'});
  near(store().params.installTemp_F,82.4,1e-9,'reopened solver ambient');
  store().setLoadCases({install:{value:-273.15,unit:'C'}});
  assert.deepEqual(store().loadCases.install,{value:28,unit:'C'});
});

test('case friction override keeps explicit zero across save/open and affects only Load cases (PCD)',()=>{
 loadMockModel(store(),'l-bend');
 store().setLoadCases({frictionMultipliers:{SUS:0,OPE:.5}});
 const parsed=parseCalc3DProject(JSON.stringify(buildCalc3DProject(store())));
 store().setLoadCases({frictionMultipliers:{SUS:null}});
 assert.deepEqual(store().loadCases.frictionMultipliers,{OPE:.5});
 store().loadCalc3DProject(parsed);
 assert.deepEqual(store().loadCases.frictionMultipliers,{SUS:0,OPE:.5});
});

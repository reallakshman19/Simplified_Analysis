// WT-01 SP-06 (S-18): a variable spring's installed (cold) load. "Set to carry the weight" takes the
// reaction with the spring held rigid; with that preset the weight case matches the rigid case, and
// the load cases report installed and operating load and the variation.
import test from 'node:test';
import assert from 'node:assert/strict';
import { useAnalysisStore } from '../src/3d-analysis/AnalysisStore.js';
import { useAppStore } from '../src/store/appStore.js';
import { applySupportEdit } from '../src/3d-analysis/store/supportEdits.js';
import { solveFrameSupportLoads } from '../src/3d-analysis/solvers/frameSupportLoads.js';
import { solvePcdLoadCases } from '../src/3d-analysis/solvers/pcdLoadCases.js';
import { buildErrorCheck } from '../src/3d-analysis/model/errorCheck.js';

const store = () => useAnalysisStore.getState();
const model = () => useAppStore.getState().activeReportContext.input.model;
const props = { pipe: { od_mm: 168.3, wall_mm: 7.11, nps: '6', schedule: '40' }, material: 'A106-B', materialDensity_kg_m3: 7850, fluidDensity_kg_m3: 1000 };
const params = { E_psi: 27e6, alpha_in_in_F: 6.72e-6, deltaT_F: 380 };
const reactions = (m) => Object.fromEntries(solveFrameSupportLoads(m, { verticalAxis: 'Z' }).supportReactions.map((r) => [r.supportId, r.knownReaction_N]));
const near = (a, b, rel, label) => assert.ok(Math.abs(a - b) <= rel * Math.max(1, Math.abs(b)), `${label}: ${a} vs ${b}`);

/** Anchor A; 6 m run along X to B (support); 3 m riser up to anchor C. */
function loadRun(bSupport) {
  store().importFromSketcher({
    A: { pos: [0, 0, 0], type: 'anchor' }, M: { pos: [3000, 0, 0], type: 'free' },
    B: { pos: [6000, 0, 0], type: 'free' }, C: { pos: [6000, 0, 3000], type: 'anchor' },
  }, [{ id: 'S1', startNode: 'A', endNode: 'M', properties: props }, { id: 'S2', startNode: 'M', endNode: 'B', properties: props },
    { id: 'S3', startNode: 'B', endNode: 'C', properties: props }]);
  store().setParams?.(params);
  store().setNodeSupport('B', bSupport);
}

test('SP-06: the installed load is an editable support field (N, null clears)', () => {
  const n = applySupportEdit({ type: 'spring' }, { spring_preload_N: 1500 });
  assert.equal(n.spring_preload_N, 1500);
  assert.equal(applySupportEdit(n, { spring_preload_N: null }).spring_preload_N, null);
  assert.equal(applySupportEdit(n, { spring_preload_N: -1 }).spring_preload_N, 1500, 'negative ignored');
});

test('SP-06: "Set to carry the weight" makes the spring carry its rigid share, anchors as in the rigid case', () => {
  loadRun({ type: 'rest' });
  const rigid = reactions(model());
  loadRun({ type: 'spring' });
  store().setNodeSupport('B', { spring_N_per_mm: 30 });
  const bare = reactions(model());
  assert.ok(bare[Object.keys(bare).find((k) => /B/.test(k)) ?? 'B'] < rigid[Object.keys(rigid).find((k) => /B/.test(k)) ?? 'B'], 'without a preset the spring carries less');
  const result = store().setSpringPreloadFromWeight('B');
  assert.equal(result.status, 'CALCULATED', result.message);
  const preset = reactions(model());
  for (const [id, value] of Object.entries(rigid)) near(preset[id], value, 0.01, id);
  assert.equal(store().nodes.B.spring_preload_N, result.preload_N);
});

test('SP-06: load cases report installed and operating spring load and the variation', () => {
  loadRun({ type: 'spring' });
  store().setNodeSupport('B', { spring_N_per_mm: 30 });
  store().setSpringPreloadFromWeight('B');
  const out = solvePcdLoadCases(model(), { verticalAxis: 'Z', params });
  assert.equal(out.status, 'CALCULATED', out.message);
  const sus = out.cases.find((c) => c.id === 'SUS').rows.find((r) => r.nodeId === 'B');
  near(sus.F_N.Z, store().nodes.B.spring_preload_N, 0.01, 'sustained spring load = installed load');
  const s = out.springs[0];
  assert.equal(s.installed_N, store().nodes.B.spring_preload_N);
  assert.ok(Number.isFinite(s.operating_N) && s.variation > 0);
  near(s.variation, Math.abs(s.operating_N - s.installed_N) / Math.abs(s.operating_N), 1e-9, 'variation');
});

test('SP-06: Error Check notes a spring with a rate but no installed load', () => {
  loadRun({ type: 'spring' });
  store().setNodeSupport('B', { spring_N_per_mm: 30 });
  const text = JSON.stringify(buildErrorCheck(useAnalysisStore.getState()).groups);
  assert.ok(text.includes('SPRING_PRELOAD_MISSING'), 'info finding present');
  store().setSpringPreloadFromWeight('B');
  assert.ok(!JSON.stringify(buildErrorCheck(useAnalysisStore.getState()).groups).includes('SPRING_PRELOAD_MISSING'), 'cleared by the preset');
});

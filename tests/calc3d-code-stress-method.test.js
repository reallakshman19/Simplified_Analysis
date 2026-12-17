// Stress method "B31.3 code stress (Load cases, PCD)" (owner request 2026-12-11): the solver stress is
// picked in the Stress list, runs whatever the support-load method is, and is checked by hand here
// through the 3D Calc store. The solver's own hand gates are in calc3d-code-stress.test.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { useAnalysisStore } from '../src/3d-analysis/AnalysisStore.js';
import { useAppStore } from '../src/store/appStore.js';
import { lastBackgroundRun, lastCodeStressRun, lastNozzleRun } from '../src/3d-analysis/store/runAnalysis.js';
import { findMethod } from '../src/3d-analysis/methods/registry.js';
import { isCodeStressMethod, isLumpedMethod } from '../src/core/solvers/gc3d/calcMethods.js';
import { ratioBySegment } from '../src/3d-analysis/store/codeStressRun.js';
import { loadMockModel } from '../src/3d-analysis/mockModels.js';
import { runTaskInline } from '../src/3d-analysis/run/tasks.js';

const store = () => useAnalysisStore.getState();
const MPA_PER_PSI = 0.006894757293168, G = 9.80665;
const OD = 168.3, T = 7.11, L = 3000, RHO = 7850;

// Cantilever 3 m along X, anchored at A, free at B; Z up; steel only (no fluid, no insulation).
function cantilever() {
  useAnalysisStore.setState({
    nodes: { A: { pos: [0, 0, 0], type: 'anchor', supportType: 'anchor', restraint: {} }, B: { pos: [L, 0, 0], type: 'free' } },
    segments: [{
      id: 'S1', startNode: 'A', endNode: 'B', compType: 'PIPE', type: 'PIPE', od_in: OD / 25.4, wt_in: T / 25.4, od_mm: OD, wall_mm: T,
      material: 'A106-B', materialDensity_kg_m3: RHO, fluidDensity_kg_m3: 0, insulationThickness_mm: 0, length_mm: L, length_in: L / 25.4,
    }],
    verticalAxis: 'Z', supportLoadMethod: 'THREE_MOMENT',
  });
}

test('the B31.3 code stress is a Solver method in the Stress list; the hand-rule screens stay Empirical', () => {
  assert.equal(findMethod('calc', 'CODE_PCD').group, 'Solver');
  for (const id of ['PER_LEG', 'LUMPED_GUIDED_CANTILEVER', 'LUMPED_2D_BUNDLE']) assert.equal(findMethod('calc', id).group, 'Empirical', id);
  assert.equal(isCodeStressMethod('CODE_PCD'), true);
  assert.equal(isLumpedMethod('CODE_PCD'), false, 'the per-leg screen still runs underneath');
});

test('S_L by hand through the store: P·di²/(do²−di²) + M/Z at the anchor, M = wL²/2, w = ρ·g·A', async () => {
  cantilever();
  store().setCodeBasis({ source: 'Test basis: B31.3-2022 Table A-1, A106 B' });
  store().setLoadCases({ pressure: { value: 2 / MPA_PER_PSI, unit: 'psig' } }); // 2 MPa; the editor takes psig or barg
  store().setCalcMethod('CODE_PCD');
  assert.equal(store().codeStress.status, 'running', 'the support loads are three-moment, so the stress runs on its own');
  await lastCodeStressRun();
  const cs = store().codeStress;
  assert.equal(cs.status, 'done');
  const sus = cs.code.find((c) => c.id === 'SUS').rows.find((r) => r.segmentId === 'S1');

  const ca = (store().params.corrosionAllowance_in || 0) * 25.4;
  const diW = OD - 2 * T, di = OD - 2 * T + 2 * ca; // weight on the nominal wall, stress on the corroded one
  const w = RHO * G * (Math.PI / 4) * (OD ** 2 - diW ** 2) * 1e-9; // N/mm
  const Z = (Math.PI * (OD ** 4 - di ** 4)) / (32 * OD);
  const SL = (2 * di ** 2) / (OD ** 2 - di ** 2) + (w * L ** 2) / 2 / Z;
  assert.ok(Math.abs(sus.stress_MPa - SL) <= 1e-3 * SL, `S_L ${sus.stress_MPa} vs hand ${SL}`); // 0.1%: g and density rounding
  const Sh = store().params.Sh_psi * MPA_PER_PSI;
  assert.ok(Math.abs(sus.ratio - sus.stress_MPa / Sh) <= 1e-9, 'ratio = S_L / Sh');
  assert.deepEqual(cs.ratios, ratioBySegment(cs.code, store().segments));
  assert.ok(cs.ratios.S1 >= sus.ratio, 'the heatmap takes the worst category');

  const report = useAppStore.getState().activeReportContext.result.report;
  assert.ok(report.codeStressTable?.length, 'the report carries the code table');
});

test('no source on the allowables: the stress shows, the ratio does not', async () => {
  cantilever();
  store().setCodeBasis({ source: '' });
  store().setCalcMethod('CODE_PCD');
  await lastCodeStressRun();
  const sus = store().codeStress.code.find((c) => c.id === 'SUS').rows[0];
  assert.ok(sus.stress_MPa > 0);
  assert.equal(sus.ratio, null);
  assert.equal(store().codeStress.ratios.S1, null);
});

test('Load cases (PCD) support loads: one shared solve, same code rows', async () => {
  loadMockModel(store(), 'l-bend');
  store().setCodeBasis({ source: 'Test basis: B31.3-2022 Table A-1, A106 B' });
  store().setSupportLoadMethod('LOAD_CASES_PCD');
  store().setCalcMethod('CODE_PCD');
  await lastBackgroundRun();
  const loads = useAppStore.getState().activeReportContext.result.supportLoads;
  assert.equal(store().codeStress.status, 'done');
  assert.deepEqual(store().codeStress.code, loads.loadCases.code);
  const ids = new Set(store().segments.map((s) => s.id));
  assert.deepEqual(Object.keys(store().codeStress.ratios).sort(), [...ids].sort(), 'every canvas segment gets a ratio; the elbow row counts for both legs');
  const elbow = Math.max(...store().codeStress.code.flatMap((c) => c.rows.filter((r) => r.segmentId === 'elbow B').map((r) => r.ratio ?? -1)));
  assert.ok(elbow > 0, 'the elbow has a ratio');
  assert.ok(store().codeStress.ratios.S1 >= elbow && store().codeStress.ratios.S2 >= elbow);
});

test('another Stress method clears the code stress', () => {
  store().setCalcMethod('PER_LEG');
  assert.equal(store().codeStress, null);
});

function captureWorkers(t) {
  const workers = [];
  const originalWorker = Object.getOwnPropertyDescriptor(globalThis, 'Worker');
  globalThis.Worker = class {
    postMessage(request) {
      this.request = structuredClone(request);
      workers.push(this);
    }

    terminate() { this.terminated = true; }

    fail(message) { this.onerror({ message }); }

    async reply(transform = (result) => result) {
      const { id, task, input } = this.request;
      const result = transform(await runTaskInline(task, input));
      this.onmessage({ data: structuredClone({ id, result }) });
      return result;
    }
  };
  t.after(() => {
    if (originalWorker) Object.defineProperty(globalThis, 'Worker', originalWorker);
    else delete globalThis.Worker;
  });
  return workers;
}

test('matching PCD selections run one task per movement edit and publish the two views together', async (t) => {
  loadMockModel(store(), 'l-bend');
  await lastBackgroundRun();
  useAnalysisStore.setState({ supportLoadMethod: 'LOAD_CASES_PCD', calcMethod: 'CODE_PCD' });
  const workers = captureWorkers(t);

  const readPublished = () => {
    const { codeStress, viewSupportLoads } = store();
    const reportLoads = useAppStore.getState().activeReportContext.result.supportLoads;
    assert.deepEqual(reportLoads, viewSupportLoads);
    assert.deepEqual(codeStress.code, viewSupportLoads.loadCases.code);
    const operating = viewSupportLoads.loadCases.cases.find((c) => c.id === 'OPE');
    assert.equal(codeStress.cases.find((c) => c.id === 'OPE').nodeDisplacements, operating.nodeDisplacements);
    return {
      movement: operating.nodeDisplacements.A.dx_mm,
      reaction: operating.rows.find((row) => row.nodeId === 'A').F_N,
      expansionStress: codeStress.code.find((c) => c.id === 'EXP').rows.find((row) => row.segmentId === 'S1').stress_MPa,
    };
  };

  const startMovement = (movement, expectedTaskCount) => {
    const revision = store().analysisRevision;
    store().setAnchorMovement('A', { x: movement });
    assert.equal(store().analysisRevision, revision + 1);
    assert.equal(workers.length, expectedTaskCount, 'stress and support loads must share one worker task');
    assert.equal(workers.at(-1).request.task, 'pcd-load-case-support-loads');
    return lastBackgroundRun();
  };

  const firstRun = startMovement(0.125, 1);
  await workers[0].reply();
  await firstRun;
  const first = readPublished();
  assert.equal(first.movement, 0.125 * 25.4);

  const splitPublications = [];
  const unsubscribe = useAnalysisStore.subscribe(({ analysisRevision, codeStress, viewSupportLoads }) => {
    const supportCases = viewSupportLoads?.loadCases?.cases;
    const stressDone = codeStress?.status === 'done';
    if (Boolean(supportCases?.length) !== stressDone || (stressDone && supportCases.some((supportCase) =>
      codeStress.cases.find((c) => c.id === supportCase.id)?.nodeDisplacements !== supportCase.nodeDisplacements))) {
      splitPublications.push(analysisRevision);
    }
  });
  t.after(unsubscribe);

  const olderRun = startMovement(0.625, 2);
  const currentRun = startMovement(0.375, 3);
  assert.equal(workers[1].terminated, true, 'the superseded worker was cancelled');
  await workers[2].reply();
  await currentRun;
  const current = readPublished();
  assert.equal(current.movement, 0.375 * 25.4);
  assert.notDeepEqual(current.reaction, first.reaction);
  assert.notEqual(current.expansionStress, first.expansionStress);

  // Deliver the superseded result even after termination, as if it had already been queued.
  await workers[1].reply();
  await olderRun;
  assert.deepEqual(readPublished(), current);
  assert.deepEqual(splitPublications, [], 'no subscriber may see movement, reactions and stress from different revisions');
});

test('a shared PCD worker transport failure allows rerunning the same input', async (t) => {
  loadMockModel(store(), 'l-bend');
  await lastBackgroundRun();
  useAnalysisStore.setState({ supportLoadMethod: 'LOAD_CASES_PCD', calcMethod: 'CODE_PCD' });
  const workers = captureWorkers(t);

  store().setAnchorMovement('A', { x: 0.5 });
  assert.equal(workers.length, 1);
  workers[0].fail('Worker disconnected');
  await lastBackgroundRun();
  const failedRevision = store().analysisRevision;
  assert.equal(store().backgroundRun.status, 'failed');
  assert.equal(store().viewSupportLoads.failed, true);
  assert.equal(store().codeStress.status, 'failed');
  assert.match(store().codeStress.message, /Worker disconnected/);

  store().runAnalysis();
  assert.equal(store().analysisRevision, failedRevision + 1);
  assert.equal(workers.length, 2, 'an identical retry must launch a new worker');
  assert.deepEqual(workers[1].request, workers[0].request);
  assert.equal(store().viewSupportLoads.pending, true);
  assert.equal(store().codeStress.status, 'running');
  await workers[1].reply();
  await lastBackgroundRun();

  const { backgroundRun, codeStress, viewSupportLoads } = store();
  assert.deepEqual(backgroundRun, { revision: failedRevision + 1, status: 'done' });
  assert.equal(codeStress.status, 'done');
  assert.deepEqual(codeStress.code, viewSupportLoads.loadCases.code);
  const operating = viewSupportLoads.loadCases.cases.find((c) => c.id === 'OPE');
  assert.equal(operating.nodeDisplacements.A.dx_mm, 0.5 * 25.4);
});

test('matching nozzle and flange bases project the same static PCD worker result', async (t) => {
  cantilever();
  const { nodes, segments } = store();
  const [pipe] = segments;
  useAnalysisStore.setState({
    nodes: {
      A: { ...nodes.A, nozzle: { vesselOD_in: 96, vesselThk_in: 0.75, radialAxis: 'X', vesselAxis: 'Z' } },
      B: { pos: [1000, 0, 0], type: 'free' },
      C: { pos: [1100, 0, 0], type: 'free' },
      D: nodes.B,
    },
    segments: [
      { ...pipe, endNode: 'B', length_mm: 1000, length_in: 1000 / 25.4 },
      { ...pipe, id: 'F1', compType: 'FLANGE', type: 'FLANGE', startNode: 'B', endNode: 'C', length_mm: 100, length_in: 100 / 25.4 },
      { ...pipe, id: 'S2', startNode: 'C', endNode: 'D', length_mm: L - 1100, length_in: (L - 1100) / 25.4 },
    ],
    supportLoadMethod: 'LOAD_CASES_PCD', calcMethod: 'CODE_PCD', nozzleLoadBasis: 'LOAD_CASES_PCD',
    flangeCheck: { basis: 'LOAD_CASES_PCD', perFlange: { F1: { G_mm: 125, rating_psi: 300 } } },
  });
  const workers = captureWorkers(t);

  store().runAnalysis();
  assert.deepEqual(workers.map(({ request }) => request.task), ['pcd-load-case-support-loads']);
  assert.equal(store().nozzleChecks, null);
  assert.equal(store().flangeChecks.pending, true);

  const loads = await workers[0].reply();
  await lastBackgroundRun();
  const { nozzleChecks, flangeChecks, codeStress } = store();
  const [nozzle] = nozzleChecks;
  const [flange] = flangeChecks.rows;
  assert.equal(nozzle.nodeId, 'A');
  assert.equal(nozzle.loads.basis, 'LOAD_CASES_PCD_OPE');
  assert.deepEqual(nozzle.loads.signed, loads.loadCases.anchors.A.operating);
  const reaction = loads.loadCases.cases.find((c) => c.id === 'OPE').rows.find((r) => r.nodeId === 'A');
  assert.ok(reaction.F_N.Z > 0, 'the anchor takes the pipe weight');
  assert.equal(nozzle.loads.signed.F_N.Z, -reaction.F_N.Z);
  assert.deepEqual(codeStress.code, loads.loadCases.code);

  assert.equal(flangeChecks.basis, 'LOAD_CASES_PCD');
  assert.deepEqual(flangeChecks, loads.flangeChecks);
  assert.equal(flange.segmentId, 'F1');
  assert.deepEqual(flange.cases.map((c) => c.caseId), loads.loadCases.cases.map((c) => c.id));
  const operating = flange.cases.find((c) => c.caseId === 'OPE');
  assert.ok(operating.M_Nm > 0, 'weight beyond the flange bends it');
  const section = loads.loadCases.cases.find((c) => c.id === 'OPE').sections.F1;
  assert.equal(operating.F_N, section.axial_N);
  assert.equal(operating.M_Nm, section.bending_Nmm / 1000);

  store().setNozzleLoadBasis('FRAME_PCD');
  assert.deepEqual(workers.map(({ request }) => request.task), ['pcd-load-case-support-loads', 'pcd-nozzle-frame-loads']);
  await workers[1].reply();
  await lastNozzleRun();
  assert.equal(store().nozzleChecks[0].loads.basis, 'FRAME_PCD_OPERATING');
  assert.deepEqual(store().flangeChecks, flangeChecks);
});

test('an unavailable OCC static case retries just the nozzle cases and retains the OCC failure', async (t) => {
  cantilever();
  const { nodes, loadCases } = store();
  useAnalysisStore.setState({
    nodes: { ...nodes, A: { ...nodes.A, nozzle: { vesselOD_in: 96, vesselThk_in: 0.75 } } },
    supportLoadMethod: 'LOAD_CASES_PCD', calcMethod: 'CODE_PCD', nozzleLoadBasis: 'LOAD_CASES_PCD',
    loadCases: { ...loadCases, occasional: { enabled: true, gx: 0.2, gy: 0, gz: 0 } },
  });
  const workers = captureWorkers(t);

  store().runAnalysis();
  assert.deepEqual(workers.map(({ request }) => request.task), ['pcd-load-case-support-loads']);
  const message = 'The OCC case could not be solved: equilibrium not reached.';
  await workers[0].reply((loads) => {
    assert.deepEqual(loads.loadCases.cases.map((c) => c.id), ['SUS', 'OPE', 'OCC']);
    return {
      ...loads,
      frame: null,
      loadCases: { status: 'UNDEFINED', failedCaseId: 'OCC', cases: [], anchors: {}, notes: [], message },
    };
  });
  await lastBackgroundRun();

  assert.deepEqual(workers.map(({ request }) => request.task), ['pcd-load-case-support-loads', 'pcd-load-case-nozzle-loads']);
  assert.equal(store().nozzleChecks, null);
  const fallback = await workers[1].reply();
  await lastNozzleRun();

  assert.deepEqual(fallback.cases.map((c) => c.id), ['SUS', 'OPE']);
  const [nozzle] = store().nozzleChecks;
  assert.equal(nozzle.loads.basis, 'LOAD_CASES_PCD_OPE');
  assert.deepEqual(nozzle.loads.signed, fallback.anchors.A.operating);
  const { supportLoads, nozzleChecks } = useAppStore.getState().activeReportContext.result;
  assert.equal(supportLoads.loadCases.status, 'UNDEFINED');
  assert.equal(supportLoads.loadCases.failedCaseId, 'OCC');
  assert.equal(supportLoads.loadCases.message, message);
  assert.deepEqual(nozzleChecks, store().nozzleChecks);

  store().runAnalysis();
  assert.equal(workers.length, 3, 'the cached static failure needs only the nozzle fallback');
  assert.equal(workers[2].request.task, 'pcd-load-case-nozzle-loads');
  await workers[2].reply();
  await lastNozzleRun();
  assert.equal(store().viewSupportLoads.loadCases.failedCaseId, 'OCC');
  assert.deepEqual(store().nozzleChecks, nozzleChecks);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { buildErrorCheck } from '../src/3d-analysis/model/errorCheck.js';

function pipe(id, startNode, endNode) {
  return {
    id, startNode, endNode, compType: 'PIPE', length_mm: 2540, length_in: 100,
    od_in: 6.625, wt_in: 0.280, material: 'A106-B', materialDensity_kg_m3: 7850,
    fluidDensity_kg_m3: 0,
  };
}

function model() {
  return {
    nodes: {
      A: { pos: [0, 0, 0], type: 'anchor' },
      B: { pos: [2540, 0, 0], type: 'elbow' },
      C: { pos: [2540, 2540, 0], type: 'anchor' },
    },
    segments: [pipe('AB', 'A', 'B'), pipe('BC', 'B', 'C')],
    verticalAxis: 'Z', calcMethod: 'PER_LEG', supportLoadMethod: 'THREE_MOMENT',
    params: { E_psi: 28e6, alpha_in_in_F: 6.5e-6, deltaT_F: 300 },
  };
}

function freezeTree(value) {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) freezeTree(child);
    Object.freeze(value);
  }
  return value;
}

const groupsFor = (report, code) => report.groups.filter(group => group.code === code);

test('3D Calc error check reads an anchored L-bend without solving or altering inputs', () => {
  const state = freezeTree(model());
  const snapshot = structuredClone(state);
  const result = buildErrorCheck(state);

  assert.deepEqual(result.model, { nodes: 3, members: 2, systems: 1, activeRestraints: 2 });
  assert.deepEqual(result.totals, { error: 0, warning: 0, info: 0 });
  assert.equal(result.runStatus, 'Not run');
  assert.deepEqual(state, snapshot);
});

test('a wall as thick as the pipe radius identifies the affected member', () => {
  const state = model();
  state.segments[1].wt_in = 3.3125;
  const result = buildErrorCheck(state);
  const [group] = groupsFor(result, 'GC3D_INVALID_PIPE_SECTION');

  assert.equal(result.totals.error, 1);
  assert.equal(group.level, 'error');
  assert.equal(group.stage, 'Model');
  assert.equal(group.category, 'Sections & materials');
  assert.deepEqual(group.findings.map(finding => finding.location), [{ kind: 'segment', id: 'BC' }]);
  assert.equal(group.findings[0].evidence.wt_in, 3.3125);
});

test('two member-bearing systems and an isolated node get different findings', () => {
  const state = model();
  state.nodes.D = { pos: [0, 5080, 0], type: 'free' };
  state.nodes.E = { pos: [2540, 5080, 0], type: 'free' };
  state.nodes.F = { pos: [0, 7620, 0], type: 'anchor' };
  state.segments.push(pipe('DE', 'D', 'E'));
  const result = buildErrorCheck(state);

  assert.deepEqual(result.model, { nodes: 6, members: 3, systems: 2, activeRestraints: 2 });
  const [systems] = groupsFor(result, 'DISCONNECTED_RUNS');
  assert.equal(systems.level, 'error');
  assert.deepEqual(systems.findings.map(finding => [finding.location.id, finding.evidence.memberCount]), [['AB', 2], ['DE', 1]]);
  const [isolated] = groupsFor(result, 'DISCONNECTED_NODE');
  assert.equal(isolated.level, 'warning');
  assert.deepEqual(isolated.findings.map(finding => finding.location), [{ kind: 'node', id: 'F' }]);
  assert.deepEqual(groupsFor(result, 'UNRESTRAINED_SYSTEM')[0].findings.map(finding => finding.location), [{ kind: 'segment', id: 'DE' }]);
});


test('disconnected system severity explicitly follows the selected calculation method', () => {
  const state=model();
  state.nodes.D={pos:[0,5080,0],type:'free'};
  state.nodes.E={pos:[2540,5080,0],type:'free'};
  state.segments.push(pipe('DE','D','E'));
  const quick=buildErrorCheck(state);
  const full=buildErrorCheck({...state,calcMethod:'CODE_PCD',supportLoadMethod:'LOAD_CASES_PCD'});
  const [q]=groupsFor(quick,'DISCONNECTED_RUNS');
  const [f]=groupsFor(full,'DISCONNECTED_RUNS');
  assert.equal(q.level,'error');
  assert.equal(f.level,'warning');
  assert.equal(q.findings.length,2);
  assert.equal(f.findings.length,2);
  assert.deepEqual(q.findings.map(x=>x.evidence),f.findings.map(x=>x.evidence));
  assert.ok(f.findings.every(x=>x.message.includes('per-leg screen needs a single system')));
  assert.equal(groupsFor(full,'UNRESTRAINED_SYSTEM')[0].level,'error');
});

test('unrestrained geometry is a warning for the screen and an error for a stiffness frame', () => {
  const state = model();
  state.nodes.A.type = 'free';
  state.nodes.C.type = 'free';

  const screen = buildErrorCheck(state);
  assert.equal(screen.model.activeRestraints, 0);
  assert.equal(screen.totals.error, 0);
  assert.equal(groupsFor(screen, 'NO_ANALYSIS_RESTRAINTS')[0].level, 'warning');

  const frame = buildErrorCheck({ ...state, supportLoadMethod: 'FRAME_PCD' });
  assert.equal(frame.totals.error, 1);
  const [group] = groupsFor(frame, 'NO_ANALYSIS_RESTRAINTS');
  assert.equal(group.level, 'error');
  assert.deepEqual(group.findings[0].location, { kind: 'segment', id: 'AB' });
});

test('import evidence survives Run deduplication and a worker diagnostic retains its stage', () => {
  const link = {
    severity: 'warn', code: 'ANALYSIS_SOURCE_REFERENCE_UNRESOLVED',
    message: 'B12 HREF branch-96 UNRESOLVED; no analytical connection inferred.',
    data: { branchId: 'B12', field: 'HREF', reference: 'branch-96' },
  };
  const worker = {
    severity: 'warn', code: 'SUPPORT_LOAD_MASS_UNRESOLVED', message: 'Review unresolved mass on AB.',
    data: { segmentId: 'AB' },
  };
  const state = {
    ...model(), importDiagnostics: [link], solverDiagnostics: [structuredClone(link)],
    runActivity: { status: 'done' }, overallResult: 'SCREENING_ONLY',
    supportLoads: { diagnostics: [worker] },
    sketcherInput: { revision: 7, scope: 'FULL_MODEL' }, sketchRevision: 8,
  };
  const result = buildErrorCheck(state);

  assert.equal(result.totals.warning, 2);
  assert.match(result.scopeLabel, /Sketch revision 7.*Upstream sketch changed/);
  assert.equal(result.runStatus, 'SCREENING_ONLY');
  const imported = groupsFor(result, link.code);
  assert.equal(imported.length, 1);
  assert.equal(imported[0].stage, 'Import');
  assert.equal(imported[0].findings.length, 1);
  assert.deepEqual(imported[0].findings[0].evidence, link.data);
  assert.equal(imported[0].findings[0].location, undefined);
  const published = groupsFor(result, worker.code);
  assert.equal(published[0].stage, 'Run');
  assert.deepEqual(published[0].findings[0].location, { kind: 'segment', id: 'AB' });
});

test('WT-01 S-14: a spring with no rate is an error for the frame methods and a warning for the screen', () => {
  const state = model();
  state.nodes.B = { pos: [2540, 0, 0], type: 'spring', supportType: 'spring', supportTag: 'S-06', spring_N_per_mm: null };
  const screen = buildErrorCheck(state);
  assert.equal(groupsFor(screen, 'SPRING_RATE_MISSING')[0].level, 'warning');
  const frame = buildErrorCheck({ ...state, supportLoadMethod: 'LOAD_CASES_PCD' });
  const [group] = groupsFor(frame, 'SPRING_RATE_MISSING');
  assert.equal(group.level, 'error'); assert.match(group.findings[0].message, /S-06.*no rate.*rigid/);
  state.nodes.B.spring_N_per_mm = 50;
  assert.equal(groupsFor(buildErrorCheck({ ...state, supportLoadMethod: 'LOAD_CASES_PCD' }), 'SPRING_RATE_MISSING').length, 0);
});

test('WT-01 S-13: PCD load cases at 0 pressure while members declare one is a warning', () => {
  const state = model();
  state.segments = state.segments.map(s => ({ ...s, designPressure_barg: 15 }));
  const pcd = { ...state, supportLoadMethod: 'LOAD_CASES_PCD' };
  const [group] = groupsFor(buildErrorCheck(pcd), 'LOAD_CASE_PRESSURE_ZERO');
  assert.equal(group.level, 'warning'); assert.match(group.findings[0].message, /0 pressure.*2 member\(s\).*15 barg/);
  assert.equal(groupsFor(buildErrorCheck({ ...pcd, loadCases: { pressure: { value: 15, unit: 'barg' } } }), 'LOAD_CASE_PRESSURE_ZERO').length, 0);
  assert.equal(groupsFor(buildErrorCheck({ ...pcd, loadCases: { pressure: { value: 0, unit: 'psig' }, useMemberProcess: true } }), 'LOAD_CASE_PRESSURE_ZERO').length, 0);
  assert.equal(groupsFor(buildErrorCheck(state), 'LOAD_CASE_PRESSURE_ZERO').length, 0, 'the per-leg screen with no flange does not use the case pressure');
});

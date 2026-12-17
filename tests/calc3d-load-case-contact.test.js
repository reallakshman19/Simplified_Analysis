// Load cases (PCD) with contact and friction (step S6a of docs/PLAN_3D_ONE_TAB_2026-12-10.md).
// The gates are hand statics and LOADCALC's three-moment method, not PCD's own fixtures.
import test from 'node:test';
import assert from 'node:assert/strict';
import { solveSupportLoads } from '../src/3d-analysis/solvers/supportLoadMethods.js';
import { solveLoadCaseSupportLoads } from '../src/3d-analysis/solvers/loadCaseSupportLoads.js';
import { solvePcdLoadCases } from '../src/3d-analysis/solvers/pcdLoadCases.js';
import { solvePcdFrameSupportLoads } from '../src/3d-analysis/solvers/pcdFrameSupportLoads.js';
import { segmentMass } from '../src/3d-analysis/solvers/segmentMass.js';
import { applyWeightDefaults } from '../src/3d-analysis/solvers/weightDefaults.js';
import { supportLoadOptionsOf } from '../src/3d-analysis/store/supportLoadOptions.js';
import { runTaskInline } from '../src/3d-analysis/run/tasks.js';
import { findMethod } from '../src/3d-analysis/methods/registry.js';
import { frameAnchorLoads } from '../src/core/solvers/gc3d/nozzleAnchorLoads.js';
import { useAnalysisStore } from '../src/3d-analysis/AnalysisStore.js';
import { useAppStore } from '../src/store/appStore.js';
import { MOCK_MODELS, loadMockModel } from '../src/3d-analysis/mockModels.js';

const pipe = { od_mm: 168.3, wall_mm: 7.11, materialDensity_kg_m3: 7850 }; // 6" Sch 40, empty, bare
const node = (id, x, y = 0, z = 0) => [id, { id, point: { x_mm: x, y_mm: y, z_mm: z } }];
const seg = (id, startNode, endNode, length_mm) => ({ id, type: 'PIPE', startNode, endNode, length_mm, pipe, contents: { fluidDensity_kg_m3: 0 }, insulation: { thickness_mm: 0 } });
const ALL = { x: true, y: true, z: true, rx: true, ry: true, rz: true };
const sup = (nodeId, type, restraint, extra = {}) => ({ id: `SUP-${nodeId}`, nodeId, type, restraint, ...extra });
const w = segmentMass(seg('w', 'a', 'b', 1000)).knownWeight_N / 1000; // N/mm
const COLD = { params: { E_psi: 29.5e6, alpha_in_in_F: 6.5e-6, deltaT_F: 0 } };
const near = (actual, expected, label, tol = 0.01) => assert.ok(Math.abs(actual - expected) <= tol, `${label}: ${actual} vs ${expected}`);
const row = (r, caseId, nodeId) => r.loadCases.cases.find((c) => c.id === caseId).rows.find((x) => x.nodeId === nodeId);
const at = (r, nodeId) => r.supportReactions.find((s) => s.nodeId === nodeId);

// Two spans, 8 m and 2 m, on three rests: the end rest would pull down, so it lifts off.
const twoSpan = () => ({
  nodes: Object.fromEntries([node('A', 0), node('B', 8000), node('C', 10000)]),
  segments: [seg('S1', 'A', 'B', 8000), seg('S2', 'B', 'C', 2000)],
  supports: [sup('A', 'rest', { x: true, y: true, z: true, rx: true }), sup('B', 'rest', { y: true, z: true }), sup('C', 'rest', { z: true })],
});

test('lift-off: the short end span lifts off; A and B match hand statics and three-moment', () => {
  const r = solveLoadCaseSupportLoads(twoSpan(), { cases: COLD });
  const RA = w * (8000 / 2 - 2000 ** 2 / (2 * 8000)), RB = w * 10000 - RA; // beam A-B with a 2 m overhang
  near(at(r, 'A').reaction_N, RA, 'A'); near(at(r, 'B').reaction_N, RB, 'B'); near(at(r, 'C').reaction_N, 0, 'C');
  assert.equal(at(r, 'C').released, true);
  assert.equal(row(r, 'SUS', 'C').state, 'lifted off');
  assert.ok(row(r, 'SUS', 'C').clearance_mm > 0);
  assert.ok(r.diagnostics.some((d) => d.code === 'SUPPORT_LOAD_LIFTS_OFF'));
  const tm = solveSupportLoads(twoSpan(), { method: 'THREE_MOMENT' });
  for (const id of ['A', 'B', 'C']) near(at(r, id).reaction_N, at(tm, id).reaction_N, `three-moment ${id}`, 0.01 * Math.max(1, Math.abs(at(tm, id).reaction_N)));
  // The two-way frame pulls C down instead.
  assert.ok(solvePcdFrameSupportLoads(twoSpan()).supportReactions.find((s) => s.nodeId === 'C').pullsDown);
});

test('gap: a rest with a gap the pipe never closes carries nothing; with no gap it carries one span (fixed ends)', () => {
  const model = (gap_mm) => ({
    nodes: Object.fromEntries([node('A', 0), node('B', 6000), node('C', 12000)]),
    segments: [seg('S1', 'A', 'B', 6000), seg('S2', 'B', 'C', 6000)],
    supports: [sup('A', 'anchor', ALL), sup('B', 'rest', { z: true }, { gap_mm }), sup('C', 'anchor', ALL)],
  });
  const closed = solveLoadCaseSupportLoads(model(0), { cases: COLD }), open = solveLoadCaseSupportLoads(model(100), { cases: COLD });
  near(at(closed, 'B').reaction_N, w * 6000, 'B, no gap'); near(at(closed, 'A').reaction_N, w * 3000, 'A, no gap');
  near(at(open, 'B').reaction_N, 0, 'B, 100 mm gap'); near(at(open, 'A').reaction_N, w * 6000, 'A, 100 mm gap');
  assert.equal(row(open, 'SUS', 'B').state, 'lifted off');
  near(row(open, 'SUS', 'B').gap_mm, 100, 'gap shown');
});

test('an open vertical rest still transfers line-stop and guide loads on a cantilever', async () => {
  const length = 6000, movementIn = 0.5;
  const params = { ...COLD.params, deltaT_F: 100 };
  const solve = (restraint) => runTaskInline('pcd-load-case-support-loads', {
    model: {
      nodes: Object.fromEntries([node('A', 0), node('B', length)]),
      segments: [seg('AB', 'A', 'B', length)],
      supports: [sup('A', 'anchor', ALL), sup('B', 'rest', { z: true, ...restraint }, { gap_mm: 100 })],
    },
    options: { verticalAxis: 'Z', cases: { params, movements_in: { A: { y: movementIn } } } },
  });
  const open = row(await solve({}), 'OPE', 'B');
  const restrained = row(await solve({ x: true, y: true }), 'OPE', 'B');
  for (const result of [open, restrained]) {
    assert.equal(result.state, 'lifted off');
    assert.equal(result.contactAxis, 'z');
    near(result.F_N.Z, 0, 'no vertical reaction');
  }
  assert.deepEqual(open.fixedDofs, []);
  assert.deepEqual(restrained.fixedDofs, ['x', 'y']);

  const E = params.E_psi * 0.006894757293168;
  const strain = params.alpha_in_in_F * params.deltaT_F;
  const delta = movementIn * 25.4;
  const bore = pipe.od_mm - 2 * pipe.wall_mm;
  const area = Math.PI * (pipe.od_mm ** 2 - bore ** 2) / 4;
  const inertia = Math.PI * (pipe.od_mm ** 4 - bore ** 4) / 64;
  near(open.move_mm.X, strain * length, 'free thermal expansion');
  near(open.move_mm.Y, delta, 'free lateral translation');
  near(restrained.move_mm.X, 0, 'line stop suppresses axial movement');
  near(restrained.move_mm.Y, 0, 'guide suppresses lateral movement');
  near(restrained.F_N.X, -E * area * strain, 'line-stop reaction');
  near(restrained.F_N.Y, -3 * E * inertia * delta / length ** 3, 'guide reaction');
});

test('friction: in OPE each rest slides with mu x N, and the anchor takes their sum', () => {
  const mu = 0.3;
  const model = {
    nodes: Object.fromEntries([node('A', 0), node('B', 3000), node('C', 6000), node('D', 9000)]),
    segments: [seg('S1', 'A', 'B', 3000), seg('S2', 'B', 'C', 3000), seg('S3', 'C', 'D', 3000)],
    supports: [sup('A', 'anchor', ALL), ...['B', 'C', 'D'].map((id) => sup(id, 'rest', { y: true, z: true }, { frictionFactor: mu }))],
  };
  const r = solveLoadCaseSupportLoads(model, { cases: { params: { E_psi: 29.5e6, alpha_in_in_F: 6.5e-6, deltaT_F: 300 } } });
  let sum = 0;
  for (const id of ['B', 'C', 'D']) {
    const ope = row(r, 'OPE', id);
    assert.equal(ope.state, 'sliding', id);
    assert.deepEqual(ope.fixedDofs, ['y', 'z'], 'sliding friction does not fix X');
    near(Math.abs(ope.F_N.X), mu * ope.F_N.Z, `friction ${id}`, 1e-6 * ope.F_N.Z);
    assert.ok(ope.F_N.X < 0, `${id} friction resists the growth (+X)`);
    assert.ok(ope.move_mm.X > 0, `${id} grows away from the anchor`);
    sum += ope.F_N.X;
  }
  near(row(r, 'OPE', 'A').F_N.X, -sum, 'anchor takes the sum', 1e-6);
  near(r.summary.totalReaction_N, w * 9000, 'SUS total = weight');

  const without = solveLoadCaseSupportLoads(model, { cases: {
    params: { E_psi: 29.5e6, alpha_in_in_F: 6.5e-6, deltaT_F: 300 }, includeFriction: false,
  } });
  assert.equal(without.loadCases.includeFriction, false);
  for (const id of ['B', 'C', 'D']) {
    const solved = row(without, 'OPE', id);
    near(solved.F_N.X, 0, `${id} frictionless axial reaction`);
    near(solved.F_N.Z, row(r, 'OPE', id).F_N.Z, `${id} retains bearing load`);
    assert.deepEqual(solved.fixedDofs, ['y', 'z']);
  }
  assert.ok(model.supports.slice(1).every(support => support.frictionFactor === mu));
});

test('OCC: a 0.2 g load along X goes to the anchor when the rests have no friction', () => {
  const model = {
    nodes: Object.fromEntries([node('A', 0), node('B', 6000), node('C', 12000)]),
    segments: [seg('S1', 'A', 'B', 6000), seg('S2', 'B', 'C', 6000)],
    supports: [sup('A', 'anchor', ALL), sup('B', 'rest', { y: true, z: true }), sup('C', 'rest', { y: true, z: true })],
  };
  const r = solveLoadCaseSupportLoads(model, { cases: { ...COLD, occasional: { enabled: true, gx: 0.2, gy: 0, gz: 0 } } });
  assert.deepEqual(r.loadCases.cases.map((c) => c.id), ['SUS', 'OPE', 'OCC']);
  near(row(r, 'OCC', 'A').F_N.X, -0.2 * w * 12000, 'anchor Fx');
  for (const id of ['A', 'B', 'C']) near(row(r, 'OCC', id).F_N.Z, row(r, 'SUS', id).F_N.Z, `OCC vertical = SUS at ${id}`, 1e-6);
});

test('every mock: with no friction and no lift-off, SUS equals the Frame (PCD) weight case (BM-01 has rests and guides)', () => {
  const compared = [];
  for (const mock of MOCK_MODELS) {
    loadMockModel(useAnalysisStore.getState(), mock.id);
    const s = useAnalysisStore.getState(), raw = useAppStore.getState().activeReportContext.input.model;
    const filled = s.weightDefaults?.enabled ? applyWeightDefaults(raw, s.weightDefaults).model : raw;
    const model = { ...filled, supports: filled.supports.map((x) => ({ ...x, frictionFactor: null, gap_mm: null })) };
    const frame = solvePcdFrameSupportLoads(model, { verticalAxis: s.verticalAxis });
    if (frame.supportReactions.some((x) => x.pullsDown)) continue;
    // An elastic support redistributes weight when the pipe modulus changes.
    // Match the legacy weight frame's modulus and corner geometry for this comparison.
    const params = { ...s.params, E_psi: frame.frame.modulusMPa / 0.006894757293168 };
    const r = solveLoadCaseSupportLoads(model, { verticalAxis: s.verticalAxis,
      cases: { params, elbows: 'CHORDS', pressureAxialBasis: 'MEMBRANE_ONLY' } });
    for (const f of frame.supportReactions) near(at(r, f.nodeId).knownReaction_N, f.knownReaction_N, `${mock.id} ${f.supportId}`, 1e-6 * Math.max(1, Math.abs(f.knownReaction_N)) + 1e-3);
    assert.ok(frame.summary.knownReaction_N > 0, `${mock.id} has weight`);
    compared.push(mock.id);
  }
  assert.ok(compared.includes('bm01') && compared.length >= 5, `compared ${compared}`);
});

test('nozzle basis: the OPE anchor loads carry their own basis; OPE − SUS is kept', () => {
  const model = {
    nodes: Object.fromEntries([node('A', 0), node('B', 6000), node('C', 6000, 4000)]),
    segments: [seg('S1', 'A', 'B', 6000), seg('S2', 'B', 'C', 4000)],
    supports: [sup('A', 'anchor', ALL), sup('B', 'rest', { z: true }, { frictionFactor: 0.3 }), sup('C', 'anchor', ALL)],
  };
  // Frame (PCD) draws corners as chords, so Load cases (PCD) is compared with sharp corners.
  const run = solvePcdLoadCases(model, { params: { E_psi: 29.5e6, alpha_in_in_F: 6.5e-6, deltaT_F: 200 }, elbows: 'CHORDS' });
  assert.equal(run.status, 'CALCULATED');
  const loads = frameAnchorLoads('A', run);
  assert.equal(loads.basis, 'LOAD_CASES_PCD_OPE');
  const ope = row({ loadCases: run }, 'OPE', 'A'), sus = row({ loadCases: run }, 'SUS', 'A');
  near(loads.signed.F_N.X, -ope.F_N.X, 'load on the anchor = minus the reaction', 1e-6);
  near(loads.heatOnly.F_lbf.Z, -(ope.F_N.Z - sus.F_N.Z) / 4.4482216152605, 'OPE − SUS', 1e-6);
});

test('wiring: the method is a background Solver; only it adds case inputs to the cache key; the worker task runs', async () => {
  assert.equal(findMethod('supportLoad', 'LOAD_CASES_PCD').group, 'Solver');
  const state = { supportLoadMethod: 'THREE_MOMENT', verticalAxis: 'Z', weightDefaults: null, params: { E_psi: 1 }, nodes: {}, loadCases: null };
  assert.deepEqual(supportLoadOptionsOf(state), { method: 'THREE_MOMENT', verticalAxis: 'Z', weightDefaults: null });
  const options = supportLoadOptionsOf({ ...state, supportLoadMethod: 'LOAD_CASES_PCD', nodes: { A: { imposedMovement_in: { x: 1 } } }, loadCases: { occasional: { enabled: true, gx: 0.1 } } });
  assert.deepEqual(options.cases.movements_in, { A: { x: 1 } });
  assert.equal(options.cases.occasional.gx, 0.1);
  assert.equal(solveSupportLoads(twoSpan(), { method: 'LOAD_CASES_PCD' }).pending, true);
  const done = await runTaskInline('pcd-load-case-support-loads', { model: twoSpan(), options: { method: 'LOAD_CASES_PCD', verticalAxis: 'Z', cases: COLD } });
  assert.equal(at(done, 'C').released, true);
});

test('per-case friction: zero and half change only tangential friction; one reproduces the legacy solve', () => {
  const model={
    nodes:Object.fromEntries([node('A',0),node('B',3000),node('C',6000),node('D',9000)]),
    segments:[seg('S1','A','B',3000),seg('S2','B','C',3000),seg('S3','C','D',3000)],
    supports:[sup('A','anchor',ALL),...['B','C','D'].map(id=>sup(id,'rest',{y:true,z:true},{frictionFactor:.3}))],
  };
  const cases={params:{...COLD.params,deltaT_F:300}};
  const solve=f=>solveLoadCaseSupportLoads(model,{cases:{...cases,...(f===undefined?{}:{frictionMultipliers:{OPE:f}})}});
  const legacy=solve(), one=solve(1), zero=solve(0), half=solve(.5);
  const read=(r,id)=>r.loadCases.cases.find(c=>c.id===id);
  assert.deepEqual(read(one,'OPE').rows,read(legacy,'OPE').rows);
  assert.deepEqual(read(one,'OPE').nodeDisplacements,read(legacy,'OPE').nodeDisplacements);
  assert.deepEqual(read(zero,'SUS'),read(legacy,'SUS'),'SUS unchanged by OPE override');
  assert.deepEqual(read(zero,'OPE').friction,{override:0,applied:0,contacts:3});
  for(const id of ['B','C','D']){
    const ref=row(legacy,'OPE',id), stopped=row(zero,'OPE',id), reduced=row(half,'OPE',id);
    assert.ok(ref.F_N.Z>0);
    near(stopped.F_N.Z,ref.F_N.Z,id+' retains normal load');
    near(stopped.F_N.X,0,id+' tangential force off');
    near(reduced.F_N.X,-.15*reduced.F_N.Z,id+' half-friction cap');
    assert.notEqual(stopped.state,'lifted off');
  }
  assert.equal(model.supports[1].frictionFactor,.3);
  const overhang=twoSpan();overhang.supports[2].frictionFactor=.3;
  const result=solveLoadCaseSupportLoads(overhang,{cases:{...COLD,frictionMultipliers:{SUS:0}}});
  assert.equal(row(result,'SUS','C').state,'lifted off');
  near(row(result,'SUS','C').F_N.Z,0,'open support carries no normal force');
});

test('finite tangential stiffness reaches the PCD worker, with an independent elastic-stick check and zero multiplier', async () => {
  const model={
    nodes:Object.fromEntries([node('A',0),node('B',3000)]),
    segments:[seg('S1','A','B',3000)],
    supports:[sup('A','anchor',ALL),sup('B','rest',{y:true,z:true},{frictionFactor:.3})],
  };
  const k=300;
  const go=(f,deltaT_F)=>runTaskInline('pcd-load-case-support-loads',{
    model,options:{method:'LOAD_CASES_PCD',verticalAxis:'Z',cases:{
      params:{...COLD.params,deltaT_F},tangentialStiffnessNPerMm:k,frictionMultipliers:{OPE:f}
    }}
  });
  const r=await go(1,.1), ope=row(r,'OPE','B'), c=r.loadCases.cases.find(c=>c.id==='OPE');
  assert.equal(c.contact.converged,true);
  assert.ok(ope.F_N.Z>0 && ope.move_mm.X>0);
  near(ope.F_N.X,-k*ope.move_mm.X,'elastic stick load',1e-6);
  assert.ok(Math.abs(ope.F_N.X)<.3*ope.F_N.Z);
  assert.equal(c.tangentialStiffness.appliedNPerMm,k);
  const off=await go(0,.1), no=row(off,'OPE','B');
  near(no.F_N.Z,ope.F_N.Z,'no change to normal load');
  near(no.F_N.X,0,'explicit zero overrides the shear law');
  assert.equal(off.loadCases.cases.find(c=>c.id==='OPE').tangentialStiffness.appliedNPerMm,null);
});

test('finite friction: independent stick, circular sliding, reversal and lift-off statics', async () => {
  const {solveGeneralContact}=await import('../src/vendors/pcd/src/engine/frame/generalContact.js');
  const K=Array.from({length:6},(_,i)=>Array.from({length:6},(_,j)=>i===j?100:0));
  const fixed=new Map([[3,0],[4,0],[5,0]]);
  const problem={K,fixed,spring:Array(6).fill(0),nodes:[{id:'B'}],useSparse:false};
  const settings={tangentialStiffnessNPerMm:300,contacts:[{id:'R',nodeId:'B',axis:'z',frictionCoefficient:.3}]};
  const solve=(fx,fy,fz,extra={})=>solveGeneralContact({...problem,rhs:[fx,fy,fz,0,0,0],settings:{...settings,...extra}});
  const r=solve(20,0,-100);assert.ok(r.contact.converged);
  near(r.u[0],.05,'stick displacement',1e-8);
  near(r.contact.records[0].frictionGlobalN[0],-15,'stick force',1e-7);
  const slid=solve(56,42,-100);assert.ok(slid.contact.converged);
  near(slid.u[0],.32,'sliding x',1e-7);near(slid.u[1],.24,'sliding y',1e-7);
  near(slid.contact.records[0].frictionGlobalN[0],-24,'disk Fx',1e-6);
  near(slid.contact.records[0].frictionGlobalN[1],-18,'disk Fy',1e-6);
  const path=solveGeneralContact({...problem,mechanical:[70,0,0,0,0,0],rhs:[70,0,-100,0,0,0],settings:{...settings,contactLoadStages:[{id:'forward',m:1,t:1,steps:1},{id:'reverse',m:1/7,t:1,steps:1}]}});
  assert.ok(path.contact.converged);
  near(path.contact.history.checkpoints[0].displacement[0],.4,'forward slide',1e-7);
  near(path.contact.history.checkpoints[1].displacement[0],.25,'reverse stick from plastic reference',1e-7);
  near(path.contact.records[0].frictionGlobalN[0],15,'reversed friction',1e-6);
  near(path.contact.history.frictionWorkEstimateNmm,9,'plastic work only',1e-6);
  const open=solve(20,0,100);assert.ok(open.contact.converged);
  assert.equal(open.contact.records[0].mode,'OPEN');
  assert.deepEqual(open.contact.records[0].frictionGlobalN,[0,0,0]);
  near(open.u[0],.2,'open tangential movement',1e-8);
});

test('bilateral friction keeps the normal hold under signed reversal and respects the cap in both directions', async () => {
  const {solveGeneralContact}=await import('../src/vendors/pcd/src/engine/frame/generalContact.js');
  const {projectContactResults}=await import('../src/vendors/pcd/src/engine/frame/supportResultProjection.js');
  const K=Array.from({length:6},(_,i)=>Array.from({length:6},(_,j)=>i===j?100:0));
  const fixed=new Map([[3,0],[4,0],[5,0],[1,2]]); // a guided, imposed lateral displacement is not a second friction DOF
  const problem={K,fixed,spring:Array(6).fill(0),nodes:[{id:'B'}],useSparse:false};
  const solve=(fx,fz,mu,kt=300)=>solveGeneralContact({...problem,rhs:[fx,0,fz,0,0,0],settings:{
    ...(kt==null?{}:{tangentialStiffnessNPerMm:kt}),
    contacts:[{id:'R',nodeId:'B',axis:'z',bilateral:true,frictionCoefficient:mu}]
  }});
  for(const fz of [-100,100]){
    const result=solve(70,fz,.3),r=result.contact.records[0];
    assert.ok(result.contact.converged);
    assert.equal(r.mode,'SLIP');assert.ok(r.active&&r.bilateral);
    near(r.normalReactionN,-fz,'signed normal load');
    near(result.u[2],0,'normal cannot open');
    near(r.frictionLimitN,30,'cap from magnitude');
    near(r.frictionGlobalN[0],-30,'sliding tangent load');
    near(r.frictionGlobalN[1],0,'imposed guide axis carries its own load');
    near(result.u[0],.4,'sliding motion');
    const {residual}=projectContactResults([r]);
    near(residual.normalN,0,'signed support is not a unilateral violation');
    near(residual.coneN,0,'Coulomb disk excess');
  }
  const elastic=solve(20,100,.3).contact.records[0];
  assert.equal(elastic.mode,'STICK'); near(elastic.frictionN[0],-15,'finite stick under reverse normal');
  const legacy=solve(20,100,.3,null);
  assert.equal(legacy.contact.records[0].mode,'STICK');
  near(legacy.u[0],0,'no new stiffness default');
  near(legacy.contact.records[0].frictionN[0],-20,'rigid stick reaction');
  const unloaded=solve(70,0,.3),disabled=solve(70,100,0);
  for(const result of [unloaded,disabled]){
    const r=result.contact.records[0];
    assert.ok(result.contact.converged&&r.active);
    near(r.frictionGlobalN[0],0,'no friction without load or without coefficient');
    near(result.u[0],.7,'friction-free translation');
    near(result.u[2],0,'bilateral hold retained');
  }
});

test('imported bilateral through PCD worker stays held where a one-way rest lifts under net upward loading', async () => {
  const model=twoSpan();
  model.supports[2].frictionFactor=.3;
  model.supports[2].bilateralVerticalAxis='Z';
  const r=await runTaskInline('pcd-load-case-support-loads',{
    model,options:{method:'LOAD_CASES_PCD',verticalAxis:'Z',cases:{
      ...COLD,tangentialStiffnessNPerMm:300,frictionMultipliers:{SUS:0,OPE:1}
    }},
  });
  const cases=r.loadCases.cases;
  for(const c of cases){
    const hit=c.contact.states.find(s=>s.nodeId==='C');
    assert.ok(c.contact.converged&&hit?.bilateral);
    assert.ok(hit.normalReaction_N<0);
    near(hit.normalMagnitude_N,-hit.normalReaction_N,'reported normal magnitude');
    near(row(r,c.id,'C').move_mm.Z,0,'two-way vertical displacement');
    assert.notEqual(row(r,c.id,'C').state,'lifted off');
  }
  near(cases[0].contact.states.find(s=>s.nodeId==='C').frictionLimit_N,0,'SUS friction-off');
  assert.ok(cases[1].contact.states.find(s=>s.nodeId==='C').frictionLimit_N>0);
});
test('coupled bilateral friction resolves both signed normal magnitudes together and is order invariant', async()=>{
  const {solveGeneralContact}=await import('../src/vendors/pcd/src/engine/frame/generalContact.js');
  const K=Array.from({length:12},(_,i)=>Array.from({length:12},(_,j)=>i===j?100:0));
  K[2][6]=K[6][2]=30; // B translation changes A's positive normal reaction
  K[8][0]=K[0][8]=40; // A translation changes B's negative normal reaction
  const fixed=new Map([1,3,4,5,7,9,10,11].map(d=>[d,0]));
  const contacts=['A','B'].map(id=>({id,nodeId:id,axis:'z',frictionCoefficient:.3,bilateral:true}));
  const solve=rows=>solveGeneralContact({K,fixed,spring:Array(12).fill(0),nodes:[{id:'A'},{id:'B'}],useSparse:false,
    rhs:[80,0,-150,0,0,0,60,0,100,0,0,0],settings:{contacts:rows,tangentialStiffnessNPerMm:300,traceCoupledFriction:true}});
  // Both contacts slide. Equilibrium gives 100A+9B=35; -12A+100B=30.
  const a=3230/10108,b=3420/10108;
  for(const rows of [contacts,[...contacts].reverse()]){
    const result=solve(rows),q=result.contact, byId=Object.fromEntries(q.records.map(r=>[r.id,r]));
    assert.ok(q.converged&&q.coupledFriction.accepted);
    assert.equal(q.coupledFriction.linearInfluenceColumns,2,'fixed tangents excluded');
    near(result.u[0],a,'coupled A displacement',1e-8);
    near(result.u[6],b,'coupled B displacement',1e-8);
    near(byId.A.normalReactionN,150+30*b,'positive signed reaction',1e-7);
    near(byId.B.normalReactionN,-100+40*a,'negative signed reaction',1e-7);
    for(const hit of Object.values(byId)){
      assert.equal(hit.mode,'SLIP');
      near(Math.abs(hit.frictionGlobalN[0]),.3*Math.abs(hit.normalReactionN),'final cone at current normal',1e-7);
    }
  }
});

test('zero-friction independent bilateral holds use member equilibrium without a tangent solve', async()=>{
  const {solveGeneralContact}=await import('../src/vendors/pcd/src/engine/frame/generalContact.js');
  const K=Array.from({length:6},(_,i)=>Array.from({length:6},(_,j)=>i===j?100:0));
  const refine=(u,low,rhs,_spring,free)=>{
    const physical=u.map((x,i)=>[100*x,100*low[i]]);
    const residual=physical.map((x,i)=>free.includes(i)?x[0]+x[1]-rhs[i]:0);
    const forceN=Math.max(...residual.map(Math.abs));
    return {physical,residual,forceN,momentNmm:0,max:forceN};
  };
  const r=solveGeneralContact({K,rhs:[70,0,100,0,0,0],fixed:new Map([[1,0],[3,0],[4,0],[5,0]]),
    spring:Array(6).fill(0),nodes:[{id:'A'}],useSparse:false,refine,
    settings:{contacts:[{id:'rest',nodeId:'A',axis:'z',bilateral:true,frictionCoefficient:0}],
      elasticResidualTolerance:1e-8}});
  assert.equal(r.refinement.method,'MEMBER_DEFORMATION_RESIDUAL');
  assert.ok(r.contact.converged);
  assert.equal(r.contact.iterations,1);
  assert.equal(r.contact.coupledFriction,undefined);
  near(r.u[0],.7,'free tangent motion');
  near(r.u[2],0,'held normal displacement');
  near(r.contact.records[0].normalReactionN,-100,'signed normal reaction');
  assert.deepEqual(r.contact.records[0].frictionGlobalN,[0,0,0]);
});

// Step S2 of docs/PLAN_3D_ONE_TAB_2026-12-10.md: the vendored PCD frame solver, run through
// src/core/pcd/pcdApi.js, against closed-form beam results worked by hand (not PCD's own
// fixtures). 6" Sch 40 pipe: OD 168.3 mm, wall 7.11 mm, E = 200,000 MPa.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { runPcdSolver, pcdSolverIds, createPipeDataDb, fromCsv, enrichWithPipeData, resolveConnectivity, toCanonicalGeometry } from '../src/core/pcd/pcdApi.js';

const OD = 168.3, WALL = 7.11, E = 200000, ID = OD - 2 * WALL;
const I = (Math.PI / 64) * (OD ** 4 - ID ** 4); // 11,716,231 mm⁴
const A = (Math.PI / 4) * (OD ** 2 - ID ** 2); // 3,600.46 mm²
const seg = (id, startNodeId, endNodeId, massKgPerM = 0) => ({ id, type: 'PIPE', startNodeId, endNodeId, diameter: OD, thickness: WALL, material: 'Carbon Steel', meta: { massKgPerM } });
const node = (id, x, restraint) => ({ id, x, y: 0, z: 0, ...(restraint ? { restraint } : {}) });
const held = (dofs) => Object.fromEntries(['x', 'y', 'z', 'rx', 'ry', 'rz'].map((k) => [k, dofs.includes(k)]));
const BASE = { accelerationMmS2: [0, 0, 0], modulusMPa: E, shearModulusMPa: 80000, thermalStrain: 0, thermalEnabled: false };
const near = (actual, expected, label, rel = 1e-9) => assert.ok(Math.abs(actual - expected) <= rel * Math.max(1, Math.abs(expected)), `${label}: ${actual} vs ${expected}`);
const frame = (geometry, settings) => {
  const r = runPcdSolver('spatial-frame-3d', { geometry: { unit: 'mm', ...geometry }, settings: { ...BASE, ...settings } });
  assert.equal(r.status, 'CALCULATED', JSON.stringify(r.warnings));
  return r.results.nodeResults;
};

test('cantilever, tip load P: deflection PL³/3EI, anchor reaction P and moment PL', () => {
  const P = 1000, L = 3000;
  const n = frame({ nodes: [node('A', 0, 'ANCHOR'), node('B', L)], segments: [seg('P', 'A', 'B')] }, { nodeOverrides: { B: { loads: { z: -P } } } });
  near(n.B.displacement[2], -(P * L ** 3) / (3 * E * I), 'tip deflection (3.8408 mm)');
  near(n.A.reaction[2], P, 'vertical reaction');
  near(Math.abs(n.A.reaction[4]), P * L, 'fixed-end moment');
});

test('two equal spans under self-weight: 3/8, 10/8, 3/8 of wL', () => {
  const L = 6000, w = 10 * 10000 / 1e3 / 1e3; // 10 kg/m at 10 m/s² = 0.1 N/mm
  const n = frame(
    { nodes: [node('A', 0), node('B', L), node('C', 2 * L)], segments: [seg('S1', 'A', 'B', 10), seg('S2', 'B', 'C', 10)] },
    { accelerationMmS2: [0, 0, -10000], nodeOverrides: { A: { restraint: held(['x', 'y', 'z', 'rx']) }, B: { restraint: held(['y', 'z']) }, C: { restraint: held(['y', 'z']) } } },
  );
  near(n.A.reaction[2], (3 / 8) * w * L, 'end A (225 N)');
  near(n.B.reaction[2], (10 / 8) * w * L, 'middle B (750 N)');
  near(n.C.reaction[2], (3 / 8) * w * L, 'end C (225 N)');
});

test('pipe anchored at both ends, heated: axial force E·A·ε', () => {
  const strain = 0.001;
  const n = frame({ nodes: [node('A', 0, 'ANCHOR'), node('B', 6000, 'ANCHOR')], segments: [seg('P', 'A', 'B')] }, { thermalEnabled: true, thermalStrain: strain });
  near(Math.abs(n.A.reaction[0]), E * A * strain, 'axial force (720,091 N)');
  near(n.A.reaction[0], -n.B.reaction[0], 'equal and opposite');
});

test('guided cantilever, end rotations held, lateral load P: deflection PL³/12EI, end moments PL/2', () => {
  const P = 1000, L = 3000;
  const n = frame({ nodes: [node('A', 0, 'ANCHOR'), node('B', L)], segments: [seg('P', 'A', 'B')] }, { nodeOverrides: { B: { restraint: held(['rx', 'ry', 'rz']), loads: { y: P } } } });
  near(n.B.displacement[1], (P * L ** 3) / (12 * E * I), 'guided deflection (0.9602 mm)');
  near(Math.abs(n.A.reaction[5]), (P * L) / 2, 'moment at A');
  near(Math.abs(n.B.reaction[5]), (P * L) / 2, 'moment at B');
});

test('the gate exposes the data API and the solvers 3D Calc will use', () => {
  for (const fn of [createPipeDataDb, fromCsv, enrichWithPipeData, resolveConnectivity, toCanonicalGeometry, runPcdSolver]) assert.equal(typeof fn, 'function');
  const ids = pcdSolverIds();
  for (const id of ['spatial-frame-3d', 'piping-load-cases', 'physical-flexibility-3d', 'physical-flexibility-cases']) assert.ok(ids.includes(id), id);
});

// pcdFlangeData.js holds only the static JSON imports, so the flange tables stay out of the
// main chunk; pcdApi.js is still the one way in (it loads that file lazily).
const PCD_GATE = new Set(['src/core/pcd/pcdApi.js', 'src/core/pcd/pcdFlangeData.js']);

test('only the src/core/pcd gate files import from the vendored PCD folder', () => {
  const offenders = [];
  const dataUsers = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) { if (!p.endsWith(join('src', 'vendors'))) walk(p); continue; }
      if (!/\.(js|jsx|mjs)$/.test(name)) continue;
      const rel = relative(process.cwd(), p).split(sep).join('/');
      const text = readFileSync(p, 'utf8');
      if (!PCD_GATE.has(rel) && /vendors\/pcd\//.test(text)) offenders.push(rel);
      if (rel !== 'src/core/pcd/pcdApi.js' && /pcdFlangeData/.test(text) && rel !== 'src/core/pcd/pcdFlangeData.js') dataUsers.push(rel);
    }
  };
  walk(join(process.cwd(), 'src'));
  assert.deepEqual(offenders, []);
  assert.deepEqual(dataUsers, [], 'only pcdApi.js may load pcdFlangeData.js');
});

test('declared 90 degree elbow free state matches independent endpoint movement at two mesh sizes',()=>{
  const radius=250,pressure=4,nu=.3,ri=ID/2;
  const ratio=Math.PI*pressure*ri**4*((1-nu)+.75*(2-nu)*(ri/radius)**2)/(E*I);
  // Initial LFEA a=+Y and c=-X, so b=c cross a=-Z (opposite the sweep normal).
  const expected=[ratio*radius*(Math.PI/2-1),ratio*radius,0,0,0,-ratio*Math.PI/2];
  const make=(mode,angle,source=true,p=pressure)=>{
    const geometry={unit:'mm',nodes:[{...node('A',radius,'ANCHOR')},{id:'B',x:0,y:radius,z:0}],
      segments:[{...seg('BEND','A','B'),type:'ELBOW',meta:{massKg:0,
        arc:{centerMm:[0,0,0],normal:[0,0,1],sweepRad:Math.PI/2},
        ...(source?{elbow:{sourceElbowId:'declared'}}:{}),
        pressure:{internalMPa:p,axialBasis:'CLOSED_END_EXTENSION'}}}]};
    return runPcdSolver('spatial-frame-3d',{geometry,settings:{...BASE,poisson:nu,bourdonMode:mode,arcMaxAngleDeg:angle,elasticResidualTolerance:1e-8}});
  };
  for(const angle of [5,15]){
    const r=make('TRANSLATION_AND_ROTATION',angle);
    assert.ok(r.results?.nodeResults?.B,JSON.stringify(r.warnings));
    r.results.nodeResults.B.displacement.forEach((x,i)=>near(x,expected[i],'free elbow DOF '+i,1e-8));
    for(const e of Object.values(r.results.elementResults)){
      assert.equal(e.bourdonOpeningApplied,true);
      assert.ok(e.localEndForces.every(x=>Math.abs(x)<1e-5));
      assert.equal(e.pressureStrain,0);
      assert.equal(e.pressure.extensionStrain,0);
    }
  }
  const legacy=make(undefined,15,false),nonDeclared=make('TRANSLATION_AND_ROTATION',15,false);
  assert.deepEqual(legacy.results.nodeResults,nonDeclared.results.nodeResults);
  const noPressure=make('TRANSLATION_AND_ROTATION',15,true,0);
  assert.ok(Object.values(noPressure.results.elementResults).every(e=>!e.bourdonOpeningApplied));
});

test('source tee offset and directional spring recover independent deflection and endpoint moments',()=>{
  const L=1000,a=120,P=1200,k=2.1e8,ell=L-a;
  const geometry={unit:'mm',nodes:[node('A',0,'ANCHOR'),node('B',L)],
    segments:[{...seg('BR','A','B'),meta:{massKg:0,sourceTeeEnd:{nodeId:'A',branchId:'BR',end:'START',
      offsetMm:[a,0,0],referenceY:[0,1,0],spring_NmmPerRad:k,source:'Analytical'}}}]};
  const settings={...BASE,elasticResidualTolerance:1e-8};
  const r=runPcdSolver('spatial-frame-3d',{geometry,settings:{...settings,nodeOverrides:{B:{loads:{z:-P}}}}});
  assert.ok(r.results?.elementResults?.BR,JSON.stringify(r.warnings));
  const e=r.results.elementResults.BR;
  near(r.results.nodeResults.B.displacement[2],-(P*ell**3/(3*E*I)+P*ell**2/k),'tip deflection',1e-8);
  near(Math.abs(r.results.nodeResults.A.reaction[4]),P*L,'joint reaction moment');
  near(Math.abs(e.localEndForces[4]),P*L,'centreline reaction moment');
  near(Math.abs(e.elasticEndForces[4]),P*ell,'surface moment');
  near(e.elasticLengthMm,ell,'elastic length');
  const hot=runPcdSolver('spatial-frame-3d',{geometry,settings:{...settings,thermalEnabled:true,thermalStrain:.0012}});
  near(hot.results.nodeResults.B.displacement[0],L*.0012,'unrestrained branch and tee thermal growth');
  near(hot.results.nodeResults.A.reaction[0],0,'free thermal reaction',1e-6);
});

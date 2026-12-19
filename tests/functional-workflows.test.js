import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { canonicalGeometryToSketcher, sketcherToCanonicalGeometry } from '../src/core/geometry/adapters/sketcherToCanonicalGeometry.js';
import { selectCanonicalSegments } from '../src/core/geometry/adapters/selectCanonicalSegments.js';
import { pcfToCanonicalGeometry } from '../src/core/geometry/adapters/pcfToCanonicalGeometry.js';
import { classifyCanonicalTopology } from '../src/core/geometry/topologyClassifier.js';
import { canonicalToGC3D } from '../src/core/geometry/adapters/canonicalToGC3D.js';
import { exportSketchGraphToPCFX, importPCFXToSketchGraph } from '../src/core/pcfx/pcfxRoundtripAdapter.js';
import { exportPcf, importPcf, parsePcfWithDiagnostics } from '../src/pcf/index.js';
import { prepareImported2D, importedAnchorsReady } from '../src/calc-extended/solver/imported2DWorkflow.js';
import { calcMistNozzleQualification, runExtendedSolver } from '../src/calc-extended/solver/ExtendedSolver.js';
import { L_Bend_GM } from '../src/calc-extended/mocks/mock-data.js';
import { solvePipeRack } from '../src/core/solvers/piperack/solvePipeRack.js';
import { solveRackLayout } from '../src/core/solvers/piperack/solveRackLayout.js';
import { solve3DSimplifiedSupportLoads } from '../src/3d-analysis/solvers/supportLoadSolver.js';
import { solveByTopologyRouter } from '../src/core/solvers/routing/solveByTopologyRouter.js';
import { solveGC3D } from '../src/solvers/3d/solveGC3D.js';
import { run2DSolver } from '../src/solvers/2d/index.js';
import { engineeringMockCatalog, validateMockLoadActions } from '../src/mocks/engineeringMockCatalog.js';
import { buildBenchmarkLoadState } from '../src/benchmarking/benchmarkLaunch.js';
import { executeBenchmarkFixture } from '../src/benchmarking/executeBenchmarkFixture.js';
import { isSimplifiedTabId } from '../src/config/uiTabs.js';
import { inputForDisplay, inputFromDisplay, projectDisplayUnit } from '../src/calc-extended/utils/units.js';
import { buildReportPayload } from '../src/reporting/buildReportPayload.js';
import { evaluateReportIssueEligibility, REPORT_ISSUE_STATUS } from '../src/reporting/reportIssueWorkflow.js';
import { lookupMethod } from '../src/engineering-methods/methodRegistry.js';
import {
  createEngineeringCalculationReport,
  createReportJsonSnapshot,
  renderMarkdownCalculationSheet,
} from '../src/reporting/index.js';
import { renderHtmlPrintCalculationSheet } from '../src/reporting/reportExportUtils.js';
import { useAppStore } from '../src/store/appStore.js';
import { useExtendedStore } from '../src/calc-extended/store/useExtendedStore.js';
import { usePipeRackStore, PIPE_RACK_STATE_SCHEMA_VERSION } from '../src/piperack/store/usePipeRackStore.js';
import { useRvmWorkspaceStore } from '../src/calc-extended/store/useRvmWorkspaceStore.js';
import { usePipeSolverMockSession } from '../src/calc-extended/store/usePipeSolverMockSession.js';
import { PIPE_SOLVER_MOCKS } from '../src/calc-extended/mocks/pipeSolverMocks.js';
import {
  normalizeRvmSelectedGeometryWorkspacePackage,
  RVM_SELECTED_GEOMETRY_WORKSPACE_PACKAGE_SCHEMA,
} from '../src/calc-extended/workspace/rvmSelectedGeometryWorkspace.js';
import {
  PIPE_SOLVER_PROJECT_SCHEMA_VERSION,
  PIPE_SOLVER_PROJECT_TOP_FIELDS,
  PROJECT_EXTENDED_FIELDS,
  PROJECT_IMPORTED_2D_FIELDS,
  PROJECT_PIPERACK_FIELDS,
  PROJECT_REPORT_REVISION_FIELDS,
  parseAndValidatePipeSolverProject,
} from '../src/calc-extended/project/pipeSolverProjectCodec.js';
import {
  exportPipeSolverProjectSnapshot,
  importPipeSolverProjectSnapshot,
} from '../src/calc-extended/project/pipeSolverProjectPersistence.js';

const route = {
  schemaVersion: 'canonical-geometry-v1', source: 'sketcher', unit: 'mm',
  nodes: [
    { id: 'A', x: 0, y: 0, z: 0, restraint: 'ANCHOR' },
    { id: 'B', x: 3048, y: 0, z: 0, restraint: 'FREE' },
    { id: 'C', x: 3048, y: 6096, z: 0, restraint: 'ANCHOR' },
  ],
  segments: [
    { id: 'S1', startNodeId: 'A', endNodeId: 'B', type: 'PIPE', diameter: 100, thickness: 6, material: 'Carbon Steel', meta: { schedule: '40', fluidDensity_kg_m3: 997, componentWeight_kg: 12, pipe: { od_mm: 114.3 } } },
    { id: 'S2', startNodeId: 'B', endNodeId: 'C', type: 'PIPE' },
  ],
};
function close(a,b) { assert.ok(Math.abs(a-b)<1e-7, `${a} != ${b}`); }

test('geometry transfer preserves properties and isolates mutable copies', () => {
  const sketch = canonicalGeometryToSketcher(route);
  const props = sketch.segments[0].properties;
  assert.equal(props.wall_mm, 6);
  assert.equal(props.schedule, '40');
  assert.equal(props.fluidDensity_kg_m3, 997);
  assert.equal(props.componentWeight_kg, 12);
  assert.equal(props.pipe.od_mm, 114.3);
  props.pipe.od_mm = 120;
  assert.equal(route.segments[0].meta.pipe.od_mm, 114.3);
  const roundtrip = sketcherToCanonicalGeometry(sketch.nodes, sketch.segments);
  assert.equal(roundtrip.segments[0].thickness, 6);
  assert.equal(roundtrip.segments[0].meta.fluidDensity_kg_m3, 997);
});

test('actual imported route reaches ExtendedSolver with original node IDs, feet and anchors', () => {
  const input = prepareImported2D(route, 'XY');
  assert.equal(input.ok, true);
  assert.deepEqual(input.anchors, { anchor1: 'A', anchor2: 'C' });
  assert.equal(importedAnchorsReady(input, input.anchors), true);
  assert.equal(importedAnchorsReady(input, { anchor1:'A',anchor2:'A' }), false);
  close(input.nodes[1].x, 10);
  close(input.nodes[2].y, 20);
  const result = runExtendedSolver({
    nodes: input.nodes, segments: input.segments, anchors: input.anchors,
    inputs: { material: 'Carbon Steel', pipeSize: 8, schedule: '40', tOperate: 300, corrosionAllowance: 0, millTolerance: 0, frictionFactor: 0.3 },
    vessel: { flangeCheckApplicable: false }, boundaryMovement: { x:0,y:0,z:0 }, constraints: { maxStress:20000 }, methodology:'GUIDED_CANTILEVER',
  });
  assert.equal(result.flange.status, 'NOT_APPLICABLE');
  assert.equal(result.flange.applicable, false);
  assert.equal(result.status, 'SCREENING_ONLY');
  close(result.axes.X.netDiff, 10);
  close(result.axes.X.bendingLeg,20);
  close(result.axes.Y.netDiff,20);
  close(result.axes.Y.bendingLeg,10);
  const context = { title:'2D imported', moduleId:'2d-simplified-stress-check', input: { nodes:input.nodes, segments:input.segments }, result };
  assert.equal(buildReportPayload(context, false).input.nodes[2].id,'C');
});

test('unsupported branch, disconnected geometry, nonplanar and invalid inputs do not silently calculate', () => {
  const nonplanar = structuredClone(route); nonplanar.nodes[2].z = 400;
  assert.equal(prepareImported2D(nonplanar,'XY').ok,false);
  const branch=structuredClone(route); branch.nodes.push({id:'D',x:3048,y:-1000,z:0});branch.segments.push({id:'S3',startNodeId:'B',endNodeId:'D',type:'PIPE'});
  assert.equal(prepareImported2D(branch,'XY').ok,false);
  const disconnected=structuredClone(route); disconnected.nodes.push({id:'D',x:5000,y:0,z:0});assert.equal(prepareImported2D(disconnected,'XY').ok,false);
  const invalid=structuredClone(route);invalid.valid=false;assert.equal(prepareImported2D(invalid,'XY').ok,false);
});

test('all benchmark launch plans resolve valid tabs and pipe rack has an explicit subtab', () => {
  for(const item of engineeringMockCatalog) {
    const s = buildBenchmarkLoadState(item);
    assert.ok(isSimplifiedTabId(s.activeTab));
    assert.equal(s.analysisPayload,item.benchmarkInput);
    if(item.module==='piperack-expansion-loop') {
      assert.equal(s.activeTab,'simpAnalysis');
      assert.equal(s.currentBenchmarkMock.loadTargetSubTab,'piperack');
    }
    if(item.module==='2d-math') assert.equal(s.currentBenchmarkMock.loadTargetSubTab,'2d');
  }
  assert.equal(validateMockLoadActions({expectedTotal:37}).mockLoadFailures,0);
});

test('all 37 current fixtures execute through the production QA dispatcher with original numeric expectations', async () => {
  let count=0;
  for(const entry of readdirSync('benchmarks/fixtures',{recursive:true,withFileTypes:true})) {
    if(!entry.isFile() || !entry.name.endsWith('.json')) continue;
    const fixture = JSON.parse(readFileSync(entry.parentPath+'/'+entry.name));
    if(fixture.schemaVersion!=='engineering-benchmark-v2') continue;
    const actual=await executeBenchmarkFixture(fixture);
    assert.equal(actual.passed,true,fixture.caseId);
    count++;
  }
  assert.equal(count,37);
});

test('the 2D geometry wrapper returns legacy benchmark moments and distinguishes blank from zero [SIMULATED]', () => {
  for (const fixture of ['cantilever', 'simple_span']) {
    const { input } = JSON.parse(readFileSync(`benchmarks/fixtures/2d/${fixture}.json`, 'utf8'));
    const { expected } = JSON.parse(readFileSync(`benchmarks/expected/2d/${fixture}.json`, 'utf8'));
    const result = run2DSolver(input);
    assert.equal(result.status, 'PASSED');
    assert.deepEqual(result.results.moment, { value: expected.results.moment.value, unit: 'in-lbf' });
    assert.ok(result.formulas.length > 0);
  }
  const { input } = JSON.parse(readFileSync('benchmarks/fixtures/2d/cantilever.json', 'utf8'));
  const zero = run2DSolver({ ...input, inputs: { P: 0 } });
  assert.equal(zero.status, 'PASSED');
  assert.equal(zero.results.moment.value, 0);
  const blank = run2DSolver({ ...input, inputs: { P: ' ' } });
  assert.equal(blank.status, 'FAILED');
  assert.deepEqual(blank.results, {});
  assert.ok(blank.diagnostics.some(({ code }) => code === '2D_INVALID_INPUT'));
});

test('display roundtrip preserves engine storage values and missing settings default to Imperial', () => {
  assert.equal(projectDisplayUnit(undefined),'Imperial');
  assert.equal(projectDisplayUnit('metric'),'Metric');
  for(const [type,value] of [['length',25],['shortLength',0.125],['temp',300],['pressure',435]]) {
    close(inputFromDisplay('Metric',type,inputForDisplay('Metric',type,value)),value);
  }
});

test('report freshness preserves the calculation verdict and blocks review or issue [SIMULATED]', () => {
  const { input } = JSON.parse(readFileSync('benchmarks/fixtures/reporting/RPT-FAILED-001.json', 'utf8'));
  const result = input.reportPayload;
  const context = { methodId: result.methodId, input: { nodes: ['A', 'B', 'C'] }, result };
  const payload = buildReportPayload(context, true);
  assert.equal(payload.status, 'FAILED');
  assert.equal(payload.freshness, 'STALE');
  assert.deepEqual(payload.input.nodes, ['A', 'B', 'C']);
  assert.ok(payload.warnings.some(({ code }) => code === 'STALE_RESULTS'));

  const review = { preparedBy: 'A', checkedBy: 'B', approvedBy: 'C' };
  const active = { methodId: 'GC_ANCHOR_GUIDE_3EI', result: { status: 'SCREENING_ONLY', formulaIds: ['GUIDED_CANTILEVER_F_3EID_OVER_L3'] } };
  const eligibility = (context, stale) => evaluateReportIssueEligibility({
    activeReportContext: context,
    resultsStale: stale,
    targetStatus: REPORT_ISSUE_STATUS.CHECKED,
    reviewerChecker: review,
  });
  assert.equal(eligibility(active, false).canIssue, true);
  assert.equal(eligibility(active, true).canIssue, false);
  assert.equal(eligibility({ ...active, benchmarkStatus: 'MOCK_LOADED' }, false).canCheck, false);
  assert.equal(eligibility({ ...active, settings: { benchmarkCertificationRequired: true } }, false).canCheck, false);
  for (const status of ['ERROR', 'BLOCKED', 'FAILED', 'MISSING_DATA', 'NOT_QUALIFIED', undefined]) {
    const blocked = eligibility({ ...active, result: { ...active.result, status } }, false);
    assert.equal(blocked.canCheck, false);
    assert.equal(blocked.canIssue, false);
    assert.ok(blocked.blockers.some(({ code }) => code === 'SOLVER_NOT_QUALIFIED'));
  }
});

test('viewer selection uses exact sketch segment and keeps its properties, never display-only proxy geometry', () => {
  const selection = selectCanonicalSegments(route, new Set(['S1']));
  assert.deepEqual(selection.segments.map(s => s.id), ['S1']);
  assert.deepEqual(selection.nodes.map(n => n.id), ['A','B']);
  assert.equal(selection.segments[0].meta.fluidDensity_kg_m3, 997);
  assert.equal(selectCanonicalSegments(route,new Set(['display-elbow'])).valid,false);
});

test('PCF canonical conversion retains source raw attributes without inferring property values', () => {
  const component = { id:'P1', type:'PIPE', bore:100, points:[{x:0,y:0,z:0},{x:1000,y:0,z:0}], attributes:{'ITEM-CODE':'P-001', 'CUSTOM-PROP':'raw'} };
  const canonical = pcfToCanonicalGeometry([component]);
  assert.deepEqual(canonical.segments[0].meta.rawPcfAttributes, component.attributes);
  assert.equal(canonicalGeometryToSketcher(canonical).segments[0].properties.rawPcfAttributes['CUSTOM-PROP'],'raw');
});

test('centered PCF tee joins both run ports and the branch at one canonical node [SIMULATED]', () => {
  const source = [
    'TEE', 'END-POINT 0 0 0 100', 'END-POINT 2000 0 0 100',
    'CENTRE-POINT 1000 0 0', 'BRANCH1-POINT 1000 600 0 50',
  ].join('\n');
  const { geometry } = importPcf(source);
  assert.equal(geometry.valid, true);
  assert.equal(geometry.segments.length, 3);
  const junction = geometry.nodes.find(node => node.x === 1000 && node.y === 0);
  const topology = classifyCanonicalTopology(geometry);
  assert.equal(topology.topology, 'BRANCHED');
  assert.equal(topology.degreeByNode[junction.id], 3);
  assert.deepEqual(geometry.segments.map(segment => segment.diameter).sort((a, b) => a - b), [50, 100, 100]);
  const analysis = canonicalToGC3D(geometry, {});
  assert.equal(analysis.nodes[junction.id].type, 'tee');
  assert.equal(solveGC3D(analysis).status, 'UNSUPPORTED_GEOMETRY');

  const exported = exportPcf(geometry);
  const tees = parsePcfWithDiagnostics(exported).components.filter(({ type }) => type === 'TEE');
  assert.equal(tees.length, 1);
  assert.deepEqual(tees[0].branch1Point, { x: 1000, y: 600, z: 0, bore: 50 });
  assert.equal(classifyCanonicalTopology(importPcf(exported).geometry).topology, 'BRANCHED');
});

test('an unattached PCF guide blocks full-model analysis [SIMULATED]', () => {
  const pipe = readFileSync('benchmarks/fixtures/pcf/test1.pcf', 'utf8');
  const guide = readFileSync('benchmarks/fixtures/pcf/test3.pcf', 'utf8').replace('100.0 0.0 0.0', '60.0 0.0 0.0');
  const { geometry } = importPcf(`${pipe}\n${guide}`);
  assert.equal(geometry.valid, false);
  assert.ok(geometry.diagnostics.some(({ code, severity }) => code === 'PCF_SUPPORT_UNATTACHED' && severity === 'error'));
  assert.equal(canonicalToGC3D(geometry, {}).summary.validationOk, false);
});

test('PCFX round trip preserves segment and support inputs and rejects malformed geometry [SIMULATED]', () => {
  const document = JSON.parse(readFileSync('benchmarks/fixtures/pcfx-roundtrip/bend.pcfx.json', 'utf8'));
  const { nodes, segments } = importPCFXToSketchGraph(document);
  const support = { type: 'support', supportType: 'guide', supportTag: 'G-1', frictionFactor: 0 };
  Object.assign(nodes.A, support);
  const pipe = { bore: 150, material: 'Carbon Steel', type: 'PIPE', properties: { fluidDensity_kg_m3: 997 } };
  Object.assign(segments[0], pipe);
  const roundtrip = importPCFXToSketchGraph(exportSketchGraphToPCFX({ nodes, segments, units: { length: 'mm' } }));
  assert.equal(roundtrip.ok, true);
  for (const [key, value] of Object.entries(support)) assert.deepEqual(roundtrip.nodes.A[key], value, key);
  for (const [key, value] of Object.entries(pipe)) assert.deepEqual(roundtrip.segments[0][key], value, key);
  assert.equal(sketcherToCanonicalGeometry(roundtrip.nodes, roundtrip.segments).segments[0].diameter, pipe.bore);

  const brokenReference = { ...document, segments: [{ ...document.segments[0], endNode: 'unknown' }] };
  for (const invalid of [{ other: 1 }, { ...document, segments: {} }, brokenReference]) {
    const result = importPCFXToSketchGraph(invalid);
    assert.equal(result.ok, false);
    assert.ok(result.diagnostics.some(diagnostic => diagnostic.severity === 'error'));
  }
});

test('PCF unit encodings yield equivalent normalized geometry and nominal bore [SIMULATED]', () => {
  for (const [coordinates, bore, x, y, nominal] of [
    ['MM', 'MM', 3048, 6096, 100],
    ['INCH', 'INCH', 120, 240, 4],
    ['MM-HUNDREDTHS', 'INCH-SIXTEENTH', 304800, 609600, 64],
  ]) {
    const input = [
      'UNITS-CO-ORDS ' + coordinates, 'UNITS-BORE ' + bore,
      'PIPE', `END-POINT 0 0 0 ${nominal}`, `END-POINT ${x} 0 0 ${nominal}`,
      'PIPE', `END-POINT ${x} 0 0 ${nominal}`, `END-POINT ${x} ${y} 0 ${nominal}`,
    ].join('\n');
    const { geometry, diagnostics } = importPcf(input);
    assert.deepEqual(diagnostics.sourceUnits, { coordinates, bore });
    assert.equal(geometry.unit, 'mm');
    assert.deepEqual(geometry.segments.map((segment) => segment.diameter), [100, 100]);
    const solverInput = prepareImported2D(geometry, 'XY');
    assert.equal(solverInput.ok, true);
    close(solverInput.nodes[2].x, 10);
    close(solverInput.nodes[2].y, 20);
    const written = exportPcf(geometry);
    assert.match(written, /^UNITS-CO-ORDS MM\nUNITS-BORE MM\n/);
    const roundtrip = importPcf(written).geometry;
    close(roundtrip.nodes[2].x, 3048);
    close(roundtrip.nodes[2].y, 6096);
    assert.deepEqual(roundtrip.segments.map((segment) => segment.diameter), [100, 100]);
  }

  const inchGeometry = { ...route, unit: 'in', nodes: route.nodes.map((node) => ({ ...node, x: node.x / 25.4, y: node.y / 25.4 })) };
  close(importPcf(exportPcf(inchGeometry)).geometry.nodes[2].y, 6096);
});

test('PCF normalizes fitting and support locations with the same units as pipe endpoints [SIMULATED]', () => {
  const { components } = parsePcfWithDiagnostics([
    'UNITS-CO-ORDS INCH', 'UNITS-BORE INCH-SIXTEENTH',
    'TEE', 'END-POINT 0 0 0 64', 'END-POINT 4 0 0 64', 'CENTRE-POINT 2 0 0',
    'BRANCH1-POINT 2 3 0 32', 'BRANCH2-POINT 2 -3 0 32', 'BRANCH3-POINT 2 0 3 32',
    'SUPPORT', 'CO-ORDS 4 0 0 64',
  ].join('\n'));
  const [fitting, support] = components;
  close(fitting.centrePoint.x, 50.8);
  close(fitting.branch1Point.y, 76.2);
  close(fitting.branch2Point.y, -76.2);
  close(fitting.branch3Point.z, 76.2);
  assert.equal(fitting.branch1Point.bore, 50);
  close(support.coOrds.x, 101.6);
  assert.equal(support.coOrds.bore, 100);
});

test('PCF unit conflicts and unmapped nominal sizes block import [SIMULATED]', () => {
  const pipe = 'PIPE\nEND-POINT 0 0 0 4\nEND-POINT 120 0 0 4';
  for (const input of ['UNITS-CO-ORDS FT\n' + pipe, 'UNITS-CO-ORDS MM\nUNITS-CO-ORDS INCH\n' + pipe, pipe + '\nUNITS-CO-ORDS INCH']) {
    assert.equal(importPcf(input).geometry.valid, false);
    const parsed = parsePcfWithDiagnostics(input);
    assert.equal(parsed.components.length, 0);
    assert.ok(parsed.diagnostics.some(({ code }) => code === 'PCF_INVALID_UNIT_HEADER'));
  }
  // 4 sixteenths is NPS 1/4, which the PCD pipe catalog has (S5b); 5 sixteenths is no pipe size.
  const unknown = parsePcfWithDiagnostics('UNITS-BORE INCH-SIXTEENTH\n' + pipe.replaceAll(' 4\n', ' 5\n').replace(/ 4$/, ' 5'));
  assert.equal(unknown.components.length, 0);
  assert.ok(unknown.diagnostics.some(({ code }) => code === 'PCF_NOMINAL_BORE_UNMAPPED'));
});

test('the default topology router runs the checked-in GC3D route', async () => {
  const fixture = JSON.parse(readFileSync('benchmarks/fixtures/gc3d/GC3D-FULL-001.json', 'utf8'));
  const result = await solveByTopologyRouter(fixture.input);
  assert.equal(result.routing.selectedSolver, 'GC3D');
  assert.equal(result.status, 'PASSED');
  assert.equal(result.results.criticalNode, fixture.expected.criticalNode);
  assert.equal(Number(result.results.maxRatio.toFixed(12)), fixture.expected.maxRatio);
  assert.deepEqual(result.results, solveGC3D(fixture.input).results);
});

test('GC3D and the router block disconnected runs, and branch screening requires an identified junction [SIMULATED]', async () => {
  const { input } = JSON.parse(readFileSync('benchmarks/fixtures/gc3d/GC3D-FULL-001.json', 'utf8'));
  const disconnected = {
    ...input,
    nodes: { ...input.nodes, E: { pos: [5000, 0, 0], type: 'anchor' }, F: { pos: [5000, 1000, 0], type: 'anchor' } },
    segments: [...input.segments, { ...input.segments[0], id: 'E-F', startNode: 'E', endNode: 'F', axis: 'Y' }],
  };
  const gc3d = solveGC3D(disconnected);
  assert.equal(gc3d.status, 'NOT_QUALIFIED');
  assert.deepEqual(gc3d.results.legResults, []);
  assert.ok(gc3d.diagnostics.some(({ code }) => code === 'GC3D_DISCONNECTED_RUNS'));
  const unroutable = await solveByTopologyRouter(disconnected);
  assert.equal(unroutable.routing.route, 'BLOCKED');
  assert.ok(unroutable.diagnostics.some(({ code }) => code === 'DISCONNECTED_RUNS'));

  const unidentifiedBranch = { ...input, segments: [{ ...input.segments[0], compType: 'OLET' }, ...input.segments.slice(1)] };
  const branch = await solveByTopologyRouter(unidentifiedBranch);
  assert.equal(branch.status, 'NOT_QUALIFIED');
  assert.ok(branch.diagnostics.some(({ code }) => code === 'BRANCH_JUNCTION_UNRESOLVED'));
});

test('GC3D blocks invalid sections and non-finite stresses [SIMULATED]', () => {
  const { input } = JSON.parse(readFileSync('benchmarks/fixtures/gc3d/GC3D-FULL-001.json', 'utf8'));
  for (const patch of [{ wt_in: 0 }, { wt_in: input.segments[0].od_in / 2 }, { od_in: -1 }, { length_in: Infinity }]) {
    const modified = { ...input, segments: [{ ...input.segments[0], ...patch }, ...input.segments.slice(1)] };
    const result = solveGC3D(modified);
    assert.equal(result.status, 'NOT_QUALIFIED');
    assert.equal(result.results.overallResult, 'NOT_QUALIFIED');
    assert.deepEqual(result.results.legResults, []);
    assert.deepEqual(result.results.nodeResults, []);
    assert.ok(result.diagnostics.some(({ code, data }) => code === 'GC3D_INVALID_PIPE_SECTION' && data.segmentId === 'S1'));
  }
  const invalidSif = solveGC3D({ ...input, fittingData: { S1: { i_i: Infinity } } });
  assert.equal(invalidSif.status, 'NOT_QUALIFIED');
  assert.ok(invalidSif.diagnostics.some(({ code }) => code === 'GC3D_NONFINITE_LEG_RESULT'));
});

test('GC3D blocks unsupported thermal contraction and invalid material inputs [SIMULATED]', () => {
  const { input } = JSON.parse(readFileSync('benchmarks/fixtures/gc3d/GC3D-FULL-001.json', 'utf8'));
  for (const [params, expectedCode] of [
    [{ deltaT_F: -150 }, 'GC3D_CONTRACTION_UNSUPPORTED'],
    [{ E_psi: 0 }, 'GC3D_INVALID_MATERIAL_OR_THERMAL_INPUT'],
    [{ E_psi: '29000000 psi' }, 'GC3D_INVALID_MATERIAL_OR_THERMAL_INPUT'],
    [{ Sc_psi: 0 }, 'GC3D_INVALID_MATERIAL_OR_THERMAL_INPUT'],
    [{ f: Number.MAX_VALUE }, 'GC3D_INVALID_STRESS_RANGE'],
  ]) {
    const result = solveGC3D({ ...input, params: { ...input.params, ...params } });
    assert.equal(result.status, 'NOT_QUALIFIED');
    assert.equal(result.results.maxRatio, null);
    assert.deepEqual(result.results.legResults, []);
    assert.ok(result.diagnostics.some(({ code }) => code === expectedCode));
  }
  const zero = solveGC3D({ ...input, params: { ...input.params, deltaT_F: 0 } });
  assert.equal(zero.status, 'PASSED');
  assert.equal(zero.results.maxRatio, 0);
});

test('support loads preserve the reference reaction and distinguish missing mass from zero [SIMULATED]', () => {
  const fixture = JSON.parse(readFileSync('e2e/fixtures/3d-simplified/support-load-simple-run.json', 'utf8'));
  const { id, startNode, endNode, type, properties } = fixture.sketcher.segments[0];
  const segment = {
    id, startNode, endNode, type, length_mm: properties.componentLength_mm,
    pipe: properties,
    contents: { fluidDensity_kg_m3: properties.fluidDensity_kg_m3 },
    insulation: { thickness_mm: properties.insulationThickness_mm, density_kg_m3: properties.insulationDensity_kg_m3 },
    component: { componentWeight_kg: properties.componentWeight_kg },
  };
  const supports = [startNode, endNode].map(nodeId => ({ id: nodeId, nodeId, type: fixture.sketcher.nodes[nodeId].supportType }));
  const reference = solve3DSimplifiedSupportLoads({ segments: [segment], supports });
  assert.equal(reference.summary.totalSegmentWeight_N, fixture.expected.totalWeight_N);
  assert.equal(reference.summary.totalReaction_N, fixture.expected.totalReaction_N);

  const disconnected = solve3DSimplifiedSupportLoads({ segments: [segment], supports: [{ id: 'remote', nodeId: 'remote' }] });
  assert.equal(disconnected.supportReactions[0].reaction_N, 0);
  assert.equal(disconnected.summary.unallocatedKnownWeight_N, fixture.expected.totalWeight_N);
  assert.ok(disconnected.diagnostics.some(({ code }) => code === 'SUPPORT_LOAD_SEGMENT_HAS_NO_SUPPORT_NODE'));

  const missing = solve3DSimplifiedSupportLoads({ segments: [{ ...segment, contents: { fluidDensity_kg_m3: null } }], supports });
  assert.equal(missing.segmentLoads[0].fluidMass_kg, null);
  assert.equal(missing.summary.totalReaction_N, null);
  assert.ok(missing.summary.knownReaction_N > 0);
  const zero = solve3DSimplifiedSupportLoads({ segments: [{ ...segment, contents: { fluidDensity_kg_m3: 0 } }], supports });
  assert.equal(zero.segmentLoads[0].fluidMass_kg, 0);
  assert.ok(zero.summary.totalReaction_N > 0);
});

test('rack rejects invalid sizing inputs without producing loop dimensions [SIMULATED]', () => {
  const { input } = JSON.parse(readFileSync('benchmarks/fixtures/piperack/PR-LOOP-001-L10.json', 'utf8'));
  for (const [overrides, expectedCode] of [
    [{ defaultSpacingFt: -2.5 }, 'RACK_SPACING_INVALID'],
    [{ defaultSpacingFt: 0 }, 'RACK_SPACING_INVALID'],
    [{ defaultSpacingFt: null }, 'RACK_SPACING_INVALID'],
    [{ defaultSpacingFt: Infinity }, 'RACK_SPACING_INVALID'],
    [{ anchorDistanceFt: 0 }, 'RACK_ANCHOR_DISTANCE_INVALID'],
    [{ defaultSpacingFt: 40 }, 'RACK_LOOP_TOO_WIDE'],
    [{ allowableStressPsi: 0 }, 'RACK_ALLOWABLE_STRESS_INVALID'],
    [{ expansionLengthFt: -100 }, 'RACK_EXPANSION_LENGTH_INVALID'],
    [{ frictionFactor: ' ' }, 'RACK_FRICTION_FACTOR_INVALID'],
  ]) {
    const result = solvePipeRack(input.lines, { ...input.globalSettings, ...overrides }, input.methodology, input.globalInputs);
    assert.equal(result.status, 'NOT_QUALIFIED');
    assert.deepEqual(result.lines, []);
    assert.deepEqual(result.formulaTrace, []);
    assert.ok(result.diagnostics.some(({ code }) => code === expectedCode));
  }
});

test('rack layout preserves fixed coordinates and reports their spacing conflicts [SIMULATED]', () => {
  const { input } = JSON.parse(readFileSync('benchmarks/fixtures/piperack/PR-LOOP-001-L10.json', 'utf8'));
  const lines = input.lines.slice(0, 2).map(line => ({ ...line, hasFlange: false, spacing_override: 0 }));
  const result = solveRackLayout(lines, input.globalSettings, { numTiers: 1, futureSpacePct: 0 });
  assert.equal(result.status, 'NOT_QUALIFIED');
  assert.deepEqual(result.layout.map(({ x_mm }) => x_mm), [0, 0]);
  const conflict = result.diagnostics.find(({ code }) => code === 'RACK_FIXED_SPACING_CONFLICT');
  assert.equal(conflict.data.actualSpacingMm, 0);
  assert.ok(conflict.data.requiredSpacingMm > 0);
});

test('Extended 3D checks signed stress magnitude and rejects movement without flexibility [SIMULATED]', () => {
  const base = { ...L_Bend_GM, vessel: { ...L_Bend_GM.vessel, vendorNozzleLoads: { F_r: 0, M_l: 0, M_c: 0 } }, methodology: 'GUIDED_CANTILEVER' };
  const signed = runExtendedSolver({ ...base, boundaryMovement: { x: -100, y: 0, z: 0 } });
  assert.ok(signed.axes.X.stress < -base.constraints.maxStress);
  assert.equal(signed.axes.X.status, 'FAIL');
  assert.equal(signed.status, 'FAILED');

  const straight = {
    ...base,
    nodes: [{ id: 'n1', x: 0, y: 0, z: 0 }, { id: 'n3', x: 25, y: 0, z: 0 }],
    segments: [{ id: 's1', startNodeId: 'n1', endNodeId: 'n3' }],
  };
  const blocked = runExtendedSolver(straight);
  assert.equal(blocked.status, 'NOT_QUALIFIED');
  assert.equal(blocked.axes.X.stress, null);
  assert.ok(blocked.diagnostics.some(({ code }) => code === 'EXT_AXIS_NO_FLEXIBILITY'));
});

test('Extended solver rejects unsupported specifications and exhausted wall before calculating [SIMULATED]', () => {
  const run = (overrides, methodology) => runExtendedSolver({
    ...L_Bend_GM,
    vessel: { ...L_Bend_GM.vessel, vendorNozzleLoads: { F_r: 0, M_l: 0, M_c: 0 } },
    inputs: { ...L_Bend_GM.inputs, ...overrides },
    methodology,
  });

  for (const methodology of ['GUIDED_CANTILEVER', '2D_BUNDLE']) {
    assert.equal(run({}, methodology).status, 'PASSED');
    for (const tOperate of [70, 700]) {
      assert.ok(Number.isFinite(run({ tOperate }, methodology).axes.X.force));
    }

    for (const [overrides, code] of [
      [{ material: 'Unknown material' }, 'EXT_MATERIAL_UNSUPPORTED'],
      [{ pipeSize: 999 }, 'EXT_PIPE_SECTION_UNSUPPORTED'],
      [{ schedule: '999' }, 'EXT_PIPE_SECTION_UNSUPPORTED'],
      [{ tOperate: -326 }, 'EXT_OPERATING_TEMPERATURE_OUT_OF_RANGE'],
      [{ tOperate: 5000 }, 'EXT_OPERATING_TEMPERATURE_OUT_OF_RANGE'],
      [{ tOperate: ' ' }, 'EXT_OPERATING_TEMPERATURE_OUT_OF_RANGE'],
      [{ corrosionAllowance: -0.1 }, 'EXT_WALL_ADJUSTMENTS_INVALID'],
      [{ millTolerance: 100 }, 'EXT_WALL_ADJUSTMENTS_INVALID'],
      [{ corrosionAllowance: 2, millTolerance: undefined }, 'EXT_EFFECTIVE_WALL_INVALID'],
      [{ corrosionAllowance: 0.322 }, 'EXT_EFFECTIVE_WALL_INVALID'],
    ]) {
      const result = run(overrides, methodology);
      assert.equal(result.status, 'NOT_QUALIFIED', code);
      assert.equal(result.diagnostics[0].code, code);
      assert.ok(Object.values(result.axes).every(axis => axis.status === 'NOT_QUALIFIED' && axis.force === null && axis.stress === null));
      assert.equal(result.mist.status, 'NOT_QUALIFIED');
      assert.equal(result.flange.status, 'NOT_QUALIFIED');
    }
  }
});

test('rack nozzle screening requires explicit loads and positive allowables [SIMULATED]', () => {
  const { input } = JSON.parse(readFileSync('benchmarks/fixtures/piperack/PR-MIST-FAIL-001.json', 'utf8'));
  for (const [overrides, status] of [
    [{ vendorLoads: {} }, 'NOT_QUALIFIED'],
    [{ vendorLoads: { radialForceN: '  ', momentNmm: 0 } }, 'NOT_QUALIFIED'],
    [{ nozzleAllowables: { radialForceN: 0, momentNmm: 100 } }, 'NOT_QUALIFIED'],
    [{ vendorLoads: { radialForceN: '0', momentNmm: 0 } }, 'PASSED'],
    [{ vendorLoads: { radialForceN: 0.6, momentNmm: 0 }, nozzleAllowables: { radialForceN: 0.5, momentNmm: 100 } }, 'FAILED'],
  ]) {
    const result = solvePipeRack([{ ...input.lines[0], ...overrides }], input.globalSettings, input.methodology, input.globalInputs);
    assert.equal(result.lines[0].mistResult.status, status);
    assert.equal(result.status, status);
  }
});

test('Extended 3D keeps valid zero loads and propagates each governing failure [SIMULATED]', () => {
  const zeroLoads = { F_r: 0, M_l: '0', M_c: 0 };
  const partialLoads = { F_r: null, M_l: ' ', M_c: 0 };
  const run = (vessel, constraints) => runExtendedSolver({ ...L_Bend_GM, vessel: { ...L_Bend_GM.vessel, ...vessel }, constraints, methodology: 'GUIDED_CANTILEVER' });
  const result = run({ vendorNozzleLoads: zeroLoads }, L_Bend_GM.constraints);
  assert.equal(result.status, 'PASSED');
  assert.equal(result.mist.interactionRatio, 0);
  assert.equal(calcMistNozzleQualification({ vendorLoads: partialLoads }).status, 'NOT_QUALIFIED');
  const incomplete = run({ vendorNozzleLoads: partialLoads }, L_Bend_GM.constraints);
  assert.equal(incomplete.status, 'NOT_QUALIFIED');
  assert.equal(incomplete.mist.interactionRatio, null);
  const axisFailure = run({ vendorNozzleLoads: zeroLoads }, { maxStress: 1 });
  assert.equal(axisFailure.axes.X.status, 'FAIL');
  assert.equal(axisFailure.mist.status, 'PASS');
  assert.equal(axisFailure.status, 'FAILED');
  const shellFailure = run({ nozzleRad: 0.2, vendorNozzleLoads: { ...zeroLoads, F_r: 10000 } }, L_Bend_GM.constraints);
  assert.equal(shellFailure.mist.status, 'FAIL');
  assert.equal(shellFailure.flange.status, 'PASS');
  assert.equal(shellFailure.status, 'FAILED');
  const flangeFailure = run({ designPress: 100000 }, L_Bend_GM.constraints);
  assert.equal(flangeFailure.mist.status, 'NOT_QUALIFIED');
  assert.equal(flangeFailure.flange.status, 'FAIL');
  assert.equal(flangeFailure.status, 'FAILED');
});

test('Phase 1: Pipe Solver methodologies resolve distinct registered method labels and screening report fields [SIMULATED]', () => {
  const gcResult = runExtendedSolver({ ...L_Bend_GM, methodology: 'GUIDED_CANTILEVER' });
  const bundle = runExtendedSolver({ ...L_Bend_GM, methodology: '2D_BUNDLE' });
  assert.equal(gcResult.methodId, 'GUIDED_CANTILEVER_MIST');
  assert.equal(bundle.methodId, '2D_BUNDLE_GUIDED_CANTILEVER');
  assert.equal(lookupMethod(gcResult.methodId).ok, true);
  assert.equal(lookupMethod(bundle.methodId).ok, true);
  assert.match(gcResult.meta.methodologyUsed, /Guided Cantilever \+ MIST \+ Koves/);
  assert.match(bundle.meta.methodologyUsed, /Simp\. 2D Bundle Equations \(3EI\/L³ \+ Friction\) \+ MIST \+ Koves/);

  const gcReport = createEngineeringCalculationReport({
    title: '3D Pipe Solver Screening Calculation Sheet',
    module: 'calc-extended',
    status: gcResult.status,
    methodId: gcResult.methodId,
    formulaIds: gcResult.formulaIds,
    unitSystem: gcResult.unitSystem,
    input: { methodology: 'GUIDED_CANTILEVER' },
    result: gcResult,
    benchmarkStatus: 'NOT_RUN',
  });
  const bundleMd = renderMarkdownCalculationSheet(createEngineeringCalculationReport({
    title: '3D Pipe Solver Screening Calculation Sheet',
    module: 'calc-extended',
    status: bundle.status,
    methodId: bundle.methodId,
    formulaIds: bundle.formulaIds,
    unitSystem: bundle.unitSystem,
    input: { methodology: '2D_BUNDLE' },
    result: bundle,
    benchmarkStatus: 'NOT_RUN',
  }));
  const gcMd = renderMarkdownCalculationSheet(gcReport);
  const gcHtml = renderHtmlPrintCalculationSheet(gcReport, gcMd);
  assert.match(gcMd, /Screening Calculation Sheet/);
  assert.match(gcMd, /Methodology: .*Guided Cantilever \+ MIST \+ Koves/);
  assert.match(bundleMd, /Methodology: .*Simp\. 2D Bundle Equations \(3EI\/L³ \+ Friction\)/);
  assert.match(gcHtml, /<td><strong>Methodology<\/strong><\/td><td>/);
  assert.match(gcMd, /Simplified screening\/design-aid calculation/);

  const rpt001 = JSON.parse(readFileSync('benchmarks/fixtures/reporting/RPT-001.json', 'utf8'));
  const snapshot = createReportJsonSnapshot(rpt001.input);
  assert.equal(snapshot.stableHash, rpt001.expected.stableHash);

  const soloGC = solvePipeRack(
    [{ id: 'L10', sizeNps: 10, schedule: '40', material: 'Carbon Steel', tOperate: 500 }],
    { anchorDistanceFt: 200, allowableStressPsi: 20000, defaultSpacingFt: 2.5, defaultSpacingSource: 'fixture', constantsSource: 'fixture', strictData: true },
    'GUIDED_CANTILEVER',
    { constantsSource: 'fixture' },
  );
  const soloBundle = solvePipeRack(
    [{ id: 'L10', sizeNps: 10, schedule: '40', material: 'Carbon Steel', tOperate: 500 }],
    { anchorDistanceFt: 200, allowableStressPsi: 20000, defaultSpacingFt: 2.5, defaultSpacingSource: 'fixture', constantsSource: 'fixture', strictData: true },
    '2D_BUNDLE',
    { constantsSource: 'fixture', frictionFactor: 0.3 },
  );
  assert.equal(soloGC.methodologyUsed, 'Guided Cantilever Pipe Rack Loop Screening');
  assert.equal(soloBundle.methodologyUsed, 'Simp. 2D Bundle Equations (Pipe Rack Loop + Friction)');
});

test('Phase 1: Extended 3D solver rejects branched, cyclic, disconnected, diagonal, and intermediate-anchor routes cleanly [SIMULATED]', () => {
  const baseSpec = {
    inputs: L_Bend_GM.inputs,
    vessel: L_Bend_GM.vessel,
    boundaryMovement: L_Bend_GM.boundaryMovement,
    constraints: L_Bend_GM.constraints,
    methodology: 'GUIDED_CANTILEVER',
  };
  const cases = [
    [
      'EXT_UNSUPPORTED_BRANCH',
      {
        nodes: [
          { id: 'n1', x: 0, y: 0, z: 0 },
          { id: 'n2', x: 20, y: 0, z: 0 },
          { id: 'n3', x: 40, y: 0, z: 0 },
          { id: 'n4', x: 20, y: 20, z: 0 },
        ],
        segments: [
          { id: 's1', startNodeId: 'n1', endNodeId: 'n2' },
          { id: 's2', startNodeId: 'n2', endNodeId: 'n3' },
          { id: 's3', startNodeId: 'n2', endNodeId: 'n4', type: 'BRANCH' },
        ],
        anchors: { anchor1: 'n1', anchor2: 'n3' },
      },
    ],
    [
      'EXT_UNSUPPORTED_TOPOLOGY',
      {
        nodes: [
          { id: 'n1', x: 0, y: 0, z: 0 },
          { id: 'n2', x: 20, y: 0, z: 0 },
          { id: 'n3', x: 20, y: 20, z: 0 },
          { id: 'n4', x: 0, y: 20, z: 0 },
        ],
        segments: [
          { id: 's1', startNodeId: 'n1', endNodeId: 'n2' },
          { id: 's2', startNodeId: 'n2', endNodeId: 'n3' },
          { id: 's3', startNodeId: 'n3', endNodeId: 'n4' },
          { id: 's4', startNodeId: 'n4', endNodeId: 'n1' },
        ],
        anchors: { anchor1: 'n1', anchor2: 'n3' },
      },
    ],
    [
      'EXT_UNSUPPORTED_TOPOLOGY',
      {
        nodes: [
          { id: 'n1', x: 0, y: 0, z: 0 },
          { id: 'n2', x: 20, y: 0, z: 0 },
          { id: 'n3', x: 40, y: 0, z: 0 },
          { id: 'n4', x: 40, y: 20, z: 0 },
        ],
        segments: [
          { id: 's1', startNodeId: 'n1', endNodeId: 'n2' },
          { id: 's2', startNodeId: 'n3', endNodeId: 'n4' },
        ],
        anchors: { anchor1: 'n1', anchor2: 'n4' },
      },
    ],
    [
      'EXT_NON_ORTHOGONAL_OR_ZERO',
      {
        nodes: [
          { id: 'n1', x: 0, y: 0, z: 0 },
          { id: 'n2', x: 20, y: 15, z: 0 },
          { id: 'n3', x: 20, y: 35, z: 0 },
        ],
        segments: [
          { id: 's1', startNodeId: 'n1', endNodeId: 'n2' },
          { id: 's2', startNodeId: 'n2', endNodeId: 'n3' },
        ],
        anchors: { anchor1: 'n1', anchor2: 'n3' },
      },
    ],
    [
      'EXT_INTERMEDIATE_ANCHORS',
      {
        nodes: L_Bend_GM.nodes,
        segments: L_Bend_GM.segments,
        anchors: { anchor1: 'n1', anchor2: 'n2' },
      },
    ],
  ];

  for (const [expectedCode, geometry] of cases) {
    const blocked = runExtendedSolver({ ...baseSpec, ...geometry });
    assert.equal(blocked.status, 'NOT_QUALIFIED');
    assert.equal(blocked.axes.X.force, null);
    assert.equal(blocked.axes.X.stress, null);
    assert.equal(blocked.mist.interactionRatio, null);
    assert.equal(blocked.flange.equivalentLoad, null);
    assert.ok(blocked.diagnostics.some(({ code }) => code === expectedCode), `expected diagnostic ${expectedCode}`);
  }
});

test('Phase 2: Carbon steel flange lookup matches local P-T rating and gasket tables with recorded basis [SIMULATED]', () => {
  const result = runExtendedSolver({
    ...L_Bend_GM,
    vessel: { ...L_Bend_GM.vessel, vendorNozzleLoads: { F_r: 0, M_l: 0, M_c: 0 } },
    methodology: 'GUIDED_CANTILEVER',
  });
  assert.equal(result.status, 'PASSED');
  assert.equal(result.flange.status, 'PASS');
  assert.equal(result.flange.ratingPsi, 655);
  // App 2 Table 2-5.2, 8" class 300 spiral wound: winding 233.4-263.7 mm inside the 269.9 mm raised face,
  // b0 = (263.7 - 233.4) / 4 mm = 0.29823 in > 1/4, G = 263.7 / 25.4 - sqrt(b0) = 9.83579 in (was 10.625, the raised face).
  const G_8_300 = 263.7 / 25.4 - Math.sqrt((263.7 - 233.4) / 4 / 25.4);
  assert.ok(Math.abs(result.flange.gasketG_in - G_8_300) < 1e-9);
  assert.ok(Math.abs(G_8_300 - 9.83579) < 1e-5);
  assert.equal(result.flange.basis.gasket, 'SPIRAL_WOUND');
  assert.equal(result.flange.basis.materialGroup, 'Carbon Steel (Group 1.1)');
  assert.equal(result.flange.basis.flangeClass, 300);
  assert.equal(result.flange.basis.lookupTemperature_F, 300);
  assert.equal(result.flange.basis.ratingPsi, 655);
  assert.ok(Math.abs(result.flange.basis.gasketG_in - G_8_300) < 1e-9);
  assert.equal(result.engineeringDataSource.flangeRating.ratingPsi, 655);
  assert.ok(Math.abs(result.engineeringDataSource.gasketDimension.G_in - G_8_300) < 1e-9);
  assert.match(result.engineeringDataSource.gasketDimension.basis, /b0 > 1\/4 in/);
});

test('Phase 2: flange design pressure above the rating fails even with zero vendor loads [SIMULATED]', () => {
  const vendorNozzleLoads = { F_r: 0, M_l: 0, M_c: 0 };
  const diagnosticCode = 'FLANGE_DESIGN_PRESSURE_EXCEEDS_RATING';

  for (const [designPress, expectedFlangeStatus, expectedStatus] of [
    [655, 'PASS', 'PASSED'],
    [656, 'FAIL', 'FAILED'],
    [1310, 'FAIL', 'FAILED'],
  ]) {
    const result = runExtendedSolver({
      ...L_Bend_GM,
      vessel: { ...L_Bend_GM.vessel, designPress, vendorNozzleLoads },
      methodology: 'GUIDED_CANTILEVER',
    });

    assert.equal(result.flange.ratingPsi, 655);
    assert.equal(result.flange.equivalentLoad, 0);
    assert.equal(result.mist.status, 'PASS');
    assert.equal(result.flange.status, expectedFlangeStatus);
    assert.equal(result.status, expectedStatus);
    assert.equal(result.diagnostics.some(({ code }) => code === diagnosticCode), designPress > 655);
  }
});
test('Phase 2: Unsupported flange basis returns NOT_QUALIFIED without capacity, flows to Reports, and preserves FAILED precedence and 2D screening [SIMULATED]', () => {
  const zeroLoads = { F_r: 0, M_l: 0, M_c: 0 };

  // 1. Stainless Steel (Group 2.1 missing in flange_ratings.json)
  const ssResult = runExtendedSolver({
    ...L_Bend_GM,
    inputs: { ...L_Bend_GM.inputs, material: 'Austenitic Stainless Steel 18 Cr 8 Ni' },
    vessel: { ...L_Bend_GM.vessel, vendorNozzleLoads: zeroLoads },
    methodology: 'GUIDED_CANTILEVER',
  });
  assert.equal(ssResult.status, 'NOT_QUALIFIED');
  assert.equal(ssResult.flange.status, 'NOT_QUALIFIED');
  assert.equal(ssResult.flange.ratingPsi, null);
  assert.equal(ssResult.flange.allowableCapacity, null);
  assert.ok(ssResult.diagnostics.some(({ code }) => code === 'FLANGE_MATERIAL_GROUP_UNSUPPORTED'));

  const report = createEngineeringCalculationReport({
    title: '3D Pipe Solver Screening Calculation Sheet',
    module: 'calc-extended',
    status: ssResult.status,
    methodId: ssResult.methodId,
    formulaIds: ssResult.formulaIds,
    unitSystem: ssResult.unitSystem,
    engineeringDataSource: ssResult.engineeringDataSource,
    input: { methodology: 'GUIDED_CANTILEVER' },
    result: ssResult,
    benchmarkStatus: 'NOT_RUN',
  });
  const md = renderMarkdownCalculationSheet(report);
  assert.equal(report.calculationStatus, 'NOT_QUALIFIED');
  assert.match(md, /NOT_QUALIFIED/);
  assert.match(md, /FLANGE_MATERIAL_GROUP_UNSUPPORTED/);

  // 2. Missing gasket: the App 2 table covers every Pipe Solver size at classes 150-600, so use rows
  // PCD does not have (NPS 16 class 2500 spiral wound; flat ring above class 900).
  for (const [pipeSize, flangeClass, gasketType] of [[16, 2500, undefined], [8, 1500, 'FLAT_RING']]) {
    const res = runExtendedSolver({
      ...L_Bend_GM,
      inputs: { ...L_Bend_GM.inputs, pipeSize },
      vessel: { ...L_Bend_GM.vessel, flangeClass, gasketType, vendorNozzleLoads: zeroLoads },
      methodology: 'GUIDED_CANTILEVER',
    });
    assert.equal(res.status, 'NOT_QUALIFIED');
    assert.equal(res.flange.status, 'NOT_QUALIFIED');
    assert.equal(res.flange.gasketG_in, null);
    assert.equal(res.flange.equivalentLoad, null);
    assert.equal(res.flange.allowableCapacity, null);
    assert.ok(res.diagnostics.some(({ code }) => code === 'FLANGE_GASKET_MISSING'));
  }

  // 3. Unsupported flange class & empty unflagged vessel object
  for (const vessel of [
    { ...L_Bend_GM.vessel, flangeClass: 900, vendorNozzleLoads: zeroLoads },
    {},
  ]) {
    const res = runExtendedSolver({ ...L_Bend_GM, vessel, methodology: 'GUIDED_CANTILEVER' });
    assert.equal(res.status, 'NOT_QUALIFIED');
    assert.equal(res.flange.status, 'NOT_QUALIFIED');
    assert.equal(res.flange.ratingPsi, null);
    assert.equal(res.flange.allowableCapacity, null);
    assert.ok(res.diagnostics.some(({ code }) => code === 'FLANGE_CLASS_UNSUPPORTED'));
  }

  // 4. Temperature below flange rating table floor (70 °F vs 100-700 °F) keeps pipe axes finite
  const cold = runExtendedSolver({
    ...L_Bend_GM,
    inputs: { ...L_Bend_GM.inputs, tOperate: 70 },
    vessel: { ...L_Bend_GM.vessel, vendorNozzleLoads: zeroLoads },
    methodology: 'GUIDED_CANTILEVER',
  });
  assert.ok(Number.isFinite(cold.axes.X.force));
  assert.equal(cold.flange.status, 'NOT_QUALIFIED');
  assert.equal(cold.flange.ratingPsi, null);
  assert.equal(cold.flange.allowableCapacity, null);
  assert.equal(cold.status, 'NOT_QUALIFIED');
  assert.ok(cold.diagnostics.some(({ code }) => code === 'FLANGE_TEMPERATURE_OUT_OF_RANGE'));

  // 5. Existing FAILED precedence preserved when another check fails
  const axisFailWithBadFlange = runExtendedSolver({
    ...L_Bend_GM,
    inputs: { ...L_Bend_GM.inputs, material: 'Austenitic Stainless Steel 18 Cr 8 Ni' },
    boundaryMovement: { x: -100, y: 0, z: 0 },
    vessel: { ...L_Bend_GM.vessel, vendorNozzleLoads: zeroLoads },
    methodology: 'GUIDED_CANTILEVER',
  });
  assert.equal(axisFailWithBadFlange.axes.X.status, 'FAIL');
  assert.equal(axisFailWithBadFlange.flange.status, 'NOT_QUALIFIED');
  assert.equal(axisFailWithBadFlange.status, 'FAILED');

  // 6. Placeholder / pipe-only callers stay working without bogus flange errors
  for (const overrides of [
    { material: 'Austenitic Stainless Steel 18 Cr 8 Ni' },
    { pipeSize: 16 },
    { tOperate: 70 },
  ]) {
    const pipeOnly = runExtendedSolver({
      ...L_Bend_GM,
      inputs: { ...L_Bend_GM.inputs, ...overrides },
      vessel: { vesselOD: 0, vesselThk: 0, nozzleRad: 0, designPress: 0, flangeClass: 150, momentArm: 0, flangeCheckApplicable: false },
      methodology: 'GUIDED_CANTILEVER',
    });
    assert.equal(pipeOnly.flange.status, 'NOT_APPLICABLE');
    assert.equal(pipeOnly.flange.allowableCapacity, null);
    assert.equal(pipeOnly.status, 'SCREENING_ONLY');
    assert.equal(pipeOnly.diagnostics.some(({ code }) => String(code).startsWith('FLANGE_')), false);
  }
});

function snapshotDataFields(state) {
  const data = {};
  for (const [key, value] of Object.entries(state)) {
    if (typeof value !== 'function') data[key] = structuredClone(value);
  }
  return data;
}

const INITIAL_APP_DATA = snapshotDataFields(useAppStore.getState());
const INITIAL_EXTENDED_DATA = snapshotDataFields(useExtendedStore.getState());
const INITIAL_PIPERACK_DATA = snapshotDataFields(usePipeRackStore.getState());

function resetPhase3Stores() {
  usePipeSolverMockSession.setState({ fixture: null, subtab: null, project: null, settings: null });
  useRvmWorkspaceStore.getState().clearWorkspace();
  useAppStore.setState(structuredClone(INITIAL_APP_DATA));
  useExtendedStore.setState(structuredClone(INITIAL_EXTENDED_DATA));
  usePipeRackStore.setState(structuredClone(INITIAL_PIPERACK_DATA));
}

function makeSampleWorkspacePackage() {
  return normalizeRvmSelectedGeometryWorkspacePackage({
    schema: RVM_SELECTED_GEOMETRY_WORKSPACE_PACKAGE_SCHEMA,
    source: { rvmFile: 'unit-400.rvm', unit: 'mm' },
    geometry: {
      objects: [{ id: 'rvm-item-1', label: 'Line-100', type: 'PIPE', apos: [0, 0, 0], lpos: [3048, 0, 0] }],
      supports: [{ id: 'rvm-sup-1', type: 'GUIDE' }],
      branches: [],
    },
    packageHash: 'rvm-pkg-hash-1',
  }, 'unit-test-workspace', 'import-0001');
}

test('Phase 3: project persistence blocks saving while a mock is active until Return to project', () => {
  resetPhase3Stores();
  try {
    useExtendedStore.getState().setActiveSubTab('2d');
    useExtendedStore.getState().update2DDimension('Vx', 42);
    usePipeSolverMockSession.getState().load('2d', PIPE_SOLVER_MOCKS['2d'][0]);

    assert.throws(
      () => exportPipeSolverProjectSnapshot(),
      /Return to project before saving/
    );

    usePipeSolverMockSession.getState().restore();
    const saved = exportPipeSolverProjectSnapshot();
    assert.equal(saved.schemaVersion, PIPE_SOLVER_PROJECT_SCHEMA_VERSION);
    assert.equal(saved.projectVariant, 'manual-2d');
    assert.equal(saved.extended.manual2DProfile.geometry.Vx, 42);
    assert.equal(useExtendedStore.getState().isMockSession, false);
    assert.equal(usePipeSolverMockSession.getState().fixture, null);
  } finally {
    resetPhase3Stores();
  }
});

test('Phase 3: round-trips every declared field across all 5 enabled project variants and keeps legacy formats intact', () => {
  const scenarios = [
    {
      variant: 'manual-2d',
      setup: () => {
        useAppStore.getState().setEngineeringDefault('projectUnitSystem', 'metric');
        useAppStore.getState().setEngineeringDefault('rackFrictionFactor', 0.45);
        useExtendedStore.getState().setActiveSubTab('2d');
        useExtendedStore.getState().setMethodology('2D_BUNDLE');
        useExtendedStore.getState().update2DShape('Z-Shape');
        useExtendedStore.getState().update2DDimension('Vx1', 18);
        useExtendedStore.getState().update2DDimension('Vx2', 14);
        useExtendedStore.getState().update2DDimension('Vy', 22);
        useExtendedStore.getState().updateInput('tOperate', 360);
        useRvmWorkspaceStore.getState().importWorkspacePackage(makeSampleWorkspacePackage(), 'unit-400');
      },
      assertRestored: (loaded) => {
        assert.equal(loaded.settings.projectUnitSystem, 'metric');
        assert.equal(useAppStore.getState().engineeringDefaults.projectUnitSystem, 'metric');
        assert.equal(useExtendedStore.getState().methodology, '2D_BUNDLE');
        assert.equal(useExtendedStore.getState().manual2DProfile.shape, 'Z-Shape');
        assert.equal(useExtendedStore.getState().manual2DProfile.geometry.Vx1, 18);
        assert.equal(useExtendedStore.getState().inputs.tOperate, 360);
        assert.equal(useRvmWorkspaceStore.getState().workspace?.schema, RVM_SELECTED_GEOMETRY_WORKSPACE_PACKAGE_SCHEMA);
      },
    },
    {
      variant: 'imported-2d',
      setup: () => {
        const importedRoute = prepareImported2D(route, 'XY');
        const payload = {
          schemaVersion: 'simplified-2d-v1',
          plane: 'XY',
          sourceGeometry: route,
          canonicalGeometry: route,
        };
        useAppStore.getState().setCanonicalGeometry(route);
        useAppStore.getState().setAnalysisPayload(payload);
        useExtendedStore.getState().setActiveSubTab('2d');
        useExtendedStore.getState().setMethodology('GUIDED_CANTILEVER');
        useExtendedStore.getState().syncImported2DFromPayload(payload, importedRoute);
        useExtendedStore.getState().setImported2DAnchors({ anchor1: 'A', anchor2: 'C' });
        useExtendedStore.getState().setImported2DSpecConfirmed(true);
      },
      assertRestored: () => {
        assert.equal(useAppStore.getState().analysisPayload?.schemaVersion, 'simplified-2d-v1');
        assert.deepEqual(useExtendedStore.getState().imported2D.anchors, { anchor1: 'A', anchor2: 'C' });
        assert.equal(useExtendedStore.getState().imported2D.specConfirmed, true);
      },
    },
    {
      variant: '3d',
      setup: () => {
        useAppStore.getState().setCanonicalGeometry(route);
        useExtendedStore.getState().importFromCanonicalGeometry(
          { ...route, source: 'explicit-viewer-selection' }, 'phase3-3d-test'
        );
        useExtendedStore.getState().setActiveSubTab('3d');
        useExtendedStore.getState().setMethodology('2D_BUNDLE');
        const extBefore = useExtendedStore.getState();
        const a1 = extBefore.nodes[0].id;
        const a2 = extBefore.nodes[extBefore.nodes.length - 1].id;
        useExtendedStore.getState().setAnchor(1, a1);
        useExtendedStore.getState().setAnchor(2, a2);
        useExtendedStore.getState().updateVessel('flangeClass', 300);
        useExtendedStore.getState().updateVessel('designPress', 240);
        useExtendedStore.getState().updateVessel('momentArm', 2.5);
        useExtendedStore.getState().updateBoundaryMovement('x', 0.25);
        useExtendedStore.getState().updateConstraint('maxStress', 18500);
      },
      assertRestored: () => {
        const ext = useExtendedStore.getState();
        const app = useAppStore.getState();
        assert.equal(ext.activeSubTab, '3d');
        assert.equal(ext.methodology, '2D_BUNDLE');
        assert.equal(ext.nodes.length, 3);
        assert.deepEqual(ext.anchors, { anchor1: ext.nodes[0].id, anchor2: ext.nodes[2].id });
        assert.equal(ext.vessel.flangeClass, 300);
        assert.equal(ext.vessel.designPress, 240);
        assert.equal(ext.boundaryMovement.x, 0.25);
        assert.equal(ext.constraints.maxStress, 18500);
        // Prevent CalcExtendedTab auto-import effect from overwriting restored anchors.
        assert.equal(ext.syncedCanonicalGeometry, app.activeCanonicalGeometry);
        assert.deepEqual(ext.importedCanonicalGeometry, { ...route, source: 'explicit-viewer-selection' });
        assert.deepEqual(app.activeCanonicalGeometry, route);
      },
    },
    {
      variant: 'standalone-rack',
      setup: () => {
        useExtendedStore.getState().setActiveSubTab('piperack');
        useExtendedStore.getState().setMethodology('GUIDED_CANTILEVER');
        usePipeRackStore.setState({
          globalSettings: { anchorDistanceFt: 110, defaultSpacingFt: 24, allowableStressPsi: 19500 },
          structuralSettings: { bowingMultiplier: 0.2, numTiers: 2, tierElevations_mm: { 1: 4500, 2: 6500 } },
          lines: [{ id: 'SOLO-1', sizeNps: 8, service: 'Process-Liquid', material: 'Carbon Steel', tOperate: 325, color: '#38bdf8', stagger: true }],
          sectionLayout: { width_mm: 5000, columnCount: 2 },
        });
      },
      assertRestored: () => {
        const rack = usePipeRackStore.getState();
        assert.equal(rack.lines.length, 1);
        assert.equal(rack.lines[0].id, 'SOLO-1');
        assert.equal(rack.globalSettings.anchorDistanceFt, 110);
        assert.equal(rack.structuralSettings.numTiers, 2);
        assert.equal(rack.sectionLayout.width_mm, 5000);
      },
    },
    {
      variant: 'nested-rack',
      setup: () => {
        useExtendedStore.getState().setActiveSubTab('piperack');
        useExtendedStore.getState().setMethodology('2D_BUNDLE');
        usePipeRackStore.setState({
          globalSettings: { anchorDistanceFt: 150, defaultSpacingFt: 30, allowableStressPsi: 20500 },
          structuralSettings: { bowingMultiplier: 0.15, numTiers: 3, tierElevations_mm: { 1: 4500, 2: 6500, 3: 8500 } },
          lines: [
            { id: 'NEST-1', sizeNps: 10, service: 'Process-Gas', material: 'Carbon Steel', tOperate: 390, color: '#38bdf8', tier: 1, stagger: true },
            { id: 'NEST-2', sizeNps: 6, service: 'Utilities', material: 'Carbon Steel', tOperate: 280, color: '#f59e0b', tier: 2, stagger: false },
          ],
          sectionLayout: { width_mm: 6500, tiers: 3 },
        });
      },
      assertRestored: () => {
        const rack = usePipeRackStore.getState();
        assert.equal(rack.lines.length, 2);
        assert.deepEqual(rack.lines.map((l) => l.id), ['NEST-1', 'NEST-2']);
        assert.equal(rack.structuralSettings.numTiers, 3);
        assert.equal(rack.structuralSettings.tierElevations_mm[3], 8500);
        assert.equal(rack.sectionLayout.tiers, 3);
      },
    },
  ];

  try {
    for (const scenario of scenarios) {
      resetPhase3Stores();
      scenario.setup();

      const rawEvalResult = runExtendedSolver({
        ...L_Bend_GM,
        inputs: { ...useExtendedStore.getState().inputs },
        constraints: { ...useExtendedStore.getState().constraints },
        vessel: { ...useExtendedStore.getState().vessel, flangeCheckApplicable: false },
        methodology: useExtendedStore.getState().methodology,
      });
      const evalResult = {
        ...rawEvalResult,
        methodId: 'GC_ANCHOR_GUIDE_3EI',
        formulaIds: rawEvalResult.formulaIds?.length
          ? rawEvalResult.formulaIds
          : ['GUIDED_CANTILEVER_F_3EID_OVER_L3', 'CANTILEVER_STRESS_M_OVER_Z'],
      };
      const settings = useAppStore.getState().getResolvedEngineeringSettings();
      const context = useAppStore.getState().setActiveReportContext({
        moduleId: `phase3-${scenario.variant}`,
        title: `Phase 3 ${scenario.variant} Report`,
        methodId: evalResult.methodId,
        benchmarkStatus: 'NOT_RUN',
        input: { variant: scenario.variant, inputs: useExtendedStore.getState().inputs },
        result: evalResult,
        settings,
      });
      const checkEligibility = evaluateReportIssueEligibility({
        activeReportContext: context,
        reportPayload: buildReportPayload(context, false),
        resultsStale: false,
        targetStatus: REPORT_ISSUE_STATUS.CHECKED,
        reviewerChecker: { preparedBy: 'Alice', checkedBy: 'Bob', approvedBy: '' },
      });
      const targetStatus = checkEligibility.canCheck
        ? REPORT_ISSUE_STATUS.CHECKED
        : REPORT_ISSUE_STATUS.DRAFT;
      useAppStore.getState().updateReportReviewState({
        preparedBy: 'Alice',
        checkedBy: 'Bob',
        issueStatus: targetStatus,
      }, context.runId);
      const savedRevision = useAppStore.getState().saveReportRevision(
        context.runId,
        ({ revision, reportPayload }) => ({
          markdown: `# ${scenario.variant}\n\n${evalResult.status}\n`,
          html: `<pre>${scenario.variant}</pre>`,
          jsonSnapshot: { ...reportPayload, input: context.input, revisionId: revision.revisionId },
          pcfxDebug: null,
        })
      );
      assert.ok(savedRevision, `Failed to save report revision for ${scenario.variant}`);

      const exported = exportPipeSolverProjectSnapshot();
      for (const field of PIPE_SOLVER_PROJECT_TOP_FIELDS) {
        assert.ok(Object.hasOwn(exported, field), `Missing top-level field ${field} for ${scenario.variant}`);
      }
      for (const field of PROJECT_EXTENDED_FIELDS) {
        assert.ok(Object.hasOwn(exported.extended, field), `Missing extended.${field}`);
      }
      for (const field of PROJECT_IMPORTED_2D_FIELDS) {
        assert.ok(Object.hasOwn(exported.imported2D, field), `Missing imported2D.${field}`);
      }
      for (const field of PROJECT_PIPERACK_FIELDS) {
        assert.ok(Object.hasOwn(exported.pipeRack, field), `Missing pipeRack.${field}`);
      }
      assert.equal(exported.projectVariant, scenario.variant);
      assert.equal(exported.pipeRack.schemaVersion, PIPE_RACK_STATE_SCHEMA_VERSION);
      assert.equal(exported.reportEvidence.reportHistory.length, 1);
      for (const field of PROJECT_REPORT_REVISION_FIELDS) {
        assert.ok(Object.hasOwn(exported.reportEvidence.reportHistory[0], field), `Missing revision.${field}`);
      }
      assert.ok(exported.reportEvidence.reportHistory[0].inputHash, `Missing inputHash for ${scenario.variant}`);

      const serializedText = JSON.stringify(exported);
      resetPhase3Stores();
      const imported = importPipeSolverProjectSnapshot(serializedText);
      assert.equal(imported.ok, true, `${scenario.variant} import failed: ${imported.error}`);
      assert.equal(useAppStore.getState().activeReportContext, null);
      assert.equal(useAppStore.getState().resultsStale, true);
      assert.equal(useExtendedStore.getState().results, null);
      assert.equal(usePipeRackStore.getState().results, null);
      assert.equal(useAppStore.getState().reportHistory.length, 1);
      assert.equal(useAppStore.getState().reportHistory[0].revisionId, savedRevision.revisionId);
      assert.equal(useAppStore.getState().reportHistory[0].runId, context.runId);
      assert.equal(useAppStore.getState().reportHistory[0].settingsHash, context.settingsHash);
      assert.equal(useAppStore.getState().reportHistory[0].reportStableHash, savedRevision.reportStableHash);
      scenario.assertRestored(imported.project);
      assert.deepEqual(useRvmWorkspaceStore.getState().workspace, exported.workspace);
      assert.deepEqual(exportPipeSolverProjectSnapshot().reportEvidence.lastReportContextMeta,
        exported.reportEvidence.lastReportContextMeta);

      // Re-run after reopen creates a fresh runId & sequence while preserving saved history.
      const rerunContext = useAppStore.getState().setActiveReportContext({
        moduleId: `phase3-${scenario.variant}`,
        title: `Phase 3 ${scenario.variant} Fresh Rerun`,
        methodId: evalResult.methodId,
        input: { variant: scenario.variant, rerun: true },
        result: evalResult,
        settings: useAppStore.getState().getResolvedEngineeringSettings(),
      });
      assert.notEqual(rerunContext.runId, context.runId);
      assert.equal(useAppStore.getState().reportHistory.length, 1);
    }

    // Legacy Pipe Rack schema export/import still round-trips via original API
    const legacyRackExport = usePipeRackStore.getState().exportState();
    assert.equal(legacyRackExport.schemaVersion, PIPE_RACK_STATE_SCHEMA_VERSION);
    usePipeRackStore.getState().addLine();
    const expectedLineCount = legacyRackExport.lines.length;
    usePipeRackStore.getState().importState(legacyRackExport);
    assert.equal(usePipeRackStore.getState().lines.length, expectedLineCount);
    assert.match(usePipeRackStore.getState().logStream.at(-1) || '', /Loaded piperack-state-v1 pipe rack snapshot/);
  } finally {
    resetPhase3Stores();
  }
});

test('Phase 3: malformed or unknown-version project imports fail closed and leave project, settings, mock state, and reports untouched', () => {
  resetPhase3Stores();
  try {
    useExtendedStore.getState().setActiveSubTab('2d');
    useExtendedStore.getState().setMethodology('2D_BUNDLE');
    useExtendedStore.getState().update2DDimension('Vx', 55);
    useAppStore.getState().setEngineeringDefault('allowableStressPsi', 21500);
    const context = useAppStore.getState().setActiveReportContext({
      moduleId: 'phase3-existing',
      title: 'Existing Report',
      methodId: 'GC_ANCHOR_GUIDE_3EI',
      input: { keep: true },
      result: { status: 'SCREENING_ONLY' },
      settings: useAppStore.getState().getResolvedEngineeringSettings(),
    });
    const rev = useAppStore.getState().saveReportRevision(
      context.runId,
      ({ revision, reportPayload }) => ({
        markdown: '# Existing\n',
        html: '<pre>Existing</pre>',
        jsonSnapshot: { ...reportPayload, input: { keep: true }, revisionId: revision.revisionId },
        pcfxDebug: null,
      })
    );
    assert.ok(rev);
    const validBase = exportPipeSolverProjectSnapshot();

    // Reject bad payloads while active report context & project are open
    for (const bad of [
      '{not-valid-json',
      { ...structuredClone(validBase), schemaVersion: 'pipe-solver-project-v99' },
    ]) {
      const outcome = importPipeSolverProjectSnapshot(typeof bad === 'string' ? bad : JSON.stringify(bad));
      assert.equal(outcome.ok, false);
      assert.equal(useAppStore.getState().activeReportContext?.runId, context.runId);
      assert.equal(useAppStore.getState().reportHistory[0].revisionId, rev.revisionId);
    }

    usePipeSolverMockSession.getState().load('2d', PIPE_SOLVER_MOCKS['2d'][0]);
    const beforeMock = usePipeSolverMockSession.getState().fixture?.id;

    const badPayloads = [
      '{not-valid-json',
      { ...structuredClone(validBase), schemaVersion: 'pipe-solver-project-v99' },
      { ...structuredClone(validBase), settings: { ...validBase.settings, allowableStressPsi: -10 } },
      { ...structuredClone(validBase), geometry: { ...validBase.geometry, coordinateUnit: 'm' } },
      { ...structuredClone(validBase), geometry: { ...validBase.geometry, canonicalUnit: 'm' } },
      { ...structuredClone(validBase), projectVariant: '3d' },
      {
        ...structuredClone(validBase),
        geometry: {
          ...validBase.geometry,
          canonicalGeometry: { ...validBase.geometry.canonicalGeometry, schemaVersion: 'canonical-geometry-v9' },
        },
      },
      {
        ...structuredClone(validBase),
        extended: { ...validBase.extended, vessel: { ...validBase.extended.vessel, flangeCheckApplicable: 0 } },
      },
      {
        ...structuredClone(validBase),
        imported2D: { ...validBase.imported2D, specConfirmed: true },
      },
      { ...structuredClone(validBase), projectVariant: 'imported-2d', imported2D: { ...validBase.imported2D, analysisPayload: null } },
      { ...structuredClone(validBase), projectVariant: 'nested-rack', pipeRack: { ...validBase.pipeRack, lines: [validBase.pipeRack.lines[0]] } },
      {
        ...structuredClone(validBase),
        extended: { ...validBase.extended, anchors: { anchor1: 'MISSING_NODE', anchor2: null } },
      },
      { ...structuredClone(validBase), workspace: { schema: 'unknown-rvm-schema/v9' } },
      {
        ...structuredClone(validBase),
        reportEvidence: {
          ...validBase.reportEvidence,
          reportHistory: [
            validBase.reportEvidence.reportHistory[0],
            validBase.reportEvidence.reportHistory[0],
          ],
        },
      },
    ];

    // A project saved under the method's old ID still opens, as GUIDED_CANTILEVER.
    assert.equal(parseAndValidatePipeSolverProject({ ...structuredClone(validBase), methodology: 'FLUOR' }).methodology, 'GUIDED_CANTILEVER');

    for (const bad of badPayloads) {
      assert.throws(() => parseAndValidatePipeSolverProject(bad));
      const outcome = importPipeSolverProjectSnapshot(typeof bad === 'string' ? bad : JSON.stringify(bad));
      assert.equal(outcome.ok, false);
      assert.ok(outcome.error && outcome.error.length > 0);
      assert.equal(usePipeSolverMockSession.getState().fixture?.id, beforeMock);
      assert.equal(useAppStore.getState().engineeringDefaults.allowableStressPsi, 21500);
      assert.equal(useAppStore.getState().reportHistory.length, 1);
      assert.equal(useAppStore.getState().reportHistory[0].revisionId, rev.revisionId);
      assert.equal(useExtendedStore.getState().methodology, '2D_BUNDLE');
    }
  } finally {
    resetPhase3Stores();
  }
});

test('Phase 3: project files preserve cleared pressure and legacy workspace geometry', () => {
  resetPhase3Stores();
  try {
    useExtendedStore.getState().setActiveSubTab('3d');
    useExtendedStore.getState().updateVessel('designPress', null);
    useRvmWorkspaceStore.getState().importWorkspacePackage({
      schema: 'inputxml-managed-stage/v1',
      source: 'simulated.rvm',
      objects: [{ id: 'pipe-1', type: 'PIPE', apos: [0, 0, 0], lpos: [1000, 0, 0] }],
    }, 'legacy-project-test');
    const workspace = useRvmWorkspaceStore.getState().workspace;
    const saved = exportPipeSolverProjectSnapshot();
    assert.equal(saved.extended.vessel.designPress, null);
    assert.equal(saved.workspace.geometry.objects[0].id, 'pipe-1');
    resetPhase3Stores();

    const result = importPipeSolverProjectSnapshot(JSON.stringify(saved));
    assert.equal(result.ok, true, result.error);
    assert.equal(useExtendedStore.getState().vessel.designPress, null);
    assert.deepEqual(useRvmWorkspaceStore.getState().workspace, workspace);
  } finally {
    resetPhase3Stores();
  }
});

test('Phase 3: a failure during application restores the existing project, mock and reports', () => {
  resetPhase3Stores();
  try {
    const next = exportPipeSolverProjectSnapshot();
    next.extended.manual2DProfile.geometry.Vx = 99;
    next.pipeRack.globalSettings.anchorDistanceFt = 410;
    useExtendedStore.getState().update2DDimension('Vx', 61);
    const context = useAppStore.getState().setActiveReportContext({
      moduleId: 'calc-extended',
      title: 'Existing project report',
      input: { pressure: 240 },
      result: { status: 'SCREENING_ONLY' },
    });
    assert.ok(context);
    usePipeSolverMockSession.getState().load('2d', PIPE_SOLVER_MOCKS['2d'][0]);
    const pastApp = snapshotDataFields(useAppStore.getState());
    const pastExtended = snapshotDataFields(useExtendedStore.getState());
    const pastRack = snapshotDataFields(usePipeRackStore.getState());
    const pastMock = usePipeSolverMockSession.getState();

    const stop = usePipeRackStore.subscribe(state => {
      if (state.globalSettings.anchorDistanceFt === 410) throw new Error('Simulated apply failure');
    });
    try {
      const result = importPipeSolverProjectSnapshot(JSON.stringify(next));
      assert.equal(result.ok, false);
      assert.match(result.error, /Simulated apply failure/);
    } finally {
      stop();
    }

    assert.deepEqual(snapshotDataFields(useAppStore.getState()), pastApp);
    assert.deepEqual(snapshotDataFields(useExtendedStore.getState()), pastExtended);
    assert.deepEqual(snapshotDataFields(usePipeRackStore.getState()), pastRack);
    assert.equal(usePipeSolverMockSession.getState().project, pastMock.project);
    usePipeSolverMockSession.getState().restore();
    assert.equal(useAppStore.getState().activeReportContext.runId, context.runId);
    assert.equal(useExtendedStore.getState().manual2DProfile.geometry.Vx, 61);
  } finally {
    resetPhase3Stores();
  }
});

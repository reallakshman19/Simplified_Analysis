/**
 * Selectable Pipe Solver examples and independent benchmark expectations.
 * Inputs use the native solver units and can be cloned into an isolated mock session.
 * Expectations are [SIMULATED] screening cases, with explicit geometry references,
 * closed-form reactions, and the existing analytical rack fixture as the basis.
 */
import rackNested from '../../../benchmarks/fixtures/piperack/PR-LOOP-001.json' with { type: 'json' };
import rackSolo from '../../../benchmarks/fixtures/piperack/PR-BUNDLE-001.json' with { type: 'json' };
import rackNozzleMissing from '../../../benchmarks/fixtures/piperack/PR-MIST-001.json' with { type: 'json' };
import rackNozzleOverlimit from '../../../benchmarks/fixtures/piperack/PR-MIST-FAIL-001.json' with { type: 'json' };
import { RVM_SELECTED_GEOMETRY_WORKSPACE_PACKAGE_SCHEMA } from '../workspace/rvmSelectedGeometryWorkspace.js';
import { L_Bend_GM, MultiPlane_10Leg_GM } from './mock-data.js';

export const PIPE_SOLVER_METHODS = Object.freeze(['GUIDED_CANTILEVER', '2D_BUNDLE']);

const frictionFactor = 0.3;
const shortDropLimit_ft = 3;
const allowableStressPsi = 20000;
const hotModulusPsi = 28_300_000;
const expansionInPerFt = 0.0182;
const pipe = L_Bend_GM.inputs;
const profileDefaults = { Vx: 25, Vy: 16.5, Vx1: 18, Vx2: 14, L: 100, W: 10, H: 16 };
const noVessel = { vesselOD: 0, vesselThk: 0, nozzleRad: 0, designPress: 0, flangeClass: 150, momentArm: 0, flangeCheckApplicable: false };

/** @typedef {[number, number, number]} Coordinate */

/** @param {Coordinate[]} coordinates Reference path in feet. */
function route(coordinates) {
  const nodes = coordinates.map(([x, y, z], index) => ({ id: `n${index + 1}`, x, y, z }));
  return {
    nodes,
    segments: nodes.slice(1).map((end, index) => ({ id: `s${index + 1}`, startNodeId: nodes[index].id, endNodeId: end.id })),
    anchors: { anchor1: nodes[0].id, anchor2: nodes.at(-1).id },
  };
}

/** @param {Coordinate} net Absolute anchor separations in feet. @param {Coordinate} bending Perpendicular lengths in feet. */
function guidedAxes(net, bending, multiplier) {
  const odIn = 8.625;
  const idIn = 7.981;
  const inertiaIn4 = Math.PI * (odIn ** 4 - idIn ** 4) / 64;
  return Object.fromEntries(['X', 'Y', 'Z'].map((axis, index) => {
    const netDiff = net[index];
    const bendingLeg = bending[index];
    const delta = netDiff * expansionInPerFt;
    const lengthIn = 12 * bendingLeg;
    const force = multiplier * 3 * hotModulusPsi * inertiaIn4 * delta / lengthIn ** 3;
    const stress = 3 * hotModulusPsi * odIn * delta / lengthIn ** 2;
    return [axis, { netDiff, bendingLeg, delta, force, stress, maxStress: allowableStressPsi, status: stress <= allowableStressPsi ? 'PASS' : 'FAIL' }];
  }));
}

function expectationsByMethod(build) {
  return { GUIDED_CANTILEVER: build('GUIDED_CANTILEVER', 1), '2D_BUNDLE': build('2D_BUNDLE', 1.3) };
}

function simplified2DAxes(shape, geometry, multiplier) {
  const odIn = 8.625;
  const idIn = 7.981;
  const wtIn = (odIn - idIn) / 2;
  const inertiaIn4 = Math.PI * (odIn ** 4 - idIn ** 4) / 64;
  const strain = expansionInPerFt / 12;
  const E = hotModulusPsi;
  const maxStress = allowableStressPsi;
  const zeroRow = { netDiff: 0, bendingLeg: 0, delta: 0, force: 0, stress: 0, maxStress, status: 'PASS' };

  if (shape === 'L-Shape') {
    const Vx = 25;
    const Vy = 16.5;
    const dX = Vx * 12 * strain;
    const dY = Vy * 12 * strain;
    const Lv = Vy * 12;
    const Lu = Vx * 12;
    const fX = multiplier * 3 * E * inertiaIn4 * dX / Lv ** 3;
    const sX = 3 * E * odIn * dX / Lv ** 2;
    const fY = multiplier * 3 * E * inertiaIn4 * dY / Lu ** 3;
    const sY = 3 * E * odIn * dY / Lu ** 2;
    return {
      X: { netDiff: Vx, bendingLeg: Vy, delta: dX, force: fX, stress: sX, maxStress, status: sX <= maxStress ? 'PASS' : 'FAIL' },
      Y: { netDiff: Vy, bendingLeg: Vx, delta: dY, force: fY, stress: sY, maxStress, status: sY <= maxStress ? 'PASS' : 'FAIL' },
      Z: { ...zeroRow },
    };
  }
  if (shape === 'Z-Shape') {
    const Vx1 = 18;
    const Vx2 = 14;
    const Vy = geometry.Vy ?? 20;
    const La1 = Vx1 * 12;
    const La2 = Vx2 * 12;
    const Lb = Vy * 12;
    const dA = (La1 + La2) * strain;
    const dB = Lb * strain;
    const denom = La1 ** 3 + La2 ** 3;
    const dB1 = dB * (La1 ** 3) / denom;
    const dB2 = dB * (La2 ** 3) / denom;
    const sbOff = 3 * E * odIn * dA / Lb ** 2;
    const sb1 = 3 * E * odIn * dB1 / La1 ** 2;
    const sb2 = 3 * E * odIn * dB2 / La2 ** 2;
    const sMaxX = Math.max(Math.hypot(sbOff, sb1), Math.hypot(sbOff, sb2));
    const sMaxY = Math.max(sb1, sb2);
    const fX = multiplier * 3 * E * inertiaIn4 * dA / Lb ** 3;
    const fY = multiplier * 3 * E * inertiaIn4 * dB / denom;
    return {
      X: { netDiff: Vx1 + Vx2, bendingLeg: Vy, delta: dA, force: fX, stress: sMaxX, maxStress, status: sMaxX <= maxStress ? 'PASS' : 'FAIL' },
      Y: { netDiff: Vy, bendingLeg: Vx1 + Vx2, delta: dB, force: fY, stress: sMaxY, maxStress, status: sMaxY <= maxStress ? 'PASS' : 'FAIL' },
      Z: { ...zeroRow },
    };
  }
  const S = geometry.L ?? 100;
  const G = geometry.L ?? 100;
  const H = geometry.H ?? 16;
  const W = geometry.W ?? 10;
  const R = 1.5 * odIn;
  const Rft = R / 12;
  const h = (wtIn * R) / (((odIn - wtIn) / 2) ** 2);
  const k = Math.max(1.65 / h, 1.0);
  const beta = Math.max(0.9 / (h ** (2 / 3)), 1.0);
  const Lloop = 2 * Math.PI * Rft * k + 2 * H + G - 8 * Rft;
  const Zbar = (Math.PI * Rft * k + W + H - 4 * Rft) * H / Lloop;
  const AA = (2 * W + H - 6 * Rft) * (H ** 2) / 2;
  const BB = ((H - 2 * Rft) ** 3) / 6;
  const CC = (((H ** 2) + 3 * (Rft ** 2) - 2 * H * Rft) * Math.PI / 4 + H * Rft - 2 * (Rft ** 2)) * 4 * Rft * k;
  const Ix = AA + BB + CC - (Zbar ** 2) * Lloop;
  const deltaX = S * expansionInPerFt;
  const Zsec = inertiaIn4 / (odIn / 2);
  const Fx = E * inertiaIn4 * deltaX / (Ix * 1728);
  const Fz = G === 0 ? 0 : (Fx * Zbar) / G;
  const stressLoop = Math.max(((H - Zbar) * 12 * Fx) * beta / Zsec, (Zbar * 12 * Fx) * beta / Zsec);
  return {
    X: { netDiff: S, bendingLeg: 2 * H, delta: deltaX, force: multiplier * Fx, stress: stressLoop, maxStress, status: stressLoop <= maxStress ? 'PASS' : 'FAIL' },
    Y: { ...zeroRow, force: multiplier * Fz },
    Z: { ...zeroRow },
  };
}

function configure2D(id, label, geometry, reference, status) {
  return {
    id, label, subtab: '2d',
    inputs: { shape: label, geometry: { ...profileDefaults, ...geometry }, pipe, frictionFactor, shortDropLimit_ft },
    engineInput: {
      ...reference,
      inputs: { ...pipe, frictionFactor },
      vessel: noVessel,
      boundaryMovement: { x: 0, y: 0, z: 0 },
      constraints: { maxStress: allowableStressPsi },
      shortDropLimit_ft,
    },
    expectations: expectationsByMethod((method, multiplier) => ({
      status,
      axes: simplified2DAxes(label, { ...profileDefaults, ...geometry }, multiplier),
    })),
  };
}

const l2D = configure2D('2d-l', 'L-Shape', {}, route([[0, 0, 0], [25, 0, 0], [25, 16.5, 0]]), 'SCREENING_ONLY');
const z2D = configure2D('2d-z', 'Z-Shape', { Vy: 20 }, route([[0, 0, 0], [18, 0, 0], [18, 20, 0], [32, 20, 0]]), 'SCREENING_ONLY');
const u2D = configure2D('2d-u', 'U-Loop', {}, route([[0, 0, 0], [45, 0, 0], [45, 16, 0], [55, 16, 0], [55, 0, 0], [100, 0, 0]]), 'SCREENING_ONLY');

const missingMist = {
  interactionRatio: null,
  status: 'NOT_QUALIFIED',
  diagnostic: 'Vendor nozzle loads missing: F_r, M_l, M_c are required for qualified MIST/nozzle check.',
};

function configure3D(id, label, reference, net, bending, shortDropsIgnored, status, mist, flange) {
  return {
    id, label, subtab: '3d',
    inputs: { ...reference, inputs: { ...reference.inputs, frictionFactor }, shortDropLimit_ft },
    expectations: expectationsByMethod((method, multiplier) => ({
      status,
      axes: guidedAxes(net, bending, multiplier),
      meta: { shortDropsIgnored },
      mist,
      flange,
    })),
  };
}

const l3D = configure3D('3d-l', 'L-bend', L_Bend_GM, [16.5, 25, 0], [25, 16.5, 41.5], 0, 'SCREENING_ONLY', missingMist, { status: 'SCREENING_ONLY' });
const z3D = configure3D('3d-z', 'Z-offset', {
  ...L_Bend_GM,
  ...route([[0, 0, 0], [18, 0, 0], [18, 0, 20], [32, 0, 20]]),
}, [32, 0, 20], [20, 52, 32], 0, 'SCREENING_ONLY', missingMist, { status: 'SCREENING_ONLY' });
const u3D = configure3D('3d-u', 'U-Loop', {
  ...L_Bend_GM,
  ...route([[0, 0, 0], [45, 0, 0], [45, 0, 16], [55, 0, 16], [55, 0, 0], [100, 0, 0]]),
}, [100, 0, 0], [32, 132, 100], 0, 'SCREENING_ONLY', missingMist, { status: 'SCREENING_ONLY' });
const multiplane3D = configure3D('3d-ten-leg', 'Ten-leg multiplane', {
  ...MultiPlane_10Leg_GM,
  vessel: { ...MultiPlane_10Leg_GM.vessel, vendorNozzleLoads: { F_r: 1000, M_l: 2000, M_c: 3000 } },
}, [50, 30, 1], [67, 77, 90], 1, 'PASSED', {
  K: 116838.23333051578, interactionRatio: 0.06779862303854343, status: 'PASS',
// App 2 spiral-wound G for 8" class 300 = 9.83579 in (was 10.625, the raised face): EL = 16 hypot(2000, 3000) + 4(1000)G,
// capacity = pi G^3 (2(655) - 435).
}, { status: 'PASS', equivalentLoad: 97031.96797582359, allowableCapacity: 2615683.887698212 });

function rackMock(id, label, input, expectations) {
  return {
    id, label, subtab: 'piperack',
    inputs: {
      lines: input.lines,
      globalSettings: input.globalSettings,
      globalInputs: { ...input.globalInputs, frictionFactor },
    },
    expectations,
  };
}

function rackExpected(lineIndices, widths, multiplier) {
  const lines = lineIndices.map((index, position) => {
    const { lineId: id, delta, loopOrder, L_req_ft: gcLength } = rackNested.expected.lineResults[index];
    const size = rackNested.input.lines[index].sizeNps;
    const W_ft = widths[position];
    const L_req_ft = gcLength * multiplier;
    return {
      id, delta, loopOrder, nestingPosition: position + 1,
      dimensions: { W_ft, L_req_ft, H_ft: (L_req_ft - W_ft) / 2, G1_ft: size / 3, G2_ft: 7 * size / 6 },
    };
  });
  return { status: 'PASSED', sortedLineIds: lines.map(({ id }) => id), governingLine: { id: lines[0].id }, lines };
}

const nestedRack = rackMock('rack-nested', 'Three nested U-loops', rackNested.input,
  expectationsByMethod((method, multiplier) => rackExpected([0, 1, 2], [12.5, 7.5, 2.5], multiplier)));
const soloRack = rackMock('rack-solo', 'Standalone U-loop', rackSolo.input,
  expectationsByMethod((method, multiplier) => rackExpected([0], [2.5], multiplier)));

export const PIPE_SOLVER_WORKSPACE_PACKAGE = {
  schema: RVM_SELECTED_GEOMETRY_WORKSPACE_PACKAGE_SCHEMA,
  source: {
    app: '3D_Viewer', sourceModelName: 'BM_CII', sourceFileName: 'BM_CII.rvm', scopeMode: 'selected', capturedAt: '2026-06-23T00:00:00.000Z',
  },
  axisTransform: { verticalAxis: 'Z', northAxis: 'Y', handedness: 'right' },
  geometry: {
    objects: [
      {
        id: 'PIPE-100-A', name: 'Pipe 100', type: 'PIPE', sourcePath: '/UNIT/LINE-100',
        sourceAttributes: { LINE_NO: '8-L100-STEAM', PIPING_CLASS: '66620M0' },
        attributes: { enrichment: {
          lineList: { lineNo: '8-L100-STEAM' }, pipingClass: { className: '66620M0' },
          audit: { confidence: 1, missing: [], conflicts: [], needsReview: false },
        } },
      },
      {
        id: 'SUP-100-A', name: 'Support 100', type: 'ATTA', sourcePath: '/UNIT/LINE-100/SUPPORT', sourceAttributes: {},
        attributes: { enrichment: { audit: { confidence: null, missing: ['lineList'], conflicts: [], needsReview: true } } },
      },
    ],
    supports: [{ id: 'SUP-100-A', type: 'ATTA' }],
    branches: [{ id: 'branch:1', lineNo: '8-L100-STEAM', objectIds: ['PIPE-100-A'] }],
  },
  enrichment: {
    stats: { objects: 2, resolved: 1, conflicts: 0, missing: 1, approximate: 0 },
    diagnostics: [{ objectId: 'SUP-100-A', objectName: 'Support 100', type: 'ATTA', missing: ['lineList'] }],
  },
  packageHash: 'abc123',
};

const workspace = {
  id: 'workspace-rvm', label: 'RVM pipe and support', subtab: 'workspace', inputs: PIPE_SOLVER_WORKSPACE_PACKAGE,
  expectations: expectationsByMethod(() => ({
    summary: { objects: 2, pipes: 1, supports: 1, branches: 1, resolved: 1, conflicts: 0, missing: 1 },
    source: { sourceModelName: 'BM_CII', sourceFileName: 'BM_CII.rvm', scopeMode: 'selected' },
    objectIds: ['PIPE-100-A', 'SUP-100-A'],
    diagnostic: { objectId: 'SUP-100-A', missing: ['lineList'] },
  })),
};

const config = {
  id: 'config-pipe', label: 'NPS 8 Schedule 40 carbon steel', subtab: 'config',
  inputs: { pipe, database: 'pipe_properties', units: 'imperial', flangeClass: 300 },
  expectations: expectationsByMethod(() => ({
    nominalSize: 8, schedule: '40', odIn: 8.625, wallIn: 0.322, temperatureF: 300, material: 'Carbon Steel',
    expansionInPer100Ft: 1.82, modulusMpsi: 28.3, flangeClass: 300, ratingPsi: 655, allowableStressPsi,
  })),
};

const solverMocks = [l2D, z2D, u2D, l3D, z3D, u3D, multiplane3D, soloRack, nestedRack];

export const PIPE_SOLVER_DEBUG_MOCKS = Object.freeze(solverMocks.map(({ id, label, subtab }) => ({
  id: id === '3d-ten-leg' ? 'debug-trace' : `debug-${id}`,
  label: `${({ '2d': '2D', '3d': '3D', piperack: 'Rack' })[subtab]} ${label} trace`,
  subtab: 'debug',
  inputs: { sourceMockId: id },
  expectations: expectationsByMethod((method, multiplier) => ({ sourceMockId: id, methodology: method, multiplier })),
})));

export const PIPE_SOLVER_MOCKS = Object.freeze({
  workspace: [workspace],
  '2d': [l2D, z2D, u2D],
  '3d': [l3D, z3D, u3D, multiplane3D],
  piperack: [soloRack, nestedRack],
  config: [config],
  debug: [PIPE_SOLVER_DEBUG_MOCKS.find(({ id }) => id === 'debug-trace')],
});

const overstress2D = configure2D('2d-u-overstress', 'U-Loop', { H: 5 }, route([[0, 0, 0], [45, 0, 0], [45, 5, 0], [55, 5, 0], [55, 0, 0], [100, 0, 0]]), 'FAILED');

export const PIPE_SOLVER_REGRESSION_MOCKS = Object.freeze([
  { ...overstress2D, label: 'U-Loop overstress' },
  {
    id: '2d-u-invalid-width', label: 'U-Loop width equals span', subtab: '2d',
    inputs: { ...u2D.inputs, geometry: { ...u2D.inputs.geometry, W: 100 } },
    expectations: expectationsByMethod(() => ({ error: 'Loop width must be smaller than the anchor distance.' })),
  },
  {
    id: '2d-sketcher-l', label: 'Sketcher L-route handoff', subtab: '2d',
    inputs: { coordinatesMm: [[0, 0, 0], [1000, 0, 0], [1000, 1000, 0]] },
    expectations: expectationsByMethod(() => ({ nodeCount: 3, segmentCount: 2, anchorsRequired: true, confirmationRequired: true })),
  },
  rackMock('rack-too-wide', 'Nested U-loops wider than anchor span', {
    ...rackNested.input, globalSettings: { ...rackNested.input.globalSettings, anchorDistanceFt: 12.5 },
  }, expectationsByMethod(() => ({ status: 'NOT_QUALIFIED', diagnostics: [{ code: 'RACK_LOOP_TOO_WIDE' }], lines: [] }))),
  rackMock('rack-nozzle-missing', 'Vessel line with missing loads', rackNozzleMissing.input,
    expectationsByMethod(() => ({ status: 'NOT_QUALIFIED', diagnostics: [{ code: 'MIST_VENDOR_LOADS_MISSING' }] }))),
  rackMock('rack-nozzle-overlimit', 'Vessel line with over-limit loads', rackNozzleOverlimit.input,
    expectationsByMethod(() => ({ status: 'FAILED', lines: [{ id: 'V2', mistResult: { status: 'FAILED', interactionRatio: 2.2 } }] }))),
]);

const mockById = new Map([
  workspace, ...solverMocks, config, ...PIPE_SOLVER_DEBUG_MOCKS, ...PIPE_SOLVER_REGRESSION_MOCKS,
].map((mock) => [mock.id, mock]));

/** @param {string} id Stable fixture identifier. */
export function getPipeSolverMock(id) {
  return mockById.get(id);
}

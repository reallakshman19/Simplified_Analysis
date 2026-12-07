/**
 * BENCHMARK UPDATE LOG:
 * 2026-04-27 — Agent 1-GC3D fixed double SRSS combination (G-1).
 *   Expected SE values updated. New values verified by hand calculation.
 *   Previous values archived in benchmarks/expected/3d/archive-pre-srss-fix/.
 * 2026-04-27 — Agent 1-EXT fixed force formula unit (E-1, ×1728 not ×144).
 *   Force expected values updated. Stress values unchanged.
 */

import { runExtendedSolver } from './src/calc-extended/solver/ExtendedSolver.js';
import { solvePipeRack } from './src/piperack/solver/PipeRackSolver.js';

test('BM1: L-Bend', () => {
    const nodes = [
        { id: 'A', x: 0, y: 0, z: 0 },
        { id: 'B', x: 393.701, y: 0, z: 0 },
        { id: 'C', x: 393.701, y: 196.85, z: 0 }
    ];

    const segments = [
        { id: 'S1', startNodeId: 'A', endNodeId: 'B' },
        { id: 'S2', startNodeId: 'B', endNodeId: 'C' }
    ];

    const payloadGC = {
        nodes,
        segments,
        anchors: { anchor1: 'A', anchor2: 'C' },
        inputs: {
            material: 'Carbon Steel',
            sizeNps: 8,
            schedule: '40',
            tOperate: 302, // 150 C
            frictionFactor: 0.3,
            corrosionAllowance: 0.125,
            millTolerance: 12.5
        },
        boundaryMovement: { x: 0, y: 0, z: 0 },
        vessel: { vesselOD: 72, vesselThk: 0.5, nozzleRad: 6, flangeClass: 300, designPress: 450, momentArm: 12 },
        constraints: [],
        methodology: 'GUIDED_CANTILEVER'
    };

    const payload2D = { ...payloadGC, methodology: '2D_BUNDLE' };

    const resF = runExtendedSolver(payloadGC);
    const res2D = runExtendedSolver(payload2D);

    console.log("=== BM1: L-Bend ===");
    console.log("GUIDED_CANTILEVER Output X-Ax: Stress =", resF.axes.X.stress.toFixed(2), "psi, Delta =", resF.axes.X.delta.toFixed(4), "in");
    console.log("2D_BD Output X-Ax: Stress =", res2D.axes.X.stress.toFixed(2), "psi, Delta =", res2D.axes.X.delta.toFixed(4), "in");
});

test('BM2: Z-Bend', () => {
    const nodes = [
        { id: 'A', x: 0, y: 0, z: 0 },
        { id: 'B', x: 0, y: 240, z: 0 }, // 20ft = 240in
        { id: 'C', x: 120, y: 240, z: 0 }, // 10ft = 120in
        { id: 'D', x: 120, y: 480, z: 0 } // 40ft = 480in
    ];

    const segments = [
        { id: 'S1', startNodeId: 'A', endNodeId: 'B' },
        { id: 'S2', startNodeId: 'B', endNodeId: 'C' },
        { id: 'S3', startNodeId: 'C', endNodeId: 'D' }
    ];

    const payloadGC = {
        nodes,
        segments,
        anchors: { anchor1: 'A', anchor2: 'D' },
        inputs: {
            material: 'Austenitic Stainless Steel 18 Cr 8 Ni',
            sizeNps: 8,
            schedule: '40',
            tOperate: 400,
            frictionFactor: 0.3,
            corrosionAllowance: 0.125,
            millTolerance: 12.5
        },
        boundaryMovement: { x: 0, y: 0, z: 0 },
        vessel: { vesselOD: 72, vesselThk: 0.5, nozzleRad: 6, flangeClass: 300, designPress: 450, momentArm: 12 },
        constraints: [],
        methodology: 'GUIDED_CANTILEVER'
    };

    const payload2D = { ...payloadGC, methodology: '2D_BUNDLE' };

    const resF = runExtendedSolver(payloadGC);
    const res2D = runExtendedSolver(payload2D);

    console.log("=== BM2: Z-Bend ===");
    console.log("GUIDED_CANTILEVER Output Y-Ax: Stress =", resF.axes.Y.stress.toFixed(2), "psi");
    console.log("2D_BD Output Y-Ax: Stress =", res2D.axes.Y.stress.toFixed(2), "psi");
});

test('BM3: U-Loop (Pipe Rack)', () => {
    const globalSettings = {
        anchorDistanceFt: 100, // 50 + 50
        defaultSpacingFt: 2.5,
        allowableStressPsi: 20000
    };

    const lines = [
        {
            id: 'L1',
            sizeNps: 8,
            schedule: '40',
            material: 'Carbon Steel',
            tOperate: 572,
            hasVessel: false
        }
    ];

    const globalInputs = { frictionFactor: 0.3 };

    const resF = solvePipeRack(lines, globalSettings, 'GUIDED_CANTILEVER', globalInputs);
    const res2D = solvePipeRack(lines, globalSettings, '2D_BUNDLE', globalInputs);

    console.log("=== BM3: U-Loop (Pipe Rack) ===");
    console.log("GUIDED_CANTILEVER Dimensions: W=", resF.lines[0].dimensions.W_ft.toFixed(2), "H=", resF.lines[0].dimensions.H_ft.toFixed(2), "Req L=", resF.lines[0].dimensions.L_req_ft.toFixed(2));
    console.log("2D_BD Dimensions: W=", res2D.lines[0].dimensions.W_ft.toFixed(2), "H=", res2D.lines[0].dimensions.H_ft.toFixed(2), "Req L=", res2D.lines[0].dimensions.L_req_ft.toFixed(2));
});

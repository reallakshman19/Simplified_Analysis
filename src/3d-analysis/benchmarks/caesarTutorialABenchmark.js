import { runPcdSolver } from '../../core/pcd/pcdApi.js';
import { benchmarkFrame, requireBenchmark, sectionAtStation } from './appendixSFrame.js';
import { buildCaesarTutorialAInput, MOUNT_PRELOAD, TUTORIAL_A_UNITS } from './caesarTutorialAInput.js';
import { movementReference, reactionReference, sustainedReference, expansionReference } from './caesarTutorialAReference.js';

const { IN, PSI, LBF } = TUTORIAL_A_UNITS;
const displacementComponents = ['DX', 'DY', 'DZ', 'RX', 'RY', 'RZ'];
const forceComponents = ['FX', 'FY', 'FZ', 'MX', 'MY', 'MZ'];
const quantities = ['axialN', 'bendingYNmm', 'bendingZNmm', 'torsionNmm'];

function check(group, label, units, expected, actual) {
  requireBenchmark(Number.isFinite(actual), 'Tutorial A result unavailable for ' + label + '.');
  return { group, label, units, expected, actual, difference: actual - expected };
}

function nodeResult(frame, id) {
  const mapped = id === '29' ? sectionAtStation(frame, '28-30', 0.5).nodeId : id;
  const node = frame.nodeResults[mapped];
  requireBenchmark(node, 'Tutorial A node unavailable: ' + id);
  return node;
}

function movementChecks(frames) {
  return Object.entries(movementReference).flatMap(([caseId, reference]) =>
    Object.entries(reference).flatMap(([id, values]) => {
      const { displacement } = nodeResult(frames[caseId], id);
      return values.map((expected, axis) => check('Movements',
        [caseId, id, displacementComponents[axis]].join(' '),
        axis < 3 ? 'in' : 'deg', expected, displacement[axis] * (axis < 3 ? 1 / IN : 180 / Math.PI)));
    }));
}

function reactionChecks(frames) {
  return Object.entries(reactionReference).flatMap(([caseId, reference]) =>
    Object.entries(reference).flatMap(([id, values]) => {
      const { reaction } = nodeResult(frames[caseId], id);
      return values.map((expected, axis) => {
        // PCD reports the support's force on the pipe. Add the hanger's
        // applied preload to its elastic reaction before reversing the sign.
        const preload = id === '28' && axis === 1 ? MOUNT_PRELOAD : 0;
        const unitFactor = axis < 3 ? LBF : LBF * 12 * IN;
        return check(id === '5' ? 'Pump discharge nozzle' : 'Support reactions',
          [caseId, id, forceComponents[axis]].join(' '),
          axis < 3 ? 'lbf' : 'ft·lbf', expected, -(reaction[axis] + preload) / unitFactor);
      });
    }));
}

function stationStress({ element, sample }, normal, sif, { sustained = false, headerWallMm } = {}) {
  const { odMm, nominalWallMm } = element.recoverySection;
  const corrosion = sustained ? 0.0313 * IN : 0;
  const wall = nominalWallMm - corrosion;
  const bore = odMm - 2 * wall;
  const area = Math.PI / 4 * (odMm ** 2 - bore ** 2);
  const sectionModulus = Math.PI / 32 * (odMm ** 4 - bore ** 4) / odMm;
  const dot = (v, w) => v.reduce((sum, item, i) => sum + item * w[i], 0);
  const [, localY, localZ] = element.localAxes;
  const inPlane = sample.bendingYNmm * dot(localY, normal) + sample.bendingZNmm * dot(localZ, normal);
  const outOfPlane = Math.sqrt(Math.max(0, sample.bendingYNmm ** 2 + sample.bendingZNmm ** 2 - inPlane ** 2));
  // The published SUS report used full directional SIFs. Its bending at 10 on
  // 5–10 is independently recoverable from the pump reaction and span length.
  const effectiveBranchWall = headerWallMm && Math.min(headerWallMm, Math.max(...sif) * nominalWallMm) - corrosion;
  const bendingModulus = effectiveBranchWall
    ? Math.PI * ((odMm - nominalWallMm) / 2) ** 2 * effectiveBranchWall : sectionModulus;
  const pressureForce = sustained ? element.pressure.internalMPa * Math.PI * bore ** 2 / 4 : 0;
  const axial = Math.abs(sample.axialN + pressureForce) / area;
  const bending = Math.hypot(sif[0] * inPlane, sif[1] * outOfPlane) / bendingModulus;
  return Math.hypot(axial + bending, sample.torsionNmm / sectionModulus) / PSI;
}

function stressChecks(frames, segments) {
  const members = new Map(segments.map(member => [member.id, member]));
  const sustained = sustainedReference.map(([member, end, location, expected, teeSif, header]) => {
    const meta = members.get(member).meta;
    const normal = meta.arc?.normal ?? [0, 0, 1];
    const bend = meta.bendFactors;
    const factors = teeSif ?? (bend ? [bend.sifInPlane, bend.sifOutOfPlane] : [1, 1]);
    const stress = stationStress(sectionAtStation(frames.SUS, member, end), normal, factors, {
      sustained: true, headerWallMm: members.get(header)?.meta.pipe.wall_mm,
    });
    return check('SUS code stress', 'SUS ' + location + ' · ' + member, 'psi', expected, stress);
  });
  const expansion = expansionReference.ends.map(([member, end]) => {
    const hot = sectionAtStation(frames.OPE, member, end);
    const cold = sectionAtStation(frames.SUS, member, end);
    const sample = Object.fromEntries(quantities.map(key => [key, hot.sample[key] - cold.sample[key]]));
    return { member, stressPsi: stationStress({ ...hot, sample }, [0, 0, 1], expansionReference.sif) };
  }).reduce((a, b) => a.stressPsi >= b.stressPsi ? a : b);
  return {
    sustained,
    expansion: check('EXP code stress', 'EXP node 10 · header max', 'psi', expansionReference.stressPsi, expansion.stressPsi),
    expansionMember: expansion.member,
  };
}

export function runCaesarTutorialABenchmark({ input = buildCaesarTutorialAInput(), solve = runPcdSolver } = {}) {
  const run = solve('piping-load-cases', input);
  const frames = {
    SUS: benchmarkFrame(run.results?.cases?.SUS, 'Tutorial A SUS'),
    OPE: benchmarkFrame(run.results?.cases?.OPE, 'Tutorial A OPE'),
  };
  requireBenchmark(frames.OPE.thermalLoadBasis === 'THERMAL_INCLUDED',
    'Tutorial A operating result is missing thermal loading.');
  const contact = Object.entries(frames).map(([caseId, frame]) => {
    const record = nodeResult(frame, '35').contacts.find(item => item.axis === 'y');
    requireBenchmark(record, 'Tutorial A node 35 contact unavailable.');
    return { caseId, expected: caseId === 'SUS' ? 'Bearing' : 'Lifted off',
      actual: record.active ? 'Bearing' : 'Lifted off', clearanceMm: record.clearanceMm };
  });
  const stress = stressChecks(frames, input.geometry.segments);
  return {
    checks: [...movementChecks(frames), ...reactionChecks(frames), ...stress.sustained, stress.expansion],
    contact, expansionMember: stress.expansionMember,
    frameResidualMax: Math.max(frames.OPE.freeResidualMax, frames.SUS.freeResidualMax),
    nativeStatus: { sustained: run.results.cases.SUS.frame.status, operating: run.results.cases.OPE.frame.status },
  };
}

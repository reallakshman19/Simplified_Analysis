import { build3DSimplifiedModelContract, validate3DSimplifiedModelContract } from '../model/3dSimplifiedModelContract.js';
import { parseCalc3DProject } from '../project/calc3DProject.js';
import { loadCaseInput } from '../solvers/pcdLoadCases.js';
import { supportLoadOptionsOf } from '../store/supportLoadOptions.js';

export const APPENDIX_S_ELBOW = 'B31J2017_UNFLANGED_90';

export function requireBenchmark(condition, message) {
  if (!condition) throw new Error(message);
}

export function appendixProjectInput(project, label) {
  const parsed = parseCalc3DProject(project);
  const state = { ...parsed, ...parsed.model, ...parsed.settings };
  const model = build3DSimplifiedModelContract(state);
  requireBenchmark(validate3DSimplifiedModelContract(model).status === 'READY', `The ${label} benchmark model is incomplete.`);
  const { verticalAxis, cases } = supportLoadOptionsOf(state);
  return { model, options: { verticalAxis, ...cases } };
}

export function compileAppendixFrame({ model, options }, bilateralNodes) {
  const input = loadCaseInput(model, options);
  const nodeOverrides = { ...input.baseSettings.nodeOverrides };
  for (const id of bilateralNodes) nodeOverrides[id] = { restraint: { y: true } };
  const segments = input.geometry.segments.map((segment) => {
    if (!segment.meta.arc) return segment;
    const { bendFactors: _legacyBendFactors, codeProperties, ...meta } = segment.meta;
    const { sustainedAxial: _ia, sustainedInPlane: _ii, sustainedOutOfPlane: _io, sustainedTorsion: _it,
      rangeAxial: _ra, rangeInPlane: _ri, rangeOutOfPlane: _ro, rangeTorsion: _rt, ...code } = codeProperties;
    const sweep = Math.abs(meta.arc.sweepRad);
    return { ...segment, meta: { ...meta, codeProperties: code,
      // Convert tangent setbacks' mass to circular arc mass at the same kg/m.
      massKg: meta.massKg * sweep / (2 * Math.tan(sweep / 2)),
      bendFactorMethod: APPENDIX_S_ELBOW, bendPressureCorrection: 'YES',
    } };
  });
  return { ...input, geometry: { ...input.geometry, segments }, baseSettings: { ...input.baseSettings, nodeOverrides,
    // Keep pressure in the elbow factors and membrane stress and exclude pressure elongation.
    pressure: { ...input.baseSettings.pressure, axialBasis: 'MEMBRANE_ONLY' },
  } };
}

export function benchmarkFrame(record, label) {
  const frame = record?.frame;
  requireBenchmark(frame && ['CALCULATED', 'PARTIAL'].includes(frame.status), `${label} frame unavailable.`);
  requireBenchmark(frame.results.contactConverged === true, `${label} contact did not converge.`);
  requireBenchmark(Number.isFinite(frame.results.freeResidualMax) && frame.results.freeResidualMax < 0.1,
    `${label} did not meet the equilibrium residual limit.`);
  return frame.results;
}

export function sectionAtStation(frame, memberId, fraction) {
  const mesh = frame.componentMesh?.[memberId];
  const atStart = fraction === 0;
  let elementId = memberId;
  if (mesh?.stations) {
    const cut = atStart ? mesh.stations[0] : mesh.stations.find((piece) => Math.abs(piece.endMm - mesh.lengthMm * fraction) < 1e-6);
    requireBenchmark(cut, `The mesh needs a station at ${memberId} ${fraction}.`);
    elementId = cut.childId;
  }
  const element = frame.elementResults[elementId];
  requireBenchmark(element, `Element unavailable at ${memberId} ${fraction}.`);
  return { elementId, element, nodeId: atStart ? element.startNodeId : element.endNodeId,
    sample: element.sectionRecovery.sections.at(atStart ? 0 : -1) };
}

export function stressAtStation({ element, sample }, factors, allowanceMm, pressureForceN = 0) {
  const { odMm, nominalWallMm } = element.recoverySection;
  const bore = odMm - 2 * (nominalWallMm - allowanceMm);
  const area = Math.PI * (odMm ** 2 - bore ** 2) / 4;
  const sectionModulus = Math.PI * (odMm ** 4 - bore ** 4) / (32 * odMm);
  const axial = factors.axial * (sample.axialN + pressureForceN) / area;
  const bending = Math.hypot(factors.outOfPlane * sample.bendingYNmm, factors.inPlane * sample.bendingZNmm) / sectionModulus;
  const torsion = factors.torsion * sample.torsionNmm / (2 * sectionModulus);
  return Math.hypot(Math.abs(axial) + bending, 2 * torsion);
}

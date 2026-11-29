import { connectedNodesById } from '../../core/geometry/segmentConnectivity.js';
import { readFiniteNumber } from '../../core/solvers/readFiniteNumber.js';

const GRAVITY_M_S2 = 9.80665;

function round(value, digits) {
  if (!Number.isFinite(value)) return null;
  const factor = 10 ** digits;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

function mmToM(value) {
  const mm = readFiniteNumber(value);
  return mm === null ? null : mm / 1000;
}

function segmentLengthM(segment) {
  return mmToM(segment.length_mm);
}

function pipeMetalMassKg(segment) {
  const od_m = mmToM(segment.pipe?.od_mm);
  const wall_m = mmToM(segment.pipe?.wall_mm);
  const length_m = segmentLengthM(segment);
  const density = readFiniteNumber(segment.pipe?.materialDensity_kg_m3);

  if (!(wall_m > 0 && od_m > 2 * wall_m && length_m > 0 && density > 0)) return null;

  const id_m = od_m - 2 * wall_m;
  const metalArea_m2 = (Math.PI / 4) * ((od_m ** 2) - (id_m ** 2));

  return metalArea_m2 * length_m * density;
}

function fluidMassKg(segment) {
  const od_m = mmToM(segment.pipe?.od_mm);
  const wall_m = mmToM(segment.pipe?.wall_mm);
  const length_m = segmentLengthM(segment);
  const density = readFiniteNumber(segment.contents?.fluidDensity_kg_m3);

  if (density === 0) return 0;
  if (!(wall_m > 0 && od_m > 2 * wall_m && length_m > 0 && density > 0)) return null;

  const id_m = od_m - 2 * wall_m;
  const fluidArea_m2 = (Math.PI / 4) * (id_m ** 2);

  return fluidArea_m2 * length_m * density;
}

function insulationMassKg(segment) {
  const od_m = mmToM(segment.pipe?.od_mm);
  const thickness_m = mmToM(segment.insulation?.thickness_mm);
  const length_m = segmentLengthM(segment);
  const density = readFiniteNumber(segment.insulation?.density_kg_m3);

  if (thickness_m === 0) return 0;
  if (!(od_m > 0 && thickness_m > 0 && length_m > 0 && density > 0)) return null;

  const insulationOuterDiameter_m = od_m + 2 * thickness_m;
  const insulationArea_m2 =
    (Math.PI / 4) * ((insulationOuterDiameter_m ** 2) - (od_m ** 2));

  return insulationArea_m2 * length_m * density;
}

function componentMassKg(segment) {
  const value = segment.component?.componentWeight_kg;
  if (value == null && segment.type === 'PIPE') return 0;
  const mass = readFiniteNumber(value);
  return mass !== null && mass >= 0 ? mass : null;
}

function buildSupportMap(model) {
  const map = new Map();

  for (const support of model.supports || []) {
    map.set(support.nodeId, {
      supportId: support.id,
      nodeId: support.nodeId,
      type: support.type,
      restraint: support.restraint,
      frictionFactor: support.frictionFactor,
      knownReaction_N: 0,
      incomplete: false,
      assignedSegments: [],
    });
  }

  return map;
}

function groupSupportsByConnectedNodes(supportMap, connectedNodes) {
  const supportsByComponent = new Map();
  for (const nodeId of supportMap.keys()) {
    const component = connectedNodes.get(nodeId);
    if (!component) continue;
    if (!supportsByComponent.has(component)) supportsByComponent.set(component, []);
    supportsByComponent.get(component).push(nodeId);
  }
  return supportsByComponent;
}

/**
 * Estimate vertical reaction by equal shares at supported ends or reachable supports.
 * Missing mass terms leave final weights unresolved while known contributions remain visible.
 * Weight stays unallocated when a segment has no support within its connected component.
 */
export function solve3DSimplifiedSupportLoads(model = {}) {
  const segments = model.segments || [];
  const supportMap = buildSupportMap(model);
  const connectedNodes = connectedNodesById(segments);
  const supportsByComponent = groupSupportsByConnectedNodes(supportMap, connectedNodes);
  const segmentLoads = [];
  const diagnostics = [];

  for (const segment of segments) {
    const masses = {
      metalMass_kg: pipeMetalMassKg(segment),
      fluidMass_kg: fluidMassKg(segment),
      insulationMass_kg: insulationMassKg(segment),
      componentMass_kg: componentMassKg(segment),
    };
    const missingMassTerms = Object.keys(masses).filter((term) => !Number.isFinite(masses[term]));
    const incomplete = missingMassTerms.length > 0;
    const knownMass_kg = Object.values(masses).reduce((sum, mass) => Number.isFinite(mass) ? sum + mass : sum, 0);
    const knownWeight_N = knownMass_kg * GRAVITY_M_S2;
    const endSupports = [...new Set([segment.startNode, segment.endNode].filter((nodeId) => supportMap.has(nodeId)))];
    const connectedSupports = supportsByComponent.get(connectedNodes.get(segment.startNode)) || [];
    const supportNodeIds = endSupports.length ? endSupports : [...connectedSupports];

    if (incomplete) {
      diagnostics.push({
        severity: 'warn',
        code: 'SUPPORT_LOAD_MASS_UNRESOLVED',
        message: `Segment ${segment.id} has unresolved mass terms. Review its dimensions, densities and component weight.`,
        data: { segmentId: segment.id, missingMassTerms },
      });
    }

    if (supportNodeIds.length === 0) {
      diagnostics.push({
        severity: 'warn',
        code: 'SUPPORT_LOAD_SEGMENT_HAS_NO_SUPPORT_NODE',
        message: `Segment ${segment.id} has no reachable support. Its weight is unallocated.`,
        data: { segmentId: segment.id },
      });
    } else if (endSupports.length === 0) {
      diagnostics.push({
        severity: 'warn',
        code: 'SUPPORT_LOAD_CONNECTED_SHARE',
        message: `Segment ${segment.id} has no supported end. The simplified estimate shares its weight among supports in the connected piping component.`,
        data: { segmentId: segment.id, supportNodeIds },
      });
    }

    const knownReactionShare_N = supportNodeIds.length ? knownWeight_N / supportNodeIds.length : null;

    for (const nodeId of supportNodeIds) {
      const support = supportMap.get(nodeId);
      support.knownReaction_N += knownReactionShare_N;
      support.incomplete ||= incomplete;
      support.assignedSegments.push(segment.id);
    }

    segmentLoads.push({
      segmentId: segment.id,
      type: segment.type,
      length_mm: round(readFiniteNumber(segment.length_mm), 3),

      metalMass_kg: round(masses.metalMass_kg, 6),
      fluidMass_kg: round(masses.fluidMass_kg, 6),
      insulationMass_kg: round(masses.insulationMass_kg, 6),
      componentMass_kg: round(masses.componentMass_kg, 6),
      totalMass_kg: incomplete ? null : round(knownMass_kg, 6),
      totalWeight_N: incomplete ? null : round(knownWeight_N, 3),
      knownMass_kg: round(knownMass_kg, 6),
      knownWeight_N: round(knownWeight_N, 3),
      missingMassTerms,

      supportNodeIds,
      reactionShare_N: incomplete ? null : round(knownReactionShare_N, 3),
      knownReactionShare_N: round(knownReactionShare_N, 3),
      formulaIds: [
        'SL-E-001-PIPE-METAL-MASS',
        'SL-E-002-FLUID-MASS',
        'SL-E-003-INSULATION-MASS',
        'SL-E-004-COMPONENT-MASS',
        'SL-E-005-SIMPLE-END-SUPPORT-REACTION',
      ],
    });
  }

  const supportReactions = [...supportMap.values()].map(({ incomplete, ...support }) => ({
    ...support,
    knownReaction_N: round(support.knownReaction_N, 3),
    knownReaction_kgf: round(support.knownReaction_N / GRAVITY_M_S2, 6),
    reaction_N: incomplete ? null : round(support.knownReaction_N, 3),
    reaction_kgf: incomplete ? null : round(support.knownReaction_N / GRAVITY_M_S2, 6),
  }));

  const knownSegmentWeight_N = segmentLoads.reduce((sum, item) => sum + item.knownWeight_N, 0);
  const knownReaction_N = supportReactions.reduce((sum, item) => sum + item.knownReaction_N, 0);
  const unresolvedSegmentCount = segmentLoads.filter((item) => item.totalWeight_N === null).length;
  const unallocatedSegments = segmentLoads.filter((item) => !item.supportNodeIds.length);
  const unallocatedKnownWeight_N = unallocatedSegments.reduce((sum, item) => sum + item.knownWeight_N, 0);
  const totalSegmentWeight_N = unresolvedSegmentCount ? null : knownSegmentWeight_N;
  const totalReaction_N = supportReactions.some((item) => item.reaction_N === null) ? null : knownReaction_N;
  const imbalance_N = totalSegmentWeight_N === null || totalReaction_N === null ? null : totalSegmentWeight_N - totalReaction_N;

  if (imbalance_N !== null && Math.abs(imbalance_N) > 0.01) {
    diagnostics.push({
      severity: 'warn',
      code: 'SUPPORT_LOAD_REACTION_IMBALANCE',
      message: 'Total support reaction does not match total calculated segment weight.',
      data: {
        totalSegmentWeight_N: round(totalSegmentWeight_N, 3),
        totalReaction_N: round(totalReaction_N, 3),
        imbalance_N: round(imbalance_N, 3),
      },
    });
  }

  return {
    schemaVersion: '3d-simplified-support-loads-v1',
    methodId: 'SL-E-SIMPLE-END-SUPPORT-WEIGHT-SHARE',
    assumptions: [
      'Vertical support load only.',
      'Each segment weight is shared equally by supported end nodes or by supports in the same connected piping component when neither end is supported.',
      'A segment without reachable supports retains its unallocated weight.',
      'No span continuity, stiffness distribution, spring support, friction redistribution, seismic, wind, slug, or dynamic effect is included.',
      'Pipe metal mass uses thin/actual annulus from OD and wall thickness.',
      'Fluid mass uses internal bore derived from OD minus two wall thicknesses.',
      'Insulation mass uses cylindrical annulus around pipe OD.',
      'Inline component mass is assigned to the segment and shared by connected support nodes.',
    ],
    formulas: [
      {
        id: 'SL-E-001-PIPE-METAL-MASS',
        expression: 'm_pipe = (π/4) × (OD² − ID²) × L × ρ_pipe',
      },
      {
        id: 'SL-E-002-FLUID-MASS',
        expression: 'm_fluid = (π/4) × ID² × L × ρ_fluid',
      },
      {
        id: 'SL-E-003-INSULATION-MASS',
        expression: 'm_ins = (π/4) × (OD_ins² − OD²) × L × ρ_ins',
      },
      {
        id: 'SL-E-004-COMPONENT-MASS',
        expression: 'm_component = assigned inline component mass',
      },
      {
        id: 'SL-E-005-SIMPLE-END-SUPPORT-REACTION',
        expression: 'R_support = W_segment / participating_support_count',
      },
    ],
    summary: {
      segments: segmentLoads.length,
      supports: supportReactions.length,
      totalSegmentWeight_N: round(totalSegmentWeight_N, 3),
      totalReaction_N: round(totalReaction_N, 3),
      imbalance_N: round(imbalance_N, 3),
      knownSegmentWeight_N: round(knownSegmentWeight_N, 3),
      knownReaction_N: round(knownReaction_N, 3),
      unallocatedKnownWeight_N: round(unallocatedKnownWeight_N, 3),
      unallocatedSegmentCount: unallocatedSegments.length,
      unresolvedSegmentCount,
    },
    segmentLoads,
    supportReactions,
    diagnostics,
  };
}

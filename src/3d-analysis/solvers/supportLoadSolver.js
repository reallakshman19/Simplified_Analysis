import { connectedNodesById } from '../../core/geometry/segmentConnectivity.js';
import { GRAVITY_M_S2, round, segmentMass, segmentLoadRow, MASS_FORMULAS } from './segmentMass.js';

function buildSupportMap(model, vKey) {
  const map = new Map();

  for (const support of model.supports || []) {
    map.set(support.nodeId, {
      supportId: support.id,
      nodeId: support.nodeId,
      type: support.type,
      restraint: support.restraint,
      frictionFactor: support.frictionFactor,
      notVertical: support.restraint?.[vKey] === false,
      knownReaction_N: 0,
      incomplete: false,
      assignedSegments: [],
    });
  }

  return map;
}

function groupSupportsByConnectedNodes(supportMap, connectedNodes) {
  const supportsByComponent = new Map();
  for (const [nodeId, support] of supportMap) {
    const component = connectedNodes.get(nodeId);
    if (!component || support.notVertical) continue;
    if (!supportsByComponent.has(component)) supportsByComponent.set(component, []);
    supportsByComponent.get(component).push(nodeId);
  }
  return supportsByComponent;
}

/**
 * Estimate vertical reaction by equal shares at supported ends or reachable supports.
 * Only supports that hold the vertical take a share; one that is free there (a side guide, a line stop)
 * gets none and is marked notVertical, as in the other methods.
 * Missing mass terms leave final weights unresolved while known contributions remain visible.
 * Weight stays unallocated when a segment has no support within its connected component.
 */
export function solve3DSimplifiedSupportLoads(model = {}, { verticalAxis = 'Z' } = {}) {
  const segments = model.segments || [];
  const supportMap = buildSupportMap(model, verticalAxis.toLowerCase());
  const connectedNodes = connectedNodesById(segments);
  const supportsByComponent = groupSupportsByConnectedNodes(supportMap, connectedNodes);
  const segmentLoads = [];
  const diagnostics = [];

  for (const segment of segments) {
    const mass = segmentMass(segment);
    const { missingMassTerms, incomplete, knownWeight_N } = mass;
    const endSupports = [...new Set([segment.startNode, segment.endNode].filter((nodeId) => supportMap.has(nodeId) && !supportMap.get(nodeId).notVertical))];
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
        message: `Segment ${segment.id} has no reachable support that carries weight. Its weight is unallocated.`,
        data: { segmentId: segment.id },
      });
    } else if (endSupports.length === 0) {
      diagnostics.push({
        severity: 'warn',
        code: 'SUPPORT_LOAD_CONNECTED_SHARE',
        message: `Segment ${segment.id} has no end on a support that carries weight. The simplified estimate shares its weight among the weight-carrying supports in the connected piping component.`,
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
      ...segmentLoadRow(segment, mass),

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
      'Vertical support load only. A support free in the vertical axis (a side guide, a line stop) takes none and is marked not vertical.',
      'Each segment weight is shared equally by the ends on supports that carry weight, or by all such supports in the same connected piping component when neither end has one.',
      'A segment without a reachable support that carries weight retains its unallocated weight.',
      'No span continuity, stiffness distribution, spring support, friction redistribution, seismic, wind, slug, or dynamic effect is included.',
      'Pipe metal mass uses thin/actual annulus from OD and wall thickness.',
      'Fluid mass uses internal bore derived from OD minus two wall thicknesses.',
      'Insulation mass uses cylindrical annulus around pipe OD.',
      'Inline component mass is assigned to the segment and shared by connected support nodes.',
    ],
    formulas: [
      ...MASS_FORMULAS,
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

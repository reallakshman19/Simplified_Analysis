import { readFiniteNumber } from '../../core/solvers/readFiniteNumber.js';
import { DOF_KEYS, explicitFlags, extraHeld, pipeAxesAt, resolveRestraint, supportKind } from './supportPresets.js';

export const MODEL_3D_SIMPLIFIED_SCHEMA_VERSION = '3d-simplified-model-v1';
const COMPONENT_STIFFNESS_KEYS = ['EA_N', 'EIy_Nmm2', 'EIz_Nmm2', 'GJ_Nmm2'];

function finite(value, fallback = null) {
  return readFiniteNumber(value) ?? fallback;
}

function text(value, fallback = '') {
  const normalized = String(value ?? '').trim();
  return normalized || fallback;
}

function clone(value) {
  return JSON.parse(JSON.stringify(value ?? null));
}

function toPoint3(node = {}) {
  const pos = Array.isArray(node.pos) ? node.pos : [node.x, node.y, node.z];

  return {
    x_mm: finite(pos?.[0], 0),
    y_mm: finite(pos?.[1], 0),
    z_mm: finite(pos?.[2], 0),
  };
}

// Carry invalid explicit spring inputs across normalization instead of
// treating them as absent. Blank legacy inputs remain optional; source
// restraint custody separately requires explicit values.
function springInputInvalid(node = {}) {
  const rate = node.spring_N_per_mm;
  const preload = node.spring_preload_N !== undefined ? node.spring_preload_N : node.springPreload_N;
  const supplied = v => v != null && !(typeof v === 'string' && !v.trim());
  const valid = (v, positive) => {
    const n = readFiniteNumber(v);
    return n !== null && (positive ? n > 0 : n >= 0);
  };
  const invalid = [];
  if (supplied(rate) && !valid(rate, true)) invalid.push('rate');
  if (supplied(preload) && !valid(preload, false)) invalid.push('preload');
  return invalid;
}

function normalizeNode(id, node = {}) {
  return {
    id,
    type: text(node.type, 'free'),
    label: text(node.label, id),
    point: toPoint3(node),

    // Slice E — preserve support properties for support-load solver.
    supportType: text(node.supportType, ''),
    supportTag: text(node.supportTag, ''),
    ...(node.springMount === 'hanger' ? { springMount: 'hanger' } : {}),
    // Only the flags the user set; the support type's preset fills the rest (supportPresets.js).
    restraint: explicitFlags(node.restraint),
    frictionFactor: finite(node.frictionFactor, null),
    spring_N_per_mm: finite(node.spring_N_per_mm, null),
    spring_preload_N: finite(node.spring_preload_N !== undefined ? node.spring_preload_N : node.springPreload_N, null),
    ...(springInputInvalid(node).length ? { invalidSpringInput: springInputInvalid(node) } : {}),
    gap_mm: finite(node.gap_mm, null),
    ...(['X','Y','Z'].includes(node.bilateralVerticalAxis)?{bilateralVerticalAxis:node.bilateralVerticalAxis}:{}),

    raw: clone(node),
  };
}

function normalizeSegment(segment = {}, index = 0) {
  const id = text(segment.id, `SEG-${index + 1}`);
  const compType = text(segment.compType || segment.type, 'PIPE').toUpperCase();

  const length_mm =
    finite(segment.length_mm) ??
    (finite(segment.length_in) != null ? finite(segment.length_in) * 25.4 : null);

  const odIn = readFiniteNumber(segment.od_in);
  const wallIn = readFiniteNumber(segment.wt_in);
  const od_mm =
    readFiniteNumber(segment.pipe?.od_mm ?? segment.properties?.pipe?.od_mm ?? segment.od_mm) ??
    (odIn == null ? null : odIn * 25.4);
  const wall_mm =
    readFiniteNumber(segment.pipe?.wall_mm ?? segment.properties?.pipe?.wall_mm ?? segment.wall_mm ?? segment.wt_mm) ??
    (wallIn == null ? null : wallIn * 25.4);
  const outletOD = finite(segment.reducerOutlet?.od_mm);
  const outletWall = finite(segment.reducerOutlet?.wall_mm);
  const hasOutlet = compType === 'REDUCER' && outletWall > 0 && outletOD > 2 * outletWall;
  const temperature = finite(segment.operating?.temperature_C);
  const meanExpansion = finite(segment.operating?.meanExpansion_per_C);
  const pressure = finite(segment.operating?.pressure_barg);
  const componentStiffness = Object.fromEntries(COMPONENT_STIFFNESS_KEYS
    .map(key => [key, finite(segment.componentStiffness?.[key])])
    .filter(([, value]) => value > 0));

  const dn_mm =
    finite(segment.pipe?.dn_mm) ??
    finite(segment.properties?.pipe?.dn_mm) ??
    finite(segment.dn_mm) ??
    finite(segment.bore_mm) ??
    finite(segment.bore) ??
    null;

  return {
    id,
    type: compType,
    startNode: text(segment.startNode),
    endNode: text(segment.endNode),
    length_mm,
    materialLength_mm: segment.physicalMemberLength?.basis==='LIVE_SOURCE_BEND_ARC'?finite(segment.physicalMemberLength.materialLengthMm,length_mm):length_mm,
    materialLengthBasis: segment.physicalMemberLength?.basis==='LIVE_SOURCE_BEND_ARC'?'LIVE_SOURCE_BEND_ARC':'LIVE_PORT_CHORD',
    axis: text(segment.axis, 'UNSPECIFIED'),
    ...(segment.rigid === true ? { rigid: true } : {}),
    ...(hasOutlet ? { reducerOutlet: { od_mm: outletOD, wall_mm: outletWall } } : {}),
    ...(Object.keys(componentStiffness).length ? { componentStiffness } : {}),

    placement: {
      placementRatio: finite(segment.placementRatio, null),
      requestedPlacementRatio: finite(segment.requestedPlacementRatio, null),
      actualPlacementRatio: finite(segment.actualPlacementRatio, null),
      placementWasClamped: segment.placementWasClamped ?? false,
      minimumPipeStub_mm: finite(segment.minimumPipeStub_mm, null),
      componentStartDistance_mm: finite(segment.componentStartDistance_mm, null),
      componentEndDistance_mm: finite(segment.componentEndDistance_mm, null),
      splitParentSegmentId: text(segment.splitParentSegmentId, ''),
      splitRole: text(segment.splitRole, ''),
    },

    pipe: {
      dn_mm,
      nps: text(segment.pipe?.nps || segment.properties?.pipe?.nps || segment.nps, ''),
      od_mm,
      wall_mm,
      schedule: text(segment.pipe?.schedule || segment.properties?.pipe?.schedule || segment.schedule, ''),
      material: text(segment.pipe?.material || segment.properties?.pipe?.material || segment.material, 'UNSPECIFIED'),

      // Slice E / M — support-load solver input.
      materialDensity_kg_m3:
        finite(segment.pipe?.materialDensity_kg_m3) ??
        finite(segment.properties?.pipe?.materialDensity_kg_m3) ??
        finite(segment.materialDensity_kg_m3) ??
        null,
    },

    lineClass: {
      ratingClass: finite(segment.lineClass?.ratingClass ?? segment.properties?.lineClass?.ratingClass ?? segment.ratingClass, null),
      faceType: text(segment.lineClass?.faceType || segment.properties?.lineClass?.faceType || segment.faceType, ''),
      flangeType: text(segment.lineClass?.flangeType || segment.properties?.lineClass?.flangeType || segment.flangeType, ''),
    },

    ...(segment.rawProperties?.sourceProcess?.format==='UXML'?{sourceProcess:clone(segment.rawProperties.sourceProcess)}:{}),
    ...(segment.rawProperties?.sourceStiffness?.format==='UXML'?{sourceStiffness:clone(segment.rawProperties.sourceStiffness)}:{}),
    ...(segment.rawProperties?.sourceReducer?.source==='CAESAR_ACCDB'?{sourceReducer:clone(segment.rawProperties.sourceReducer)}:{}),
    operating: {
      designTemperature_C: finite(segment.operating?.designTemperature_C ?? segment.properties?.operating?.designTemperature_C ?? segment.designTemperature_C, null),
      designPressure_barg: finite(segment.operating?.designPressure_barg ?? segment.properties?.operating?.designPressure_barg ?? segment.designPressure_barg, null),
      ...(temperature != null ? { temperature_C: temperature } : {}),
      ...(meanExpansion > 0 ? { meanExpansion_per_C: meanExpansion } : {}),
      ...(pressure != null && pressure >= 0 ? { pressure_barg: pressure } : {}),
    },

    contents: {
      fluidDensity_kg_m3: finite(segment.contents?.fluidDensity_kg_m3 ?? segment.properties?.contents?.fluidDensity_kg_m3 ?? segment.fluidDensity_kg_m3, null),
    },

    insulation: {
      thickness_mm: finite(segment.insulation?.thickness_mm ?? segment.properties?.insulation?.thickness_mm ?? segment.insulationThickness_mm, null),
      density_kg_m3: finite(segment.insulation?.density_kg_m3 ?? segment.properties?.insulation?.density_kg_m3 ?? segment.insulationDensity_kg_m3, null),
    },

    component: {
      weightIncludesBody: (segment.component?.weightIncludesBody ?? segment.properties?.component?.weightIncludesBody) === true,
      componentWeight_kg: finite(segment.component?.componentWeight_kg ?? segment.properties?.component?.componentWeight_kg ?? segment.componentWeight_kg, null),
      ...(segment.component?.weightIncludesBody === true ? { weightIncludesBody: true } : {}),
      componentLength_mm: finite(segment.component?.componentLength_mm ?? segment.properties?.component?.componentLength_mm ?? segment.componentLength_mm, null),
    },

    provenance: {
      propertySource: text(segment.propertySource, ''),
      pipeSectionSource: text(segment.pipeSectionSource, ''),
      sourceSegmentId: text(segment.sourceSegmentId, segment.id || ''),
      masterDbRowId: text(segment.masterDbRowId, ''),
      masterDbVersion: text(segment.masterDbVersion, ''),
      masterDbProvenance: clone(segment.masterDbProvenance || null),
    },

    componentRefs: Array.isArray(segment.componentRefs) ? [...segment.componentRefs] : [],
    raw: clone(segment),
  };
}

/** One support: its six flags (set flags win, the type's preset fills the rest), spring, gap, friction. */
function supportEntry({ id, nodeId, type, raw, given, segments, nodes, verticalAxis }) {
  const spring = supportKind(type) === 'spring';
  const invalidSpringInput = spring ? [...new Set([...(Array.isArray(given.invalidSpringInput) ? given.invalidSpringInput : []), ...springInputInvalid(given)])] : [];
  const anchorSpringRates = supportKind(type) === 'anchor' ? Object.fromEntries(DOF_KEYS
    .map(axis => [axis, finite((given.anchorSpringRates ?? given.raw?.anchorSpringRates)?.[axis])])
    .filter(([, rate]) => rate > 0)) : {};
  const pointOf = (n) => { const p = nodes[n]?.point; return p ? [p.x_mm, p.y_mm, p.z_mm] : null; };
  const context = { verticalAxis, pipeAxes: pipeAxesAt(nodeId, segments, pointOf) };
  const restraint = resolveRestraint(type, given.restraint, context);
  return {
    id, nodeId, type, restraint,
    ...(Object.keys(anchorSpringRates).length ? { anchorSpringRates } : {}),
    frictionFactor: finite(given.frictionFactor, null),
    spring_N_per_mm: supportKind(type) === 'spring' ? finite(given.spring_N_per_mm, null) : null,
    spring_preload_N: supportKind(type) === 'spring' ? finite(given.spring_preload_N !== undefined ? given.spring_preload_N : given.springPreload_N, null) : null,
    ...(invalidSpringInput.length ? { invalidSpringInput } : {}),
    gap_mm: finite(given.gap_mm, null),
    ...(['X','Y','Z'].includes(given.bilateralVerticalAxis)?{bilateralVerticalAxis:given.bilateralVerticalAxis}:{}),
    extraHeld: extraHeld(type, restraint, context),
    raw: clone(raw),
  };
}

function deriveSupportsFromNodes(nodes = {}, segments = [], verticalAxis = 'Z') {
  return Object.entries(nodes)
    .filter(([, node]) => supportKind(node.supportType) || supportKind(node.type))
    .map(([id, node]) => supportEntry({
      id: text(node.supportTag, node.springMount === 'hanger' && (supportKind(node.supportType) || supportKind(node.type)) === 'spring' ? `SH-${id}` : `SUP-${id}`),
      nodeId: id,
      type: text(supportKind(node.supportType) ? node.supportType : node.type, 'support'),
      raw: node, given: node, segments, nodes, verticalAxis,
    }));
}

export function build3DSimplifiedModelContract({
  nodes = {},
  segments = [],
  components = {},
  supports = null,
  fittingData = {},
  params = {},
  source = 'analysis-store',
  verticalAxis = 'Z',
} = {}) {
  const normalizedNodes = Object.fromEntries(
    Object.entries(nodes || {}).map(([id, node]) => [id, normalizeNode(id, node)])
  );

  const normalizedSegments = (segments || []).map(normalizeSegment);

  const normalizedSupports = Array.isArray(supports)
    ? supports.map((support, index) => supportEntry({
        id: text(support.id, `SUP-${index + 1}`),
        nodeId: text(support.nodeId),
        type: text(support.type, 'support'),
        raw: support, given: support, segments: normalizedSegments, nodes: normalizedNodes, verticalAxis,
      }))
    : deriveSupportsFromNodes(normalizedNodes, normalizedSegments, verticalAxis);

  return {
    schemaVersion: MODEL_3D_SIMPLIFIED_SCHEMA_VERSION,
    source,
    units: {
      length: 'mm',
      mass: 'kg',
      force: 'N',
      pressure: 'barg',
      temperature: 'C',
    },
    nodes: normalizedNodes,
    segments: normalizedSegments,
    components: clone(components || {}),
    supports: normalizedSupports,
    globalParameters: clone(params || {}),
    masterDbProvenance: {
      componentRows: [],
      fittingRows: [],
      unresolvedRows: [],
    },
    fittingData: clone(fittingData || {}),
    diagnostics: [],
  };
}

export function validate3DSimplifiedModelContract(model = {}) {
  const diagnostics = [];

  if (model.schemaVersion !== MODEL_3D_SIMPLIFIED_SCHEMA_VERSION) {
    diagnostics.push({
      severity: 'error',
      code: 'MODEL_SCHEMA_VERSION_INVALID',
      message: `Expected ${MODEL_3D_SIMPLIFIED_SCHEMA_VERSION}.`,
    });
  }

  const nodes = model.nodes || {};
  const segments = Array.isArray(model.segments) ? model.segments : [];
  const supports = Array.isArray(model.supports) ? model.supports : [];

  if (Object.keys(nodes).length === 0) {
    diagnostics.push({
      severity: 'error',
      code: 'MODEL_NODES_EMPTY',
      message: '3D Simplified model has no nodes.',
    });
  }

  if (segments.length === 0) {
    diagnostics.push({
      severity: 'error',
      code: 'MODEL_SEGMENTS_EMPTY',
      message: '3D Simplified model has no pipe/fitting segments.',
    });
  }

  for (const segment of segments) {
    if (!segment.id) {
      diagnostics.push({
        severity: 'error',
        code: 'MODEL_SEGMENT_ID_MISSING',
        message: 'A segment is missing id.',
      });
    }

    if (!nodes[segment.startNode]) {
      diagnostics.push({
        severity: 'error',
        code: 'MODEL_SEGMENT_START_NODE_MISSING',
        message: `Segment ${segment.id} references missing start node ${segment.startNode}.`,
        data: { segmentId: segment.id, startNode: segment.startNode },
      });
    }

    if (!nodes[segment.endNode]) {
      diagnostics.push({
        severity: 'error',
        code: 'MODEL_SEGMENT_END_NODE_MISSING',
        message: `Segment ${segment.id} references missing end node ${segment.endNode}.`,
        data: { segmentId: segment.id, endNode: segment.endNode },
      });
    }

    const a = nodes[segment.startNode]?.point, b = nodes[segment.endNode]?.point;
    const pointFlange = segment.type === 'FLANGE' && segment.length_mm === 0 && segment.component?.weightIncludesBody
      && a && b && a.x_mm === b.x_mm && a.y_mm === b.y_mm && a.z_mm === b.z_mm;
    if (!(segment.length_mm > 0) && !pointFlange) {
      diagnostics.push({
        severity: 'error',
        code: 'MODEL_SEGMENT_LENGTH_INVALID',
        message: `Segment ${segment.id} has invalid or missing length.`,
        data: { segmentId: segment.id, length_mm: segment.length_mm },
      });
    }

    if (!segment.pipe?.material || segment.pipe.material === 'UNSPECIFIED') {
      diagnostics.push({
        severity: 'warn',
        code: 'MODEL_SEGMENT_MATERIAL_UNSPECIFIED',
        message: `Segment ${segment.id} has no assigned material.`,
        data: { segmentId: segment.id },
      });
    }

    if (String(segment.type || '').toUpperCase() === 'GASKET' && !(segment.pipe?.materialDensity_kg_m3 > 0)) {
      diagnostics.push({
        severity: 'info',
        code: 'GASKET_MASS_NOT_COUNTED',
        message: `Gasket ${segment.id} has no material density; its metal mass is not counted (a gasket is a few mm thick). Enter a density to include it.`,
        data: { segmentId: segment.id },
      });
    } else if (!(segment.pipe?.materialDensity_kg_m3 > 0)) {
      diagnostics.push({
        severity: 'warn',
        code: 'MODEL_SEGMENT_MATERIAL_DENSITY_MISSING',
        message: `Segment ${segment.id} requires a positive material density to calculate pipe metal mass.`,
        data: { segmentId: segment.id },
      });
    }

    if (!(segment.pipe?.wall_mm > 0)) {
      diagnostics.push({
        severity: 'warn',
        code: 'MODEL_SEGMENT_WALL_THICKNESS_MISSING',
        message: `Segment ${segment.id} has no assigned wall thickness.`,
        data: { segmentId: segment.id },
      });
    }

    const fluidDensity = segment.contents?.fluidDensity_kg_m3;
    if (!Number.isFinite(fluidDensity) || fluidDensity < 0) {
      diagnostics.push({
        severity: 'warn',
        code: 'MODEL_SEGMENT_FLUID_DENSITY_MISSING',
        message: `Segment ${segment.id} has no assigned fluid density.`,
        data: { segmentId: segment.id },
      });
    }
  }

  for (const support of supports) {
    if (!nodes[support.nodeId]) {
      diagnostics.push({
        severity: 'error',
        code: 'MODEL_SUPPORT_NODE_MISSING',
        message: `Support ${support.id} references missing node ${support.nodeId}.`,
        data: { supportId: support.id, nodeId: support.nodeId },
      });
    }
  }

  const errors = diagnostics.filter((item) => item.severity === 'error').length;
  const warnings = diagnostics.filter((item) => item.severity === 'warn' || item.severity === 'warning').length;

  return {
    schemaVersion: `${MODEL_3D_SIMPLIFIED_SCHEMA_VERSION}-validation`,
    status: errors ? 'BLOCKED' : warnings ? 'PASSED_WITH_WARNINGS' : 'READY',
    counts: {
      nodes: Object.keys(nodes).length,
      segments: segments.length,
      components: Object.keys(model.components || {}).length,
      supports: supports.length,
      diagnostics: diagnostics.length,
      errors,
      warnings,
    },
    diagnostics,
  };
}

export function build3DSimplifiedModelSummary(model = {}) {
  return {
    schemaVersion: `${MODEL_3D_SIMPLIFIED_SCHEMA_VERSION}-summary`,
    nodes: Object.keys(model.nodes || {}).length,
    segments: Array.isArray(model.segments) ? model.segments.length : 0,
    components: Object.keys(model.components || {}).length,
    supports: Array.isArray(model.supports) ? model.supports.length : 0,
  };
}

export function build3DSimplifiedPropertySummary(model = {}) {
  const segments = Array.isArray(model.segments) ? model.segments : [];
  const supports = Array.isArray(model.supports) ? model.supports : [];

  const pipeMaterials = new Set();
  const schedules = new Set();
  const ratings = new Set();

  let pipeSegments = 0;
  let componentSegments = 0;
  let segmentsWithFluidDensity = 0;
  let segmentsWithInsulation = 0;
  let segmentsWithComponentWeight = 0;

  for (const segment of segments) {
    if (segment.type === 'PIPE') pipeSegments += 1;
    if (segment.type !== 'PIPE') componentSegments += 1;

    if (segment.pipe?.material) pipeMaterials.add(segment.pipe.material);
    if (segment.pipe?.schedule) schedules.add(segment.pipe.schedule);
    if (segment.lineClass?.ratingClass != null) ratings.add(String(segment.lineClass.ratingClass));

    if (segment.contents?.fluidDensity_kg_m3 != null) segmentsWithFluidDensity += 1;
    if (
      segment.insulation?.thickness_mm != null &&
      segment.insulation?.density_kg_m3 != null
    ) {
      segmentsWithInsulation += 1;
    }
    if (Number(segment.component?.componentWeight_kg) > 0) {
      segmentsWithComponentWeight += 1;
    }
  }

  return {
    schemaVersion: `${MODEL_3D_SIMPLIFIED_SCHEMA_VERSION}-property-summary`,
    pipeSegments,
    componentSegments,
    supports: supports.length,
    materials: [...pipeMaterials],
    schedules: [...schedules],
    ratings: [...ratings],
    segmentsWithFluidDensity,
    segmentsWithInsulation,
    segmentsWithComponentWeight,
  };
}

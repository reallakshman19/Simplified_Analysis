import { validateSketchTopology, buildConnectionIndex } from '../../sketcher/topology/validateSketchTopology.js';

export const PCFX_ROUNDTRIP_SCHEMA_VERSION = 'pcfx-roundtrip-adapter-v1';
export const PCFX_VERSION = 'PCFX1-SCREENING-JSON';

const SKETCH_PLANES = new Set(['XY', 'XZ', 'YZ']);
const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isId = (value) => typeof value === 'string' && value.trim().length > 0;

function diagnostic(severity, code, message, data = {}) {
  return { severity, code, message, data };
}

function normalizeSegment(seg) {
  const { startNodeId, endNodeId, ...fields } = seg;
  return {
    ...fields,
    startNode: fields.startNode ?? startNodeId,
    endNode: fields.endNode ?? endNodeId,
  };
}

function canonicalNode(nodeId, node, connectedSegments) {
  const componentData = node.meta?.componentData || node.derived?.componentData || null;
  const derived = { ...node.derived };
  delete derived.pcfxComponent;
  return {
    ...node,
    id: nodeId,
    type: node.type || 'free',
    rawAttributes: node.rawAttributes || {},
    normalized: { nodeType: node.type || 'free', ...(node.normalized || {}) },
    derived: { componentData, convertedBy: node.meta?.convertedBy || null, connectionCount: connectedSegments.length, ...derived },
    meta: node.meta || {},
  };
}

function canonicalSegment(seg) {
  return {
    ...seg,
    compType: seg.compType || null,
    properties: seg.properties || {},
    rawAttributes: seg.rawAttributes || {},
    normalized: { componentType: seg.compType || null, ...(seg.normalized || {}) },
    derived: seg.derived || {},
  };
}

function componentFromNode(nodeId, node, connectedSegments) {
  const type = String(node.type || '').toLowerCase();
  const componentTypeMap = { elbow: 'ELBOW', tee: 'TEE', olet: 'OLET', branch: 'BRANCH', valve: 'VALVE', flange: 'FLANGE' };
  if (!Object.hasOwn(componentTypeMap, type)) return null;
  const componentType = componentTypeMap[type];

  const componentData = node.meta?.componentData || node.derived?.componentData || null;
  const importedComponent = node.derived?.pcfxComponent;
  return {
    ...importedComponent,
    id: importedComponent?.id || `CMP-${nodeId}`,
    nodeId,
    componentType,
    connectedSegmentIds: connectedSegments.map(s => s.id),
    rawAttributes: { ...importedComponent?.rawAttributes, ...node.rawAttributes },
    normalized: { ...importedComponent?.normalized, ...node.normalized },
    derived: { ...importedComponent?.derived, componentData, convertedBy: node.meta?.convertedBy || null, connectionCount: connectedSegments.length },
    meta: { ...importedComponent?.meta, ...node.meta },
  };
}

/** Project a Sketcher graph and its engineering properties into PCFX, with millimeter lengths and Fahrenheit design temperature. */
export function exportSketchGraphToPCFX({ nodes = {}, segments = [], project = {}, units = {}, sketchSettings } = {}) {
  const normalizedSegs = segments.map(normalizeSegment);
  const connIdx = buildConnectionIndex(normalizedSegs);
  const validation = validateSketchTopology(nodes, normalizedSegs);
  const lossContract = [];

  const pcfxNodes = Object.create(null);
  const components = [];
  const graphTranslatorComponents = [];

  for (const [nodeId, node] of Object.entries(nodes)) {
    const connected = connIdx[nodeId] || [];
    pcfxNodes[nodeId] = canonicalNode(nodeId, node, connected);

    const comp = componentFromNode(nodeId, node, connected);
    if (comp) {
      components.push(comp);
      // Check loss contract
      const cdStatus = comp.derived?.componentData?.status;
      if (cdStatus === 'MISSING_COMPONENT_DATA' || cdStatus === 'NOT_QUALIFIED') {
        lossContract.push({ code: 'COMPONENT_DATA_NOT_QUALIFIED', severity: 'warn', componentId: comp.id, status: cdStatus });
      }
    }
  }

  const pcfxSegments = normalizedSegs.map(canonicalSegment);

  return {
    schemaVersion: PCFX_ROUNDTRIP_SCHEMA_VERSION,
    pcfxVersion: PCFX_VERSION,
    project: { id: 'SIMPLIFIED_ANALYSIS_SKETCH', name: 'Simplified Analysis Sketch', ...project },
    units: { length: 'mm', ...units },
    ...(sketchSettings ? { sketchSettings } : {}),
    nodes: pcfxNodes,
    segments: pcfxSegments,
    components,
    graphTranslatorComponents,
    diagnostics: validation.issues,
    lossContract,
    rawAttributes: {},
    normalized: {},
    derived: {},
  };
}

function invalidDocument(code, message) {
  return { ok: false, diagnostics: [diagnostic('error', code, message)] };
}

// Validate file structure before the shared topology validator receives it.
function validateSketchDocument(pcfx, settings) {
  if (!isRecord(pcfx.nodes) || !Array.isArray(pcfx.segments)) {
    return invalidDocument('PCFX_INVALID_GRAPH', 'A Sketcher PCFX file requires a nodes object and a segments array.');
  }

  for (const [id, node] of Object.entries(pcfx.nodes)) {
    if (!isId(id) || id in Object.prototype || !isRecord(node) || (node.id !== undefined && node.id !== id) || (node.type !== undefined && !isId(node.type))) {
      return invalidDocument('PCFX_INVALID_NODE', `Invalid Sketcher node record for ID ${id}.`);
    }
    if (!Array.isArray(node.pos) || node.pos.length !== 3 || !Array.from(node.pos).every(Number.isFinite)) {
      return invalidDocument('PCFX_INVALID_POSITION', `Node ${id} requires three finite coordinates in millimeters.`);
    }
  }

  const linksById = new Map();
  for (const segment of pcfx.segments) {
    if (!isRecord(segment) || !isId(segment.id) || (segment.properties != null && !isRecord(segment.properties))) {
      return invalidDocument('PCFX_INVALID_SEGMENT', 'Every Sketcher segment requires an ID and valid properties.');
    }
    if (linksById.has(segment.id)) {
      return invalidDocument('DUPLICATE_SEGMENT_IDS', `Segment ID ${segment.id} occurs more than once.`);
    }
    const { startNode, endNode } = normalizeSegment(segment);
    if (!isId(startNode) || !isId(endNode) || !Object.hasOwn(pcfx.nodes, startNode) || !Object.hasOwn(pcfx.nodes, endNode) ||
        (segment.startNodeId != null && segment.startNodeId !== startNode) || (segment.endNodeId != null && segment.endNodeId !== endNode)) {
      return invalidDocument('PCFX_INVALID_SEGMENT_ENDPOINT', `Segment ${segment.id} must reference two existing Sketcher node IDs.`);
    }
    linksById.set(segment.id, { startNode, endNode });
  }

  for (const field of ['components', 'diagnostics', 'lossContract']) {
    if (pcfx[field] !== undefined && (!Array.isArray(pcfx[field]) || !pcfx[field].every(isRecord))) {
      return invalidDocument('PCFX_INVALID_COLLECTION', `PCFX ${field} must be an array of records.`);
    }
  }
  if (pcfx.diagnostics?.some(({ code, severity, message }) => !isId(code) || !isId(severity) || typeof message !== 'string')) {
    return invalidDocument('PCFX_INVALID_DIAGNOSTIC', 'PCFX diagnostics require a code, severity, and text message.');
  }

  const componentsByNode = new Map();
  const componentIds = new Set();
  for (const component of pcfx.components || []) {
    if (!isId(component.id) || !isId(component.nodeId) || !Object.hasOwn(pcfx.nodes, component.nodeId) || componentIds.has(component.id) || componentsByNode.has(component.nodeId)) {
      return invalidDocument('PCFX_INVALID_COMPONENT', 'Each PCFX component requires a unique ID and an existing node without another component record.');
    }
    if (component.connectedSegmentIds !== undefined && (!Array.isArray(component.connectedSegmentIds) || component.connectedSegmentIds.some((id) => {
      const link = linksById.get(id);
      return !link || (link.startNode !== component.nodeId && link.endNode !== component.nodeId);
    }))) {
      return invalidDocument('PCFX_INVALID_COMPONENT_LINK', `Component ${component.id} must reference segments connected to node ${component.nodeId}.`);
    }
    componentIds.add(component.id);
    componentsByNode.set(component.nodeId, component);
  }

  if (!isRecord(settings)) return invalidDocument('PCFX_INVALID_SETTINGS', 'PCFX sketch settings must be an object.');
  const { workingPlane, workingElevation, designTemperature } = settings;
  if ((workingPlane !== undefined && !SKETCH_PLANES.has(workingPlane)) || (workingElevation !== undefined && !Number.isFinite(workingElevation)) ||
      (designTemperature !== undefined && !Number.isFinite(designTemperature))) {
    return invalidDocument('PCFX_INVALID_SETTINGS', 'PCFX sketch settings require an XY, XZ or YZ plane and finite elevation and design temperature values.');
  }
  const sketchSettings = Object.fromEntries(Object.entries({ workingPlane, workingElevation, designTemperature }).filter(([, value]) => value !== undefined));
  return { ok: true, componentsByNode, sketchSettings };
}

/** Decode a PCFX or legacy Sketcher file. A failed result contains diagnostics, with no replacement graph. */
export function importPCFXToSketchGraph(pcfx) {
  if (!isRecord(pcfx)) return invalidDocument('PCFX_INVALID_DOCUMENT', 'A Sketcher PCFX must be a JSON object.');
  if (Object.hasOwn(pcfx, 'debugProfile')) return invalidDocument('PCFX_NOT_SKETCH', 'Report debug snapshots cannot be opened as sketches.');
  const legacy = pcfx.schemaVersion === undefined && pcfx.pcfxVersion === undefined;
  if ((!legacy && (pcfx.schemaVersion !== PCFX_ROUNDTRIP_SCHEMA_VERSION || pcfx.pcfxVersion !== PCFX_VERSION)) ||
      (legacy && pcfx.version !== undefined && pcfx.version !== 1)) {
    return invalidDocument('PCFX_UNSUPPORTED_VERSION', `Open a ${PCFX_VERSION} document or a version 1 Sketcher export.`);
  }
  if ((!legacy || pcfx.units !== undefined) && pcfx.units?.length !== 'mm') {
    return invalidDocument('PCFX_UNSUPPORTED_LENGTH_UNIT', 'Sketcher PCFX coordinates must declare millimeters (mm).');
  }

  // The older Sketch export stored plane and elevation directly on the document.
  const settings = pcfx.sketchSettings === undefined && legacy ? pcfx : pcfx.sketchSettings;
  const document = validateSketchDocument(pcfx, settings === undefined ? {} : settings);
  if (!document.ok) return document;

  const nodes = Object.fromEntries(Object.entries(pcfx.nodes).map(([nodeId, node]) => {
    const component = document.componentsByNode.get(nodeId);
    return [nodeId, {
      ...node,
      type: node.type ?? 'free',
      derived: { ...node.derived, ...(component ? { pcfxComponent: component } : {}) },
      meta: {
        ...node.meta,
        componentData: node.meta?.componentData ?? component?.derived?.componentData ?? node.derived?.componentData ?? null,
        convertedBy: node.meta?.convertedBy ?? component?.derived?.convertedBy ?? node.derived?.convertedBy ?? null,
      },
    }];
  }));
  const segments = pcfx.segments.map(normalizeSegment);

  const validation = validateSketchTopology(nodes, segments);
  if (!validation.ok) return { ok: false, diagnostics: validation.issues };

  const declaredDiagnostics = (pcfx.diagnostics || []).map((entry) => ({ ...entry, severity: entry.severity.toLowerCase() }));
  const diagnostics = [...declaredDiagnostics, ...validation.issues.filter((issue) => !declaredDiagnostics.some((entry) => entry.code === issue.code && entry.message === issue.message))];
  if (legacy) diagnostics.push(diagnostic('info', 'PCFX_LEGACY_SKETCH', 'Opened a legacy millimeter Sketcher file.'));

  return structuredClone({
    ok: true,
    nodes,
    segments,
    sketchSettings: document.sketchSettings,
    diagnostics,
    lossContract: pcfx.lossContract || [],
    validation,
    rawAttributes: pcfx.rawAttributes || {},
    normalized: pcfx.normalized || {},
    derived: pcfx.derived || {},
  });
}

function preservesValues(expected, actual) {
  if (Array.isArray(expected)) {
    return Array.isArray(actual) && expected.length === actual.length && expected.every((value, index) => preservesValues(value, actual[index]));
  }
  if (isRecord(expected)) {
    return isRecord(actual) && Object.entries(expected).every(([key, value]) => value === undefined || (Object.hasOwn(actual, key) && preservesValues(value, actual[key])));
  }
  return expected === actual;
}

/** Compare imported values with the source graph, allowing format metadata added by PCFX. */
export function validatePCFXRoundtrip(original, imported) {
  if (!imported.ok) return { ok: false, errors: imported.diagnostics };
  const errors = [];
  if (Object.keys(original.nodes).length !== Object.keys(imported.nodes).length || original.segments.length !== imported.segments.length) {
    errors.push(diagnostic('error', 'PCFX_ROUNDTRIP_GRAPH_SIZE', 'The roundtrip changed the number of nodes or segments.'));
  }
  for (const [id, node] of Object.entries(original.nodes)) {
    const expected = { ...node, derived: { ...node.derived } };
    delete expected.derived.pcfxComponent;
    if (!preservesValues(expected, imported.nodes[id])) {
      errors.push(diagnostic('error', 'PCFX_ROUNDTRIP_NODE_CHANGED', `Node ${id} changed during the roundtrip.`));
    }
  }
  const segmentsById = new Map(imported.segments.map((segment) => [segment.id, segment]));
  for (const segment of original.segments) {
    if (!preservesValues(normalizeSegment(segment), segmentsById.get(segment.id))) {
      errors.push(diagnostic('error', 'PCFX_ROUNDTRIP_SEGMENT_CHANGED', `Segment ${segment.id} changed during the roundtrip.`));
    }
  }
  if (original.sketchSettings && !preservesValues(original.sketchSettings, imported.sketchSettings)) {
    errors.push(diagnostic('error', 'PCFX_ROUNDTRIP_SETTINGS_CHANGED', 'Sketcher plane, elevation, or design temperature changed during the roundtrip.'));
  }

  return { ok: errors.length === 0, errors };
}

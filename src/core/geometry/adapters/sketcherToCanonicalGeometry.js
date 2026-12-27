import {physicalMemberLength} from '../../../sketcher/adapters/physicalMemberLength.js';
import { CANONICAL_GEOMETRY_SCHEMA_VERSION } from '../geometryTypes.js';
import { validateCanonicalGeometry } from '../validateCanonicalGeometry.js';

const toPos = (node) => (Array.isArray(node?.pos) ? node.pos : [Number(node?.x) || 0, Number(node?.y) || 0, Number(node?.z) || 0]);
const SUPPORT_NODE_TYPES = new Set(['anchor', 'guide', 'support']);
function sourceMassMeta(p){const meta=structuredClone(p||{});if(meta.massBasis==='SOURCE_CATALOGUE_COMPONENT_WEIGHT'){delete meta.massKg;delete meta.massBasis;}if(meta.massKg==null&&Number.isFinite(meta.componentWeight_kg)&&meta.componentWeight_kg>=0&&!meta.catalogueGroupId){meta.massKg=meta.componentWeight_kg;meta.massBasis='SOURCE_CATALOGUE_COMPONENT_WEIGHT';}return meta;}

/** Convert a Sketcher graph to canonical geometry, carrying explicit support fields through Viewer sync. */
export function sketcherToCanonicalGeometry(nodesById = {}, sketchSegments = [], options = {}) {
  const nodes = Object.entries(nodesById || {}).map(([id, node]) => {
    const pos = toPos(node);
    const { support, supportType, supportTag, restraint, frictionFactor, spring_N_per_mm, spring_preload_N, bilateralVerticalAxis, gap_mm, properties } = node;
    const restraintType = SUPPORT_NODE_TYPES.has(supportType) ? supportType : node.type;
    return {
      id, x: Number(pos[0]) || 0, y: Number(pos[1]) || 0, z: Number(pos[2]) || 0,
      sourceComponentUid: node.sourceComponentUid,
      restraint: SUPPORT_NODE_TYPES.has(restraintType) ? restraintType.toUpperCase() : 'FREE',
      meta: {
        ...structuredClone(node.meta || {}),
        sketcherType: node.type || 'free',
        sketcherSupport: structuredClone({ support, supportType, supportTag, restraint, frictionFactor, spring_N_per_mm, spring_preload_N, bilateralVerticalAxis, gap_mm, properties }),
      },
    };
  });

  const byId=new Map(nodes.map(n=>[n.id,n]));
  const segments = (sketchSegments || []).map((segment, index) => ({ id: segment.id || `SK-S${String(index + 1).padStart(3, '0')}`, startNodeId: segment.startNode || segment.startNodeId, endNodeId: segment.endNode || segment.endNodeId, type: segment.properties?.type || segment.type || 'PIPE', sourceComponentUid: segment.sourceComponentUid || segment.properties?.sourceComponentUid, length: (()=>{const type=String(segment.properties?.type??segment.type??'PIPE').toUpperCase();const a=byId.get(segment.startNode||segment.startNodeId),b=byId.get(segment.endNode||segment.endNodeId);return a&&b&&['PIPE','TUBE'].includes(type)?Math.hypot(b.x-a.x,b.y-a.y,b.z-a.z):segment.length;})(), diameter: segment.properties?.bore ?? segment.bore ?? segment.diameter, thickness: segment.properties?.pipe?.wall_mm ?? segment.properties?.wall_mm ?? segment.properties?.wallThickness ?? segment.thickness, material: segment.properties?.material ?? segment.material, meta: { ...sourceMassMeta(segment.properties), physicalMemberLength:physicalMemberLength(segment,nodesById), source: 'sketcher' } }));

  const geometry = { schemaVersion: CANONICAL_GEOMETRY_SCHEMA_VERSION, nodes, segments, source: options.source || 'sketcher', unit: options.unit || 'mm', diagnostics: [{ severity: 'info', code: 'SKETCHER_CANONICAL_ADAPTER', message: 'Converted Sketcher graph to canonical geometry.', data: { nodeCount: nodes.length, segmentCount: segments.length } }], summary: { nodeCount: nodes.length, segmentCount: segments.length, plane: options.plane || 'XY', ...(Number.isFinite(options.designTemperature_F) ? { designTemperature_F: options.designTemperature_F } : {}) } };
  const validation = validateCanonicalGeometry(geometry, { requireKnownUnit: false });
  geometry.valid = validation.ok;
  geometry.diagnostics = [...geometry.diagnostics, ...validation.diagnostics,...segments.filter(s=>s.meta.massBasis==='SOURCE_CATALOGUE_COMPONENT_WEIGHT').map(s=>({severity:'warn',code:'CATALOGUE_MASS_CENTERLINE_ASSUMPTION',message:s.id+': source catalogue weight retained; frame calculation distributes mass along the centerline, not a known center of gravity.'})),...nodes.filter(n=>n.meta?.catalogueTeeGroup?.massAssignment==='GROUP_TOTAL_NOT_DISTRIBUTED').map(n=>({severity:'warn',code:'CATALOGUE_TEE_GROUP_MASS_UNASSIGNED',message:n.id+': source tee group mass not assigned to individual solver legs.'}))];
  geometry.summary = { ...geometry.summary, ...validation.summary };
  return geometry;
}

/** Restore a Sketcher graph from canonical coordinates and attached support assignments. */
export function canonicalGeometryToSketcher(geometry) {
  const nodes = {};
  const canonicalSegments = geometry?.segments || [];
  const connectedNodes = new Set(canonicalSegments.flatMap(({ startNodeId, endNodeId }) => [startNodeId, endNodeId]));
  (geometry?.nodes || []).forEach((node) => {
    const { sketcherSupport, ...meta } = node.meta || {};
    const restraintType = String(node.restraint || '').toLowerCase();
    const supportType = connectedNodes.has(node.id) && SUPPORT_NODE_TYPES.has(restraintType) ? restraintType : null;
    nodes[node.id] = {
      ...(supportType ? { supportType, supportTag: meta.supportTag || meta.supportComponentUids?.[0] } : {}),
      ...structuredClone(sketcherSupport || {}),
      pos: [Number(node.x) || 0, Number(node.y) || 0, Number(node.z) || 0],
      type: meta.sketcherType || supportType || 'free',
      sourceComponentUid: node.sourceComponentUid,
      meta: structuredClone(meta),
    };
  });
  const segments = canonicalSegments.map((segment) => ({ id: segment.id, startNode: segment.startNodeId, endNode: segment.endNodeId, ...(Number.isFinite(segment.length)?{length:segment.length}:{}), properties: { ...structuredClone(segment.meta || {}), type: segment.type || segment.meta?.type || 'PIPE', bore: segment.diameter ?? segment.meta?.bore, material: segment.material ?? segment.meta?.material ?? 'UNKNOWN', ...(segment.thickness != null ? { wall_mm: segment.thickness } : {}), sourceComponentUid: segment.sourceComponentUid ?? segment.sourceComponentId ?? segment.meta?.sourceComponentUid } }));
  return { nodes, segments, warnings: (geometry?.diagnostics || []).filter((diagnostic) => diagnostic.severity === 'warn') };
}

/** Pure UXML (uxml-topology-v1 & WT01 piping-adapter/v1) serializer/importer for 3D Iso Draw. */

import { CII_REVIEW_SCHEMA,CII_REVIEW_HOLD } from './cii14/ciiReviewCustody.js';
import { isoSourceComponents,isoSourceDensityScreening } from './isoDryMassAuthority.js';
import { isoDocToPipingAdapterGraph } from './isoUxmlAdapterWriter.js';
export { isoDocToPipingAdapterGraph } from './isoUxmlAdapterWriter.js';
export { parseIsoUxmlGraph, fromIsoUxmlXml } from './isoUxmlParser.js';

const SCHEMA_VERSION = 'uxml-topology-v1';
const PROFILE = 'UXML-TOPOLOGY-FULL';
const ISO_SOURCE = 'pipetools-iso3d-sketch/v1';

const SECTIONS = [
  ['sources', 'Sources'], ['mappings', 'Mappings'], ['pipelines', 'Pipelines'],
  ['components', 'Components'], ['anchors', 'Anchors'], ['ports', 'Ports'],
  ['segments', 'Segments'], ['supports', 'Supports'], ['topologyHints', 'TopologyHints'],
  ['rayEvidence', 'RayEvidence'], ['lossContract', 'LossContract'], ['diagnostics', 'Diagnostics'],
];

const escXml = (v) => String(v ?? '')
  .replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/'/g, '&apos;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function cleanJson(value, path = 'iso') {
  if (value === undefined) return undefined;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw Error(`Non-finite numeric value at ${path}.`);
    return Object.is(value, -0) ? 0 : value;
  }
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((item, i) => cleanJson(item, `${path}[${i}]`) ?? null);
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    const cleaned = cleanJson(v, `${path}.${k}`);
    if (cleaned !== undefined) out[k] = cleaned;
  }
  return out;
}

const finiteOrNull = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const maxSeqFrom = (items, prefix) => items.reduce((m, x) => {
  const match = new RegExp(`^${prefix}(\\d+)$`).exec(String(x?.id ?? ''));
  return match ? Math.max(m, Number(match[1]) + 1) : m;
}, 1);

/** Convert a 3D Iso sketch document into a canonical UXML AdapterGraph object. */
export function isoDocToUxmlGraph(doc, { idNamespace = 'iso3d' } = {}) {
  if (!doc || !Array.isArray(doc.nodes) || !Array.isArray(doc.segments)) {
    throw Error('Valid 3D Iso document (nodes & segments) is required for UXML export.');
  }
  const anchors = doc.nodes.map((n, i) => {
    const pt = [n.x, n.y, n.z].map((c) => Number(c));
    if (pt.some((c) => !Number.isFinite(c))) throw Error(`Invalid coordinate on node ${n?.id ?? i}.`);
    const hasSup = Boolean((n.restraint && n.restraint !== 'FREE') || n.meta?.contacts?.length || n.meta?.springs
      || n.meta?.isoSupport?.preset && n.meta.isoSupport.preset !== 'FREE');
    return cleanJson({
      id: String(n.id),
      componentId: `ISO3D_NODE:${n.id}`,
      role: hasSup ? 'SUPPORT_POINT' : 'CP',
      point: pt,
      ...(n.restraint ? { restraint: n.restraint } : {}),
      meta: n.meta ?? {},
    }, `nodes[${i}]`);
  });

  const supports = [];
  for (const n of doc.nodes) {
    const hasSup = Boolean((n.restraint && n.restraint !== 'FREE') || n.meta?.contacts?.length || n.meta?.springs || n.meta?.isoSupport);
    if (!hasSup) continue;
    supports.push(cleanJson({
      id: `SUP:${n.id}`,
      componentId: `ISO3D_SUP:${n.id}`,
      supportAnchorId: String(n.id),
      supportKind: n.meta?.isoSupport?.preset || n.restraint || 'FREE',
      restraint: n.restraint || 'FREE',
      ...(n.meta?.springs ? { springs: n.meta.springs } : {}),
      ...(n.meta?.contacts ? { contacts: n.meta.contacts } : {}),
      meta: { nodeId: n.id, ...(n.meta?.isoSupport ? { isoSupport: n.meta.isoSupport } : {}) },
    }, `supports[${n.id}]`));
  }

  const components = [], segments = [], ports = [];
  const sourceComponents=isoSourceComponents(doc);
  doc.segments.forEach((s, i) => {
    const diam = finiteOrNull(s.diameter), wall = finiteOrNull(s.thickness);
    // Ordinary native exchange drops the external source map; retain the input policy, not a computed density.
    const exchangeMeta=!doc.cii14SourceReview&&sourceComponents.has(s.meta?.sourceComponentId)
      ?{...s.meta,sourceDensityScreening:isoSourceDensityScreening(s,sourceComponents)}:s.meta??{};
    const meta = cleanJson(exchangeMeta, `segments[${i}].meta`);
    const dims = { ...(diam > 0 ? { odMm: diam } : {}), ...(wall > 0 ? { wallMm: wall } : {}) };
    components.push({
      id: String(s.id), type: String(s.type), normalizedType: String(s.type), normalized: String(s.type),
      diameter: diam, thickness: wall, material: s.material ?? null, derived: { dimensions: dims }, meta,
    });
    segments.push({
      id: String(s.id), componentId: String(s.id), type: String(s.type),
      startAnchorId: String(s.startNodeId), endAnchorId: String(s.endNodeId),
      diameter: diam, thickness: wall, material: s.material ?? null, meta,
    });
    ports.push(
      { id: `${s.id}:EP1`, componentId: String(s.id), anchorId: String(s.startNodeId), role: 'EP1', connectsTo: String(s.startNodeId) },
      { id: `${s.id}:EP2`, componentId: String(s.id), anchorId: String(s.endNodeId), role: 'EP2', connectsTo: String(s.endNodeId) },
    );
  });

  return {
    schemaVersion: doc.cii14SourceReview?CII_REVIEW_SCHEMA:SCHEMA_VERSION,
    profile: PROFILE,
    header: { schemaVersion: doc.cii14SourceReview?CII_REVIEW_SCHEMA:SCHEMA_VERSION, profile: PROFILE, source: ISO_SOURCE, unit: doc.unit || 'mm',...(doc.cii14SourceReview?{purpose:'geometry-review-only',analysisRelease:'BLOCKED'}:{}) },
    units: { coordinates: 'MM', bore: 'MM', length: 'MM', weight: 'KG', pressure: 'kPa', temperature: 'C', rotation: 'DEGREES' },
    adapter: cleanJson({
      kind: 'ISO3D_ROUNDTRIP_ADAPTER',
      idNamespace,
      isoDocState: {
        schema: doc.schema || ISO_SOURCE,
        unit: doc.unit || 'mm',
        nextNodeSeq: Number.isFinite(doc.nextNodeSeq) ? doc.nextNodeSeq : maxSeqFrom(doc.nodes, 'N'),
        nextSegSeq: Number.isFinite(doc.nextSegSeq) ? doc.nextSegSeq : maxSeqFrom(doc.segments, 'S'),
        activeNodeId: doc.activeNodeId ?? doc.nodes[0]?.id ?? 'N1',
        selectedNodeId: doc.selectedNodeId ?? null,
        selectedSegmentId: doc.selectedSegmentId ?? null,
        ...(doc.caseInputs?{caseInputs:doc.caseInputs}:{}),
        ...(doc.branchReviews?.length?{branchReviews:doc.branchReviews}:{}),
        ...(doc.cii14SourceReview?{ciiReviewArchive:{review:doc.cii14SourceReview,sourceMap:doc.sourceMap,sourceTopologyBaseline:doc.sourceTopologyBaseline,importWarnings:doc.importWarnings,exchangeRestraintIssues:doc.exchangeRestraintIssues,restraintDecisions:doc.restraintDecisions,topologyTolerances:doc.topologyTolerances}}:{}),
        activeDefaults: doc.activeDefaults ?? { diameter: null, thickness: null, schedule: null, catalogRowId: null, material: null, process: {} },
      },
    }),
    sources: [], mappings: [],
    pipelines: segments.length ? [{ id: 'ISO3D_MAIN', segmentIds: segments.map((s) => s.id) }] : [],
    components, anchors, ports, segments, supports,
    topologyHints: [], rayEvidence: [], lossContract: [], diagnostics: doc.cii14SourceReview?[{severity:'warning',code:'CII14_REVIEW_SOURCE_HOLD',message:CII_REVIEW_HOLD}]:[],
  };
}

/** Serialize a 3D Iso sketch document to UXML XML ('piping-adapter/v1' or native round-trip). */
export function serializeIsoUxmlGraph(g) {
  const itemXml = (tag, arr) => (!arr.length
    ? `  <${tag} />`
    : `  <${tag}>\n${arr.map((x) => `    <Item data="${escXml(JSON.stringify(x))}" />`).join('\n')}\n  </${tag}>`);
  return [
    `<UXML schemaVersion="${escXml(g.schemaVersion)}" profile="${escXml(g.profile)}">`,
    `  <Header data="${escXml(JSON.stringify(g.header))}" />`,
    `  <Units data="${escXml(JSON.stringify(g.units))}" />`,
    `  <Adapter data="${escXml(JSON.stringify(g.adapter))}" />`,
    ...SECTIONS.map(([k, tag]) => itemXml(tag, g[k])),
    '</UXML>',
  ].join('\n');
}

export function toIsoPipingAdapterUxmlXml(doc, options = {}) {
  return serializeIsoUxmlGraph(isoDocToPipingAdapterGraph(doc, options));
}

export function toIsoUxmlXml(doc, options = {}) {
  if(doc.cii14SourceReview&&options?.format==='piping-adapter/v1')throw Error(CII_REVIEW_HOLD+' Export the versioned review project.');
  if (options?.format === 'piping-adapter/v1') return toIsoPipingAdapterUxmlXml(doc, options);
  return serializeIsoUxmlGraph(isoDocToUxmlGraph(doc, options));
}

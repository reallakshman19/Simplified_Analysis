/** Fail-closed UXML parser & topology reconciler restoring 3D Iso sketch docs. */

import { CII_REVIEW_SCHEMA,isCiiReviewGraph,sourceReview,assertArchiveReceipt,CII_REVIEW_HOLD } from './cii14/ciiReviewCustody.js';
import { readIsoAxes } from './isoUxmlAxes.js';
import { buildSourceNodeUxmlDoc,hasSourceNodeTopology } from './isoSourceNodeTopology.js';
import { buildExternalUxmlDoc } from './isoUxmlExternalAdapter.js';
import { restoreIsoCornerReviews } from './isoCornerReviewExchange.js';
import { readIsoBranchReviews,restoreIsoBranchReviews } from './isoBranchReview.js';

const SCHEMA_VERSION = 'uxml-topology-v1';
const PROFILE = 'UXML-TOPOLOGY-FULL';
const ISO_SOURCE = 'pipetools-iso3d-sketch/v1';

const SECTIONS = [
  ['sources', 'Sources'], ['mappings', 'Mappings'], ['pipelines', 'Pipelines'],
  ['components', 'Components'], ['anchors', 'Anchors'], ['ports', 'Ports'],
  ['segments', 'Segments'], ['supports', 'Supports'], ['topologyHints', 'TopologyHints'],
  ['rayEvidence', 'RayEvidence'], ['lossContract', 'LossContract'], ['diagnostics', 'Diagnostics'],
];

const unescXml = (v) => String(v ?? '')
  .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&amp;/g, '&');

const finiteOrNull = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const maxSeqFrom = (items, prefix) => items.reduce((m, x) => {
  const match = new RegExp(`^${prefix}(\\d+)$`).exec(String(x?.id ?? ''));
  return match ? Math.max(m, Number(match[1]) + 1) : m;
}, 1);

function parseAttrs(raw) {
  const attrs = {};
  const re = /([A-Za-z0-9_:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  for (let m; (m = re.exec(raw));) attrs[m[1]] = unescXml(m[2] ?? m[3] ?? '');
  if (!Object.hasOwn(attrs, 'data')) return attrs;
  try {
    return JSON.parse(attrs.data);
  } catch (err) {
    throw Error(`Malformed UXML JSON payload: ${err.message}`);
  }
}

/** Parse UXML XML text into an AdapterGraph object (fail-closed on non-UXML or broken JSON). */
export function parseIsoUxmlGraph(xmlText) {
  if (typeof xmlText !== 'string' || !/<UXML\b[^>]*>/.test(xmlText) || !/<\/UXML\s*>/.test(xmlText)) {
    throw Error('Invalid UXML: missing <UXML>...</UXML> envelope.');
  }
  const graph = { schemaVersion: SCHEMA_VERSION, profile: PROFILE, header: {}, units: {}, adapter: {} };
  for (const [k] of SECTIONS) graph[k] = [];
  const tagMap = Object.fromEntries(SECTIONS.map(([k, t]) => [t, k]));
  const tagRe = /<(\/?)([A-Za-z0-9_:-]+)\b((?:[^"'/>]|"[^"]*"|'[^']*'|\/(?!>))*)(\/?)>/g;
  let section = null;
  let legacyComp = false;

  for (let m; (m = tagRe.exec(xmlText));) {
    const [, close, tag, rawAttrs, selfClose] = m;
    if (close) {
      if (tagMap[tag] === section) section = null;
      continue;
    }
    if (tag === 'UXML') {
      const a = parseAttrs(rawAttrs);
      if (a.schemaVersion) graph.schemaVersion = a.schemaVersion;
      if (a.profile) graph.profile = a.profile;
    } else if (tag === 'Header') graph.header = parseAttrs(rawAttrs);
    else if (tag === 'Units') graph.units = parseAttrs(rawAttrs);
    else if (tag === 'Adapter') graph.adapter = parseAttrs(rawAttrs);
    else if (tagMap[tag]) { if (!selfClose) section = tagMap[tag]; }
    else if (tag === 'Item' && section) graph[section].push(parseAttrs(rawAttrs));
    else if (tag === 'Component' && section !== 'components') {
      legacyComp = true;
      graph.components.push(parseAttrs(rawAttrs));
    }
  }
  if (legacyComp && !graph.anchors.length) {
    throw Error('Legacy UXML <Component> elements lack 3D coordinate anchors.');
  }
  return graph;
}

const coordScaleToMm = (u) => ({ MM: 1, M: 1000, CM: 10, IN: 25.4, INCH: 25.4, FT: 304.8 }[String(u || 'MM').toUpperCase()] ?? 1);

function readPt(pt, scale) {
  const arr = Array.isArray(pt) ? pt : (pt && typeof pt === 'object' ? [pt.x, pt.y, pt.z] : null);
  if (!arr || arr.length < 3) return null;
  const nums = arr.slice(0, 3).map((v) => Number(v) * scale);
  return nums.every(Number.isFinite) ? nums : null;
}

/** Restore a 3D Iso sketch document from UXML XML text (round-trip & generic AdapterGraph). */
export function fromIsoUxmlXml(xmlText) {
  const g = parseIsoUxmlGraph(xmlText);
  const reviewArchive=g.schemaVersion===CII_REVIEW_SCHEMA;
  if (g.schemaVersion !== SCHEMA_VERSION&&!reviewArchive) throw Error('UXML_SCHEMA_UNSUPPORTED: ' + g.schemaVersion);
  const axes = readIsoAxes(g);
  const scale = coordScaleToMm(g.units?.coordinates);
  const isNative = g.adapter?.kind === 'ISO3D_ROUNDTRIP_ADAPTER' || g.header?.source === ISO_SOURCE;
  if(reviewArchive&&(!isNative||g.header?.analysisRelease!=='BLOCKED'||!g.adapter?.isoDocState?.ciiReviewArchive))throw Error('CII14_REVIEW_ARCHIVE_CUSTODY: invalid reviewed project envelope.');
  if (!isNative) {
    const build=hasSourceNodeTopology(g)?buildSourceNodeUxmlDoc:buildExternalUxmlDoc;
    const doc = build(g, { scale, readPt, maxSeqFrom, schemaName: ISO_SOURCE, axesStated:axes.stated });
    if (axes.warning) (doc.importWarnings ??= []).unshift(axes.warning);
    const restored=restoreIsoBranchReviews(restoreIsoCornerReviews(doc,g),g);
    if(isCiiReviewGraph(g)){restored.cii14SourceReview=sourceReview(xmlText);(restored.importWarnings??=[]).push(CII_REVIEW_HOLD);}
    return restored;
  }
  const compById = new Map((g.components ?? []).map((c) => [c.id, c]));
  const supByAnchor = new Map((g.supports ?? []).map((s) => [s.supportAnchorId, s]));
  const nodes = [];
  const anchorToNode = new Map();
  const coordBuckets = new Map();

  for (const a of g.anchors ?? []) {
    const pt = readPt(a.point ?? a.coords, scale);
    if (!pt) throw Error(`UXML anchor ${a?.id ?? '?'} lacks finite 3D coordinates.`);
    const key = isNative ? `id:${a.id}` : pt.map((c) => Math.round(c * 2) / 2).join(',');
    let node = coordBuckets.get(key);
    if (!node) {
      node = {
        id: isNative && a.id ? String(a.id) : `N${nodes.length + 1}`,
        x: pt[0], y: pt[1], z: pt[2],
        meta: structuredClone(a.meta ?? {}),
      };
      if (a.restraint) node.restraint = a.restraint;
      const sup = supByAnchor.get(a.id);
      if (sup) {
        node.restraint = sup.restraint || node.restraint || 'FREE';
        if (sup.springs) node.meta.springs = structuredClone(sup.springs);
        if (sup.contacts) node.meta.contacts = structuredClone(sup.contacts);
        if (sup.meta?.isoSupport) node.meta.isoSupport = structuredClone(sup.meta.isoSupport);
      }
      nodes.push(node);
      coordBuckets.set(key, node);
    }
    anchorToNode.set(a.id, node.id);
  }
  if (!nodes.length) throw Error('UXML import rejected: no valid 3D coordinate anchors found.');

  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const segments = (g.segments ?? []).map((s, i) => {
    const startNodeId = anchorToNode.get(s.startAnchorId);
    const endNodeId = anchorToNode.get(s.endAnchorId);
    const a = nodeMap.get(startNodeId);
    const b = nodeMap.get(endNodeId);
    const span=a&&b?Math.hypot(b.x-a.x,b.y-a.y,b.z-a.z):0;
    const tiny=reviewArchive&&g.adapter?.isoDocState?.ciiReviewArchive?.review?.exactBendGroup?.shortSpans?.some(r=>r.memberId===s.id&&r.authority==='RETAINED_DISPLAY_ROUNDING_MICRO_SPAN_HOLD'&&Number.isFinite(r.lengthMm)&&Math.abs(r.lengthMm-span)<=1e-9);
    if (!a || !b || a.id === b.id || span <= (tiny?1e-6:1e-3)) {
      throw Error(`UXML segment ${s?.id ?? i} has missing endpoint or zero 3D length.`);
    }
    const c = compById.get(s.componentId ?? s.id) ?? {};
    return {
      id: isNative && s.id ? String(s.id) : `S${i + 1}`,
      startNodeId, endNodeId,
      type: String(s.type ?? c.normalizedType ?? c.type ?? 'PIPE').toUpperCase(),
      diameter: finiteOrNull(s.diameter ?? c.diameter ?? c.derived?.dimensions?.odMm),
      thickness: finiteOrNull(s.thickness ?? c.thickness ?? c.derived?.dimensions?.wallMm),
      material: s.material ?? c.material ?? null,
      meta: structuredClone(s.meta ?? c.meta ?? {}),
    };
  });

  const saved = isNative && g.adapter?.isoDocState ? g.adapter.isoDocState : {};
  let reviewed={};
  if(reviewArchive){const archive=saved.ciiReviewArchive,raw=archive.review?.rawText;
    const originalGraph=parseIsoUxmlGraph(raw);if(!isCiiReviewGraph(originalGraph)||originalGraph.schemaVersion!==SCHEMA_VERSION)throw Error('CII14_REVIEW_ARCHIVE_CUSTODY: embedded original review source required.');
    const original=fromIsoUxmlXml(raw);assertArchiveReceipt(archive,original);reviewed={cii14SourceReview:structuredClone(archive.review),sourceMap:structuredClone(archive.sourceMap),...(archive.sourceTopologyBaseline?{sourceTopologyBaseline:structuredClone(archive.sourceTopologyBaseline)}:{}),importWarnings:structuredClone(archive.importWarnings??[CII_REVIEW_HOLD]),exchangeRestraintIssues:structuredClone(archive.exchangeRestraintIssues??[]),...(archive.restraintDecisions?{restraintDecisions:structuredClone(archive.restraintDecisions)}:{}),...(archive.topologyTolerances?{topologyTolerances:structuredClone(archive.topologyTolerances)}:{})};
  }else if(saved.ciiReviewArchive)throw Error('CII14_REVIEW_ARCHIVE_CUSTODY: versioned review envelope required.');
  return {
    schema: saved.schema ?? ISO_SOURCE,
    unit: saved.unit ?? 'mm',
    nextNodeSeq: Math.max(Number(saved.nextNodeSeq) || 1, maxSeqFrom(nodes, 'N')),
    nextSegSeq: Math.max(Number(saved.nextSegSeq) || 1, maxSeqFrom(segments, 'S')),
    nodes, segments,
    activeNodeId: saved.activeNodeId && nodeMap.has(saved.activeNodeId) ? saved.activeNodeId : (nodes.at(-1)?.id ?? nodes[0].id),
    selectedNodeId: saved.selectedNodeId && nodeMap.has(saved.selectedNodeId) ? saved.selectedNodeId : null,
    selectedSegmentId: saved.selectedSegmentId && segments.some((s) => s.id === saved.selectedSegmentId) ? saved.selectedSegmentId : null,
    ...(saved.caseInputs?{caseInputs:structuredClone(saved.caseInputs)}:{}),
    ...(saved.branchReviews?{branchReviews:readIsoBranchReviews(saved.branchReviews)}:{}),
    activeDefaults: structuredClone(saved.activeDefaults ?? { diameter: null, thickness: null, schedule: null, catalogRowId: null, material: null, process: {} }),
    ...reviewed,history: { past: [], future: [] },
  };
}

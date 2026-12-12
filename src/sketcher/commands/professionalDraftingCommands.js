import { solve } from './physicalPortAutoConnect.js';
import { buildConnectionIndex, validateSketchTopology } from '../topology/validateSketchTopology.js';
import { classifyTeeMainBranch } from '../topology/classifyTeeMainBranch.js';
import { resolveElbowC2E, resolveTeeC2E, resolveOletBRLEN } from '../../core/component-data/resolveComponentDimensions.js';

export const SKETCH_DRAFTING_COMMAND_SCHEMA_VERSION = 'sketch-drafting-command-v1';

const LOCAL_DN_TO_NPS = { 15: 0.5, 20: 0.75, 25: 1, 40: 1.5, 50: 2, 80: 3, 100: 4, 150: 6, 200: 8, 250: 10, 300: 12, 350: 14, 400: 16, 450: 18, 500: 20, 600: 24 };

function dnToNpsLocal(dn) { return LOCAL_DN_TO_NPS[Math.round(dn)] ?? null; }

function maxConnectedBoreMm(connected) { return Math.max(...connected.map(s => s.properties?.bore ?? s.properties?.dn ?? 200)); }

function minConnectedBoreMm(connected) { return Math.min(...connected.map(s => s.properties?.bore ?? s.properties?.dn ?? 100)); }

function diagnostic(severity, code, message, data = {}) {
  return { severity, code, message, data };
}

function cloneGraph(nodes, segments) {
  return {
    nodes: JSON.parse(JSON.stringify(nodes)),
    segments: JSON.parse(JSON.stringify(segments)),
  };
}

function convertSelectedNodeType({ nodes, segments, selectedNodeId, targetType, requiredConnectionCount, minConnectionCount, command, componentDataResolver }) {
  if (!selectedNodeId || !nodes[selectedNodeId]) {
    return { schemaVersion: SKETCH_DRAFTING_COMMAND_SCHEMA_VERSION, ok: false, command, nodes, segments, diagnostics: [diagnostic('error', 'NO_SELECTED_NODE', 'No node is selected or the selected node does not exist.', { selectedNodeId })], message: 'No selected node.', meta: {} };
  }
  const connectionIndex = buildConnectionIndex(segments);
  const connected = connectionIndex[selectedNodeId] || [];
  const count = connected.length;
  if (requiredConnectionCount !== undefined && count !== requiredConnectionCount) {
    return { schemaVersion: SKETCH_DRAFTING_COMMAND_SCHEMA_VERSION, ok: false, command, nodes, segments, diagnostics: [diagnostic('error', 'INVALID_CONNECTION_COUNT', `Node requires exactly ${requiredConnectionCount} connected segments; found ${count}.`, { selectedNodeId, count, required: requiredConnectionCount })], message: `Connection count mismatch.`, meta: {} };
  }
  if (minConnectionCount !== undefined && count < minConnectionCount) {
    return { schemaVersion: SKETCH_DRAFTING_COMMAND_SCHEMA_VERSION, ok: false, command, nodes, segments, diagnostics: [diagnostic('error', 'INSUFFICIENT_CONNECTION_COUNT', `Node requires at least ${minConnectionCount} connected segments; found ${count}.`, { selectedNodeId, count, min: minConnectionCount })], message: `Insufficient connections.`, meta: {} };
  }

  const { nodes: newNodes, segments: newSegments } = cloneGraph(nodes, segments);
  const node = newNodes[selectedNodeId];
  node.type = targetType;
  node.meta = node.meta || {};
  node.meta.convertedBy = command;

  let componentData = null;
  if (componentDataResolver) {
    componentData = componentDataResolver({ connected, selectedNodeId, node });
    node.meta.componentData = componentData;
  }

  const validation = validateSketchTopology(newNodes, newSegments);
  const componentDiagnostics = componentData?.diagnostics || [];

  return {
    schemaVersion: SKETCH_DRAFTING_COMMAND_SCHEMA_VERSION,
    ok: validation.ok,
    command,
    nodes: newNodes,
    segments: newSegments,
    diagnostics: [...validation.issues, ...componentDiagnostics],
    message: validation.ok ? `Node converted to ${targetType}.` : `Converted with topology issues.`,
    meta: { componentDataStatus: componentData?.status || null },
  };
}

export function convertSelectedNodeToBend({ nodes = {}, segments = [], selectedNodeId, componentDataResolver } = {}) {
  return convertSelectedNodeType({ nodes, segments, selectedNodeId, targetType: 'elbow', requiredConnectionCount: 2, command: 'CONVERT_BEND', componentDataResolver });
}

export function convertSelectedNodeToTee({ nodes = {}, segments = [], selectedNodeId, componentDataResolver } = {}) {
  return convertSelectedNodeType({ nodes, segments, selectedNodeId, targetType: 'tee', requiredConnectionCount: 3, command: 'CONVERT_TEE', componentDataResolver });
}

export function convertSelectedNodeToOlet({ nodes = {}, segments = [], selectedNodeId, componentDataResolver } = {}) {
  return convertSelectedNodeType({ nodes, segments, selectedNodeId, targetType: 'olet', minConnectionCount: 2, command: 'CONVERT_OLET', componentDataResolver });
}

export const AUTO_CONNECT_INITIAL_SETTINGS=Object.freeze({"toleranceMm":25,"lateralMm":0.01,"angleDeg":5,"diameterMm":0.5,"maxPasses":8});
export function autoConnectPipes({nodes={},segments=[],sourceModel=null,toleranceMm,config,selectedIds=null}={}) {
  const settings=config??{...AUTO_CONNECT_INITIAL_SETTINGS,...(Number.isFinite(toleranceMm)?{toleranceMm}:{})};
  const result=solve({nodes,segments,sourceModel,config:settings,selectedIds});
  const validation=validateSketchTopology(result.nodes,result.segments);
  const diagnostics=[diagnostic('info','AUTO_CONNECT_PIPES',`Closed ${result.receipts.length} physical joints; ${result.passes} passes; no component deletion.`,{receipts:result.receipts,comparisons:result.comparisons}),
    ...result.ambiguous.map(ids=>diagnostic('warn','AMBIGUOUS_PORTS',ids.join(' ↔ '),{ids})),
    ...result.unresolved.map(ids=>diagnostic('warn','CONSTRAINED_PORTS',ids.join(' ↔ '),{ids})),...validation.issues];
  return {...result,ok:true,command:'AUTO_CONNECT_PIPES',schemaVersion:SKETCH_DRAFTING_COMMAND_SCHEMA_VERSION,diagnostics,meta:{mergeCount:result.receipts.length,remap:result.remap,validationSummary:{...validation.summary,warningCount:diagnostics.filter(d=>d.severity==='warn').length}}};
}

export function validateSketchCommand({ nodes = {}, segments = [] } = {}) {
  const validation = validateSketchTopology(nodes, segments);
  return {
    schemaVersion: SKETCH_DRAFTING_COMMAND_SCHEMA_VERSION,
    ok: validation.ok,
    command: 'VALIDATE_TOPOLOGY',
    nodes,
    segments,
    diagnostics: validation.issues,
    message: validation.ok ? 'Topology valid.' : `Topology has ${validation.summary.errorCount} error(s).`,
    meta: { validationSummary: validation.summary },
  };
}

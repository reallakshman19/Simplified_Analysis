import { buildConnectionIndex, validateSketchTopology } from '../topology/validateSketchTopology.js';
import {planAutoConnect,applyAutoConnect} from '../topology/repairPlan.js';
import {reviewedSourceCorner} from './sourceCornerWitness.js';

export const SKETCH_DRAFTING_COMMAND_SCHEMA_VERSION = 'sketch-drafting-command-v1';

function diagnostic(severity, code, message, data = {}) {
  return { severity, code, message, data };
}

function convertSelectedNodeType({ nodes, segments, selectedNodeId, targetType, requiredConnectionCount, minConnectionCount, command }) {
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

  // Legacy conversion was only a node label. For newly authored geometry use
  // catalogue fitters; only explicit imported tangent evidence permits a
  // source-corner annotation without creating a new physical member.
  const witness=targetType==='elbow'?reviewedSourceCorner(nodes,segments,selectedNodeId):null;
  if(!witness)return {schemaVersion:SKETCH_DRAFTING_COMMAND_SCHEMA_VERSION,ok:false,command,nodes,segments,diagnostics:[diagnostic('error','PHYSICAL_FITTING_REQUIRED','Use a compatible exact catalogue fitting; a node label is not a physical fitting. Source bend annotation requires verified tangent ports.',{selectedNodeId})],meta:{}};
  const newNodes=nodes[selectedNodeId].type===targetType&&nodes[selectedNodeId].meta?.convertedBy===command?nodes:{...nodes,[selectedNodeId]:{...nodes[selectedNodeId],type:targetType,meta:{...nodes[selectedNodeId].meta,convertedBy:command}}};
  const newSegments=segments;
  const validation = validateSketchTopology(newNodes, newSegments);
  const componentDiagnostics = [diagnostic('warn','SOURCE_CORNER_ANNOTATION','Verified source tangent annotation only; no new physical fitting or analysis qualification has been created.',{selectedNodeId,...witness})];

  return {
    schemaVersion: SKETCH_DRAFTING_COMMAND_SCHEMA_VERSION,
    ok: validation.ok,
    command,
    nodes: validation.ok?newNodes:nodes,
    segments: validation.ok?newSegments:segments,
    diagnostics: [...validation.issues, ...componentDiagnostics],
    message: validation.ok ? `Node converted to ${targetType}.` : `Converted with topology issues.`,
    meta: { componentDataStatus: 'SOURCE_ANNOTATION', validationSummary: validation.summary },
  };
}

export function convertSelectedNodeToBend({ nodes = {}, segments = [], selectedNodeId } = {}) {
  return convertSelectedNodeType({ nodes, segments, selectedNodeId, targetType: 'elbow', requiredConnectionCount: 2, command: 'CONVERT_BEND' });
}

export function convertSelectedNodeToTee({ nodes = {}, segments = [], selectedNodeId } = {}) {
  return convertSelectedNodeType({ nodes, segments, selectedNodeId, targetType: 'tee', requiredConnectionCount: 3, command: 'CONVERT_TEE' });
}

export function convertSelectedNodeToOlet({ nodes = {}, segments = [], selectedNodeId } = {}) {
  return convertSelectedNodeType({ nodes, segments, selectedNodeId, targetType: 'olet', minConnectionCount: 2, command: 'CONVERT_OLET' });
}

// The legacy command now previews only. Explicit apply is separate.
export function autoConnectPipes(state = {}) {
  const plan=planAutoConnect(state);
  return {schemaVersion:SKETCH_DRAFTING_COMMAND_SCHEMA_VERSION,ok:plan.ok,command:'AUTO_CONNECT_PREVIEW',nodes:state.nodes,segments:state.segments,plan,
    diagnostics:[diagnostic(plan.ok?'warn':'error','AUTO_CONNECT_PREVIEW',plan.reason,{eligible:plan.pairs.length,rejected:plan.rejected.length}),...plan.rejected.slice(0,100).map(p=>diagnostic('warn',p.reason,p.keep+' / '+p.drop+' · '+p.distanceMm.toFixed(3)+' mm',p))],meta:{mergeCount:0}};
}
export function commitAutoConnect(state,plan,selectedIds){
  const result=applyAutoConnect(plan,state,selectedIds);
  return {schemaVersion:SKETCH_DRAFTING_COMMAND_SCHEMA_VERSION,ok:result.ok,command:'AUTO_CONNECT_PIPES',
    nodes:result.ok?result.nodes:state.nodes,segments:result.ok?result.segments:state.segments,
    diagnostics:[diagnostic(result.ok?'info':'error',result.ok?'AUTO_CONNECT_PIPES':'AUTO_CONNECT_REFUSED',result.ok?'Applied '+result.pairs.length+' reviewed connections.':result.reason,result.ok?{pairs:result.pairs,groupCountBefore:result.groupCountBefore,groupCountAfter:result.groupCountAfter}:{})],
    meta:result.ok?{mergeCount:result.pairs.length,remap:result.remap}:{}};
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

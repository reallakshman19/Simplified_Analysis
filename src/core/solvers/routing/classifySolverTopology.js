import { validateSketchTopology, buildConnectionIndex } from '../../../sketcher/topology/validateSketchTopology.js';
import { classifyTeeMainBranch } from '../../../sketcher/topology/classifyTeeMainBranch.js';
import { connectedNodesById } from '../../geometry/segmentConnectivity.js';

export const SOLVER_TOPOLOGY_SCHEMA_VERSION = 'solver-topology-classification-v1';

export const SOLVER_TOPOLOGY_TYPE = Object.freeze({
  EMPTY: 'EMPTY',
  GC3D_SUPPORTED_ROUTE: 'GC3D_SUPPORTED_ROUTE',
  BRANCH_ROUTE: 'BRANCH_ROUTE',
  UNSUPPORTED_MIXED_TOPOLOGY: 'UNSUPPORTED_MIXED_TOPOLOGY',
  INVALID_TOPOLOGY: 'INVALID_TOPOLOGY',
});

function normalizeNodes(nodesInput) {
  if (!nodesInput) return {};
  if (Array.isArray(nodesInput)) {
    return nodesInput.reduce((acc, n) => { acc[n.id] = n; return acc; }, {});
  }
  return nodesInput;
}

function normalizeSegments(segsInput) {
  if (!Array.isArray(segsInput)) return [];
  return segsInput.map(s => ({
    ...s,
    startNode: s.startNode || s.startNodeId,
    endNode: s.endNode || s.endNodeId,
  }));
}

function isBranchNode(node) {
  const t = String(node.type || '').toLowerCase();
  return t === 'tee' || t === 'branch' || t === 'olet';
}

function isBranchSegment(seg) {
  const t = String(seg.compType || seg.properties?.type || seg.type || '').toUpperCase();
  return t === 'TEE' || t === 'BRANCH' || t === 'OLET';
}

/** Route one connected network with identified fittings, or return the blocking diagnostic. */
export function classifySolverTopology(payload = {}) {
  const nodes = normalizeNodes(payload.nodes);
  const segments = normalizeSegments(payload.segments);

  if (Object.keys(nodes).length === 0 && segments.length === 0) {
    return { schemaVersion: SOLVER_TOPOLOGY_SCHEMA_VERSION, topologyType: SOLVER_TOPOLOGY_TYPE.EMPTY, route: 'NONE', canRunGC3D: false, canRunBranchScreening: false, branchDetails: [], diagnostics: [] };
  }

  const validation = validateSketchTopology(nodes, segments);
  if (!validation.ok) {
    return { schemaVersion: SOLVER_TOPOLOGY_SCHEMA_VERSION, topologyType: SOLVER_TOPOLOGY_TYPE.INVALID_TOPOLOGY, route: 'BLOCKED', canRunGC3D: false, canRunBranchScreening: false, branchDetails: [], diagnostics: validation.issues };
  }

  if (new Set(connectedNodesById(segments).values()).size > 1) {
    const diagnostics = [{ severity: 'error', code: 'DISCONNECTED_RUNS', message: 'Select a single connected pipe run for analysis.' }];
    return { schemaVersion: SOLVER_TOPOLOGY_SCHEMA_VERSION, topologyType: SOLVER_TOPOLOGY_TYPE.INVALID_TOPOLOGY, route: 'BLOCKED', canRunGC3D: false, canRunBranchScreening: false, branchDetails: [], diagnostics };
  }

  const connectionIndex = buildConnectionIndex(segments);
  const branchNodeEntries = Object.entries(nodes).filter(([, n]) => isBranchNode(n));
  const hasBranchSegment = segments.some(isBranchSegment);

  if (branchNodeEntries.length === 0 && !hasBranchSegment) {
    return { schemaVersion: SOLVER_TOPOLOGY_SCHEMA_VERSION, topologyType: SOLVER_TOPOLOGY_TYPE.GC3D_SUPPORTED_ROUTE, route: 'GC3D', canRunGC3D: true, canRunBranchScreening: false, branchDetails: [], diagnostics: [] };
  }

  const branchDetails = branchNodeEntries.map(([nodeId, node]) => {
    const connected = connectionIndex[nodeId] || [];
    const t = String(node.type || '').toLowerCase();
    let mainSegmentIds = [];
    let branchSegmentId = null;
    let colinearityScore = null;
    const pcf=node.rawProperties?.sketcherSourceMeta?.pcfTeeJunction??node.meta?.pcfTeeJunction;

    if (t === 'tee' && connected.length === 3) {
      const classification = classifyTeeMainBranch(nodes, nodeId, connected);
      if (classification.ok&&(!pcf||matchesPcfJunction(pcf,classification,nodes,nodeId))) {
        mainSegmentIds = classification.main.map(s => s.id);
        branchSegmentId = classification.branch?.id || null;
        colinearityScore = classification.colinearityScore;
      }
    } else if(!pcf) {
      mainSegmentIds = connected.slice(0, 2).map(s => s.id);
      branchSegmentId = connected[2]?.id || null;
    }

    return { branchNodeId: nodeId, branchType: node.type, mainSegmentIds, branchSegmentId, colinearityScore, connectionCount: connected.length };
  });

  if (!branchDetails.length || branchDetails.some(({ branchSegmentId }) => !branchSegmentId)) {
    const diagnostics = [{ severity: 'error', code: 'BRANCH_JUNCTION_UNRESOLVED', message: 'Identify the branch junction and its connected run and branch segments before screening.' }];
    return { schemaVersion: SOLVER_TOPOLOGY_SCHEMA_VERSION, topologyType: SOLVER_TOPOLOGY_TYPE.INVALID_TOPOLOGY, route: 'BLOCKED', canRunGC3D: false, canRunBranchScreening: false, branchDetails, diagnostics };
  }

  return { schemaVersion: SOLVER_TOPOLOGY_SCHEMA_VERSION, topologyType: SOLVER_TOPOLOGY_TYPE.BRANCH_ROUTE, route: 'BRANCH_SCREENING', canRunGC3D: false, canRunBranchScreening: true, branchDetails, diagnostics: [] };
}

// A moved PCF port must still describe the same junction; don't silently
// reinterpret a branch as a run just because the edited angles now fit better.
function matchesPcfJunction(source,geometry,nodes,centre){
  if(source.branchSegmentId!==geometry.branch?.id||
    source.runSegmentIds?.length!==2||
    !geometry.main.every(s=>source.runSegmentIds.includes(s.id)))return false;
  const origin=nodes[centre]?.pos;
  if(!origin)return false;
  const vector=s=>{
    const p=nodes[s.startNode===centre?s.endNode:s.startNode]?.pos;
    const v=p?.map((x,i)=>x-origin[i]),n=v&&Math.hypot(...v);
    return n>0?v.map(x=>x/n):null;
  };
  const [a,b,c]=[...geometry.main,geometry.branch].map(vector);
  const dot=(u,v)=>u.reduce((sum,x,i)=>sum+x*v[i],0);
  return Boolean(a&&b&&c&&dot(a,b)<-1+1e-8&&Math.abs(dot(a,c))<1-1e-8);
}

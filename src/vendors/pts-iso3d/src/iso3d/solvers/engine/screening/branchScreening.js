import { UNIT_CONTRACTS } from '../units.js';
import { solveGc3dKernel } from './gc3d.js';

export function solveBranchScreeningKernel(payload = {}) {
  if (payload.geometry) payload = { ...payload.geometry, ...payload, geometry: undefined };
  const nodes = Array.isArray(payload.nodes)
    ? Object.fromEntries(payload.nodes.map((n) => [n.id, { pos: [n.x, n.y, n.z], type: (n.restraint || 'free').toLowerCase() }]))
    : (payload.nodes || {});
  const segments = payload.segments || [];
  const teeIds = new Set(Object.entries(nodes).filter(([, n]) => ['tee', 'branch', 'olet'].includes(String(n.type || '').toLowerCase())).map(([id]) => id));
  for (const s of segments) {
    if (['TEE', 'BRANCH', 'OLET'].includes(String(s.compType || s.type || '').toUpperCase())) {
      teeIds.add(s.startNode ?? s.startNodeId);
      teeIds.add(s.endNode ?? s.endNodeId);
    }
  }

  const core = solveGc3dKernel({ ...payload, segments, includeSIF: true });
  return {
    methodId: 'BRANCH_TOPOLOGY_SCREENING_V1',
    engineeringLevel: 'SCREENING',
    unitSystem: UNIT_CONTRACTS.US_SCREENING,
    status: core.status,
    warnings: core.warnings,
    formulaIds: ['BRANCH_HEADER_DISPLACEMENT', 'B31_3_SIF_TEE_OLET', 'GUIDED_CANTILEVER_F_12EID_OVER_L3'],
    results: { ...core.results, junctionNodeIds: [...teeIds] },
  };
}

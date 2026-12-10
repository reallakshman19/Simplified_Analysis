import { segmentMass, segmentLoadRow, MASS_FORMULAS } from './segmentMass.js';
import { finishSupportLoads } from './supportLoadResult.js';

/**
 * What a background support-load method (Frame (PCD)) shows until its run ends: the segment
 * weights, and every support "running" with no load yet. Status words read the RUNNING code.
 */
export function pendingSupportLoads(model = {}, { methodId, label, verticalAxis = 'Z', error = null } = {}) {
  const supportMap = new Map((model.supports || []).map((s) => [s.nodeId, {
    supportId: s.id, nodeId: s.nodeId, type: s.type, restraint: s.restraint, frictionFactor: s.frictionFactor,
    knownReaction_N: 0, incomplete: true, released: false, pullsDown: false, assignedSegments: [], routeIds: [],
  }]));
  const segmentLoads = (model.segments || []).map((s) => ({ ...segmentLoadRow(s, segmentMass(s)), supportNodeIds: [], reactionShare_N: null, knownReactionShare_N: null, formulaIds: MASS_FORMULAS.map((f) => f.id) }));
  const diagnostics = [error
    ? { severity: 'warn', code: 'SUPPORT_LOAD_BACKGROUND_FAILED', message: `${label} did not finish: ${error}. Run again, or pick another method.`, data: {} }
    : { severity: 'info', code: 'SUPPORT_LOAD_RUNNING', message: `${label} is running; its loads appear when it ends.`, data: {} }];
  return {
    ...finishSupportLoads({ methodId, verticalAxis, assumptions: [], formulas: [...MASS_FORMULAS], segmentLoads, supportMap, diagnostics }),
    pending: !error,
    failed: Boolean(error),
  };
}

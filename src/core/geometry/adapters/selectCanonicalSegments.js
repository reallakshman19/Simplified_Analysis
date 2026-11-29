import { validateCanonicalGeometry } from '../validateCanonicalGeometry.js';

/** Select a model subset by display IDs and retain the restraints at its endpoints. */
export function selectCanonicalSegments(geometry, selectedIds) {
  const ids = new Set(selectedIds || []);
  const segments = (geometry?.segments || []).filter(segment => ids.has(segment.id) || ids.has(segment.sourceComponentUid));
  const nodeIds = new Set(segments.flatMap(segment => [segment.startNodeId, segment.endNodeId]));
  const nodes = (geometry?.nodes || []).filter(node => nodeIds.has(node.id));
  const matched = new Set(segments.flatMap(segment => [segment.id, segment.sourceComponentUid]).filter(Boolean));
  nodes.forEach(node => (node.meta?.supportComponentUids || []).forEach(uid => matched.add(uid)));
  const selected = { ...geometry, nodes, segments, diagnostics: [], summary: { ...geometry?.summary, nodeCount: nodes.length, segmentCount: segments.length } };
  const validation = validateCanonicalGeometry(selected, { requireKnownUnit: true });
  const componentDiagnostics = (geometry?.diagnostics || []).filter(({ data }) => ids.has(data?.componentId) || matched.has(data?.componentId));
  const unmatched = [...ids].filter(id => !matched.has(id));
  selected.valid = validation.ok && segments.length > 0 && !unmatched.length && !componentDiagnostics.some(({ severity }) => severity === 'error');
  selected.diagnostics = [...componentDiagnostics, ...validation.diagnostics];
  if (unmatched.length) selected.diagnostics.push({ severity:'error', code:'DISPLAY_ONLY_SELECTION', message:'Some selections are display-only and cannot enter the calculation model.', data:{unmatched} });
  if (!segments.length) selected.diagnostics.push({ severity:'error', code:'NO_CANONICAL_SELECTION', message:'No selected display component maps to an analysis segment.' });
  return structuredClone(selected);
}

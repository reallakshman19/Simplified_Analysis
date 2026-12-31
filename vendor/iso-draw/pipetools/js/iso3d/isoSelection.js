export function selectedIsoNode(doc) {
  return doc.nodes.find(node => node.id === doc.selectedNodeId);
}

export function selectedIsoSegment(doc) {
  return doc.selectedNodeId ? undefined : doc.segments.find(seg => seg.id === doc.selectedSegmentId);
}

export function isoSupportNode(doc) {
  const id = selectedIsoSegment(doc)?.endNodeId ?? doc.activeNodeId;
  return selectedIsoNode(doc) ?? doc.nodes.find(node => node.id === id);
}

export function normalizeIsoSelection(doc) {
  const selectedNodeId = selectedIsoNode(doc)?.id ?? null;
  const selectedSegmentId = selectedNodeId ? null : doc.segments.find(seg=>seg.id===doc.selectedSegmentId)?.id ?? null;
  if (doc.selectedNodeId === selectedNodeId && doc.selectedSegmentId === selectedSegmentId) return doc;
  return { ...doc, selectedNodeId, selectedSegmentId };
}

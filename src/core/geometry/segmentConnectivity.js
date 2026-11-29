/**
 * Map each endpoint to the set of endpoints it can reach along the supplied segments.
 * Each segment has startNode and endNode IDs. Isolated nodes are outside this edge graph.
 * Each connected component shares one set instance.
 */
export function connectedNodesById(segments) {
  const neighbors = new Map();
  for (const { startNode, endNode } of segments) {
    if (!neighbors.has(startNode)) neighbors.set(startNode, []);
    if (!neighbors.has(endNode)) neighbors.set(endNode, []);
    neighbors.get(startNode).push(endNode);
    neighbors.get(endNode).push(startNode);
  }

  const connected = new Map();
  for (const startNode of neighbors.keys()) {
    if (connected.has(startNode)) continue;
    const component = new Set();
    const pending = [startNode];
    connected.set(startNode, component);
    while (pending.length) {
      const nodeId = pending.pop();
      component.add(nodeId);
      for (const neighbor of neighbors.get(nodeId)) {
        if (connected.has(neighbor)) continue;
        connected.set(neighbor, component);
        pending.push(neighbor);
      }
    }
  }
  return connected;
}

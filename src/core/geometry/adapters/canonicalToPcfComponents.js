const COORDINATE_TO_MM = new Map([['mm', 1], ['m', 1000], ['in', 25.4], ['ft', 304.8]]);

/** Rejoin the connected legs of a complete imported tee into its PCF ports. */
function teeComponent(legs, readPoint) {
  const runStart = legs.find(({ meta }) => meta.startRole === 'run-start' && meta.endRole === 'tee-origin');
  const runEnd = legs.find(({ meta }) => meta.startRole === 'tee-origin' && meta.endRole === 'run-end');
  if (!runStart || !runEnd || runStart.endNodeId !== runEnd.startNodeId) return null;

  const junction = runStart.endNodeId;
  const branchPorts = {};
  for (const leg of legs) {
    const branchNumber = /^branch-([1-3])$/.exec(leg.meta.endRole)?.[1];
    if (leg.startNodeId === junction && branchNumber) {
      branchPorts[`branch${branchNumber}Point`] = readPoint(leg.endNodeId, leg.diameter);
    }
  }
  if (legs.length !== 2 + Object.keys(branchPorts).length || legs.length < 3) return null;

  return {
    id: runStart.sourceComponentUid,
    type: 'TEE',
    points: [readPoint(runStart.startNodeId, runStart.diameter), readPoint(runEnd.endNodeId, runEnd.diameter)],
    centrePoint: readPoint(junction, 0),
    ...branchPorts,
    attributes: { ...runStart.meta.rawPcfAttributes, SOURCE: 'CANONICAL_GEOMETRY_EXPORT' },
    rawLines: [],
  };
}

/**
 * Convert canonical geometry into PCF-like components with explicit tee ports.
 * Output coordinates are in millimeters. Nominal bore values remain DN.
 * This is intentionally conservative: when original parsed components are
 * available, prefer pcfSerializer on those components for higher fidelity.
 * @param {import('../geometryTypes.js').CanonicalGeometry} geometry
 * @returns {Array<Record<string, unknown>>}
 */
export function canonicalToPcfComponents(geometry) {
  const unit = geometry?.unit ?? 'mm';
  const factor = COORDINATE_TO_MM.get(unit);
  if (factor === undefined) throw new RangeError(`Cannot export PCF with unknown canonical coordinate unit "${unit}".`);
  const nodesById = new Map((geometry?.nodes || []).map((node) => [node.id, node]));
  const teeLegsByUid = new Map();
  for (const segment of geometry?.segments || []) {
    const uid = segment.sourceComponentUid;
    if (uid && segment.type === 'TEE' && String(segment.meta?.segmentRole || '').startsWith('tee-')) {
      const legs = teeLegsByUid.get(uid) || [];
      legs.push(segment);
      teeLegsByUid.set(uid, legs);
    }
  }
  const readPoint = (id, bore) => {
    const node = nodesById.get(id);
    return node && { x: node.x * factor, y: node.y * factor, z: node.z * factor, bore };
  };
  const tees = new Map();
  for (const [uid, legs] of teeLegsByUid) {
    const tee = teeComponent(legs, readPoint);
    if (tee) tees.set(uid, tee);
  }
  const emittedTees = new Set();

  return (geometry?.segments || []).flatMap((segment, index) => {
    const uid = segment.sourceComponentUid;
    const tee = tees.get(uid);
    if (tee && segment.type === 'TEE') {
      if (emittedTees.has(uid)) return [];
      emittedTees.add(uid);
      return [tee];
    }

    const start = nodesById.get(segment.startNodeId);
    const end = nodesById.get(segment.endNodeId);
    return [{
      id: segment.sourceComponentUid || `canonical-${index + 1}`,
      type: segment.type || 'PIPE',
      bore: segment.diameter || 0,
      points: [start, end].filter(Boolean).map((node) => ({
        x: node.x * factor,
        y: node.y * factor,
        z: node.z * factor,
        bore: segment.diameter || node.meta?.bore || 0,
      })),
      attributes: {
        MATERIAL: segment.material || '',
        SOURCE: 'CANONICAL_GEOMETRY_EXPORT',
        'SOURCE-SEGMENT': segment.id,
      },
      rawLines: [],
    }];
  });
}

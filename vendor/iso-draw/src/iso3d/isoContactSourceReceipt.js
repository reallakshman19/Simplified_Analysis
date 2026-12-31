const directionRoles = {REST:'rest', GUIDE:'guide', LINESTOP:'stop'};

/** Compare archived source values with the compiled restraint inputs. */
export function isoContactSourceChanges(doc, contacts, compiledNodes = doc?.nodes ?? []) {
  const source = doc?.sourceMap?.graph?.supports ?? [];
  const sourceIds = new Map(source.map(row => [row.id,row]));
  const byComponent = new Map();
  const byNode = new Map();
  const compiledById = new Map(compiledNodes.map(node => [node.id, node]));
  for (const row of source) byComponent.set(row.componentId,
    byComponent.has(row.componentId) ? null : row);
  for (const contact of contacts) {
    if (!byNode.has(contact.nodeId)) byNode.set(contact.nodeId,[]);
    byNode.get(contact.nodeId).push(contact);
  }
  return (doc?.nodes ?? []).flatMap(node => {
    const support = node.meta?.isoSupport;
    if (!support) return [];
    const record = sourceIds.get(support.sourceSupportId) ?? byComponent.get(support.supportLabel);
    const r = record?.restraint;
    if (!r) return [];
    const clearances = compiledById.get(node.id)?.meta?.isoSupport?.clearances ?? support.clearances;
    const changes = [];
    const oneWayRest = r.kind === 'REST' && r.unilateral === true;
    const shoe = r.kind === 'FRICTION_SHOE';
    const bearing = byNode.get(node.id)?.find(c => shoe ? c.id === `${node.id}:shoe` : c.axis === 'z' && c.sign > 0);
    const add = (field, source, mapped) => {
      if (source !== mapped) changes.push({ field, source, mapped });
    };
    if (oneWayRest || shoe || r.kind === 'REST' && bearing?.bilateral) {
      add('frictionCoefficient',r.frictionCoefficient??null,bearing?.frictionCoefficient??null);
      add('bearingGapMm',r.gap??null,bearing?.gapMm??null);
    }
    for (const row of [r,...(r.additionalRestraints??[])]) {
      if (row === r && bearing && oneWayRest) continue;
      const side = clearances?.find(c => c.role === directionRoles[row.kind]);
      if (!side) continue;
      const saved = row.gap ?? null;
      if (saved !== side.neg || (side.pos !== 'free' && saved !== side.pos)) {
        changes.push({field:side.role+'ClearanceMm',source:saved,mapped:{negative:side.neg,positive:side.pos}});
      }
    }
    return changes.length ? [{nodeId:node.id,sourceSupportId:record.id,changes}] : [];
  });
}

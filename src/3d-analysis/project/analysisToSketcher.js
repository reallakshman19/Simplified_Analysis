/**
 * The 3D Calc model as a Sketcher graph ("Edit in Sketcher", owner request 2026-12-11).
 * The reverse of AnalysisStore.importFromSketcher: positions, node and support types, support
 * flags, gap, spring, friction and each piece's section, material and weights go across, so a
 * model sent to the Sketcher and back comes home the same. Pure: no store.
 */
const PROPERTY_KEYS = [
  'dn_mm', 'nps', 'schedule', 'od_mm', 'wall_mm', 'material', 'materialDensity_kg_m3', 'ratingClass',
  'designTemperature_C', 'designPressure_barg', 'fluidDensity_kg_m3', 'insulationThickness_mm',
  'insulationDensity_kg_m3', 'componentWeight_kg', 'componentLength_mm', 'pipe', 'contents', 'insulation',
  'component', 'operating', 'lineClass', 'propertySource', 'masterDbRowId', 'masterDbVersion', 'masterDbProvenance',
];

export function analysisToSketcher(nodes = {}, segments = []) {
  const sketchNodes = {};
  for (const [id, n] of Object.entries(nodes)) {
    sketchNodes[id] = {
      pos: [...n.pos],
      ...(n.rawProperties?.sketcherSourceMeta || n.meta?.uxmlSupportRecords ? {meta:structuredClone(n.rawProperties?.sketcherSourceMeta ?? n.meta)} : {}),
      ...(n.sourceComponentUid?{sourceComponentUid:n.sourceComponentUid}:{}),
      type: n.type || 'free',
      label: n.label || id,
      ...(n.support ? { support: structuredClone(n.support) } : {}),
      supportType: n.supportType || '',
      supportTag: n.supportTag || '',
      restraint: { ...(n.restraint || {}) },
      frictionFactor: n.frictionFactor ?? null,
      // The canonical hop keeps node.properties, not top-level gap/spring; importFromSketcher reads both.
      properties: { ...(n.rawProperties || {}), spring_N_per_mm: n.spring_N_per_mm ?? null, spring_preload_N: n.spring_preload_N ?? null, gap_mm: n.gap_mm ?? null },
    };
  }
  const sketchSegments = segments.map((s) => {
    const properties = { ...structuredClone(s.rawProperties||{}),type: s.compType || s.type || 'PIPE' };
    // Distinguish an explicit 3D Calc edit from legacy catalog rigid metadata.
    if (s.rigid === true) properties.calc3dRigid = true;
    for (const key of PROPERTY_KEYS) if (s[key] != null && s[key] !== '') properties[key] = structuredClone(s[key]);
    // A section edited in 3D Calc lives in od_in / wt_in; carry it as mm so it wins on the way back.
    if (Number.isFinite(s.od_in)) properties.od_mm = s.od_in * 25.4;
    if (Number.isFinite(s.wt_in)) properties.wall_mm = s.wt_in * 25.4;
    if(properties.pipe){properties.pipe={...properties.pipe,...(Number.isFinite(s.od_in)?{od_mm:properties.od_mm}:{}),...(Number.isFinite(s.wt_in)?{wall_mm:properties.wall_mm}:{})};}
    return { id: s.id, startNode: s.startNode, endNode: s.endNode, ...(properties.sourceComponentUid?{sourceComponentUid:properties.sourceComponentUid}:{}), properties };
  });
  return { nodes: sketchNodes, segments: sketchSegments };
}

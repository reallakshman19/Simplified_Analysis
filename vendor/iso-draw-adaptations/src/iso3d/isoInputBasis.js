const basisLabels = {
  catalogue: 'Exact PipeSpec row',
  matchedPipe: 'Matched PipeSpec section',
  rack: 'Section Designer input',
  preliminary: 'Preliminary assumption',
  inherited: 'Inherited section',
  user: 'User entry',
  uxml: 'UXML source',
};

/** Project selected-member values and their source for the inspector and solve receipt. */
export function describeIsoMemberInputs(segment, defaults = {}) {
  const m = segment.meta ?? {};
  const source = m.sourceComponentId ? 'uxml' : null;
  const section = m.sectionBasis ?? source;
  const row = (label, value, unit, basis) => ({
    label, value: value ?? null, unit,
    source: value == null || value === '' ? 'Missing' : basisLabels[basis] ?? 'Source unknown',
  });
  const material = row('Material', m.materialBasis === 'user' || m.materialBasis === 'catalogue' ? segment.material : m.rawMaterial ?? segment.material, '', m.materialBasis ?? (m.rawMaterial ? source : null));
  if (material.value && m.materialBasis === 'user' && m.materialInheritedFromId) material.source = 'Inherited user material from '+m.materialInheritedFromId+' (at creation)';
  const process = (label, key, unit) => m[key] != null || defaults[key] == null
    ? row(label, m[key], unit, m.processBasis ?? source)
    : {label, value:defaults[key], unit, source:'Project default'};
  return [
    row('OD', m.pipe?.od_mm ?? m.od_mm ?? segment.diameter, 'mm', section),
    row('Wall', m.pipe?.wall_mm ?? m.wall_mm ?? segment.thickness, 'mm', section),
    row('Schedule', m.schedule, '', m.sectionBasis === 'preliminary' && m.sourceRackLineId ? 'rack' : section),
    material,
    row('Allowable stress', m.allowableMPa, 'MPa', m.allowableBasis ?? source),
    process('Operating temperature', 'tOperate', '°F'),
    process('Installation temperature', 'tInstall', '°F'),
    process('Fluid density', 'fluidDensityKgM3', 'kg/m³'),
    process('Insulation', 'insulationMm', 'mm'),
    process('Insulation density', 'insulationDensityKgM3', 'kg/m³'),
    process('Corrosion allowance', 'corrosionMm', 'mm'),
    process('Mill tolerance', 'millTolerance', '%'),
  ];
}

export function summarizeIsoInputBasis(geometry, defaults) {
  const groups = new Map();
  for (const s of geometry?.segments ?? []) {
    const m = s.meta ?? {};
    const details = {
      rackLine: m.sourceRackLineId ?? null,
      sourceRow: m.catalogRowId ?? null,
      rackGeometry: m.rackGeometryBasis ?? null,
      inputs: describeIsoMemberInputs(s, defaults),
    };
    const key = JSON.stringify(details);
    if (!groups.has(key)) groups.set(key, {...details, members: []});
    groups.get(key).members.push(s.id);
  }
  return [...groups.values()];
}

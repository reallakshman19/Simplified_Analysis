export function checkIsoWallCoverage(engine, geometry, settings, componentRows) {
  const pipes = geometry.segments.filter(s => s.type === 'PIPE' && !s.meta?.arc && s.meta?.rigid !== true);
  const members = pipes.map(s => {
    const m = s.meta;
    const out = engine.runSolver('straight-pipe-pressure-design', {
      pressureMPa: settings.pressureMPa ?? m.internalMPa,
      odMm: s.diameter,
      nominalWallMm: s.thickness,
      allowableMPa: settings.allowableMPa ?? m.allowableMPa,
      qualityFactor: settings.qualityFactor ?? m.qualityFactor,
      weldStrengthFactor: settings.weldStrengthFactor ?? m.weldStrengthFactor,
      coefficientY: settings.coefficientY ?? m.coefficientY,
      corrosionMm: settings.corrosionMm ?? m.corrosionMm,
      millTolerancePct: settings.millTolerancePct ?? m.millTolerance,
      source: settings.source ?? m.source,
    }, { assets: { componentRows } });
    return { ...out.results, segmentId: s.id, status: out.status };
  });
  const counts = {
    applicable: members.length,
    passed: members.filter(m => m.status === 'PASSED').length,
    failed: members.filter(m => m.status === 'FAILED').length,
  };
  const coverage = { ...counts, unassessed: counts.applicable - counts.passed - counts.failed };
  const status = coverage.failed ? 'FAILED' : !coverage.applicable ? 'NOT_APPLICABLE'
    : coverage.passed === coverage.applicable ? 'PASSED' : members.length === 1 ? members[0].status
    : members.every(m => m.status === 'MISSING_DATA') ? 'MISSING_DATA' : 'PARTIAL';
  const governing = members.reduce((a, b) => !a || (b.utilization ?? -1) > (a.utilization ?? -1) ? b : a, null);
  const warnings = coverage.unassessed ? [`Wall check incomplete on ${coverage.unassessed} of ${coverage.applicable} straight pipes.`] : [];
  return { methodId: 'STRAIGHT_PIPE_PRESSURE_DESIGN', status, warnings,
    results: { ...governing, status, basis: 'Configured member pressures', segmentId: governing?.segmentId ?? null,
      checkedCount: members.length, members, coverage } };
}

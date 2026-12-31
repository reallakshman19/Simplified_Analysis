const finite = value => {
  const raw = value && typeof value === 'object' && !Array.isArray(value) ? value.value : value;
  return (typeof raw === 'number' || (typeof raw === 'string' && raw.trim() !== '')) && Number.isFinite(Number(raw)) ? Number(raw) : null;
};
export function inspectPipeGeometry(row = {}, { boreToleranceMm = 0.100001, massRelativeTolerance = 0.05, massAbsoluteToleranceKgM = 0.05, densityKgM3 = 7850 } = {}) {
  const od = finite(row.odMm ?? row.dimensions?.odMm), wall = finite(row.wallMm ?? row.dimensions?.wallMm), sourceBoreMm = finite(row.idMm ?? row.dimensions?.idMm), sourceMassKgM = finite(row.weightKgPerM ?? row.weights?.weightKgPerM);
  const warnings = [];
  const valid = od > 0 && wall > 0 && 2 * wall < od;
  const derivedBoreMm = valid ? od - 2 * wall : null;
  const derivedMassKgM = valid ? Math.PI * wall * (od - wall) * densityKgM3 * 1e-6 : null;
  if (!valid) warnings.push('OD and wall do not define a positive pipe bore.');
  const boreConflict = valid && sourceBoreMm !== null && Math.abs(sourceBoreMm - derivedBoreMm) > boreToleranceMm;
  if (boreConflict) warnings.push('Source bore differs from OD minus twice wall.');
  if (sourceMassKgM !== null && sourceMassKgM <= 0) warnings.push('Source pipe mass is zero or negative.');
  if (valid && sourceMassKgM !== null && Math.abs(sourceMassKgM - derivedMassKgM) > Math.max(massAbsoluteToleranceKgM, massRelativeTolerance * derivedMassKgM)) warnings.push('Source mass differs from nominal geometric mass screening estimate.');
  return { valid, boreConflict, sourceBoreMm, derivedBoreMm, sourceMassKgM, derivedMassKgM, densityKgM3, warnings };
}

// Source readiness describes the imported record, not its physical usability.
export function projectPipeEngineeringRow(row) {
  const geometry = inspectPipeGeometry(row);
  const sourceDataStatus = row.sourceDataStatus ?? row.dataStatus ?? row.status ?? row.provenance?.dataStatus ?? null;
  const inconsistent = !geometry.valid || geometry.boreConflict || geometry.sourceMassKgM === null || geometry.sourceMassKgM <= 0;
  return { ...row, sourceDataStatus, dataStatus: sourceDataStatus === 'READY' && inconsistent ? 'PARTIAL' : sourceDataStatus ?? 'PARTIAL', engineeringGeometry: geometry };
}

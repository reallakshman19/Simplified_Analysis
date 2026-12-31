export function readIsoCatalogMeasure(row, keys) {
  for (const key of keys) {
    const raw = row[key] ?? row.dimensions?.[key] ?? row.weights?.[key];
    const value = raw && typeof raw === 'object' ? raw.value : raw;
    if (raw?.available === false || raw?.basis === 'UNAVAILABLE') continue;
    if ((typeof value === 'number' || typeof value === 'string' && value.trim()) && Number.isFinite(Number(value)) && Number(value) > 0) return Number(value);
  }
  return null;
}

// Measure along the route, using the selected facing and end condition.
export function isoCatalogInlineLength(row) {
  const face = String(row.facing ?? '').toUpperCase(), end = String(row.endType ?? '').toUpperCase().replace(/[ _-]/g, '');
  const type = String(row.componentType ?? row.componentFamily ?? '').toUpperCase();
  if (type === 'VALVE') {
    const key = face === 'RTJ' ? 'faceToFaceRtjMm' : end === 'BUTTWELD' || end === 'BW' ? 'buttWeldLengthMm' : 'faceToFaceRfMm';
    return readIsoCatalogMeasure(row, [key, 'faceToFaceMm', 'overallLengthMm', 'lengthMm']);
  }
  if (type === 'FLANGE') {
    const subtype = String(row.subtype ?? '').toUpperCase();
    const keys = subtype.includes('BLIND') ? ['blindThicknessMm', 'flangeThicknessMm']
      : ['overallLengthMm', 'lengthThroughHubMm', 'wnLengthMm'];
    return readIsoCatalogMeasure(row, [...keys, 'faceToFaceMm']);
  }
  if (type === 'REDUCER') return readIsoCatalogMeasure(row, ['overallLengthMm', 'faceToFaceMm', 'lengthMm']);
  return null;
}

export function isoCatalogComponentMass(row) {
  const end = String(row.endType ?? '').toUpperCase().replace(/[ _-]/g, '');
  const key = end === 'BUTTWELD' || end === 'BW' ? 'buttWeldKg' : end === 'WAFER' ? 'waferKg' : 'rfRtjKg';
  return readIsoCatalogMeasure(row, [key, 'weightKg']);
}

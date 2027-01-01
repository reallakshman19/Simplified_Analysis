export function segmentVisualRadius(seg, is3D, schematicRadius) {
  const od = Number(
    seg.properties?.pipe?.od_mm ??
      seg.properties?.od_mm ??
      seg.od_mm ??
      seg.properties?.pipeOdMm ??
      seg.pipeOdMm
  );
  const flangeOD = Number(seg.properties?.catalogueRecord?.rawCatalogueRow?.flangeOdMm);
  if (is3D && (seg.properties?.type ?? seg.type) === 'FLANGE' && Number.isFinite(flangeOD) && flangeOD > 0) {
    return flangeOD / 2;
  }
  return is3D && Number.isFinite(od) && od > 0 ? od / 2 : schematicRadius;
}

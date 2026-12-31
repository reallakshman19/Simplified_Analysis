import { projectCatalogIdentity } from '../catalogIdentity.js';
import { projectPipeEngineeringRow } from '../../../src/db/pipeGeometry.js';
import { projectReducerMatrixRow } from '../../../src/db/reducerMatrixDimensions.js';
export function normalizePipeSpecRow(row) {
  row = projectCatalogIdentity(row);
  const componentType = String(row.componentType ?? row.component ?? row.componentFamily ?? row.family ?? '').toUpperCase();
  if (componentType === 'PIPE') row = projectPipeEngineeringRow(row);
  if (componentType === 'REDUCER') row = projectReducerMatrixRow(row);
  const subtype = row.subtype ?? row.valveType ?? row.flangeType ?? row.fittingType
    ?? row.reducerType ?? row.oletType ?? row.supportType ?? row.supportKind ?? row.type ?? null;
  const type = row.valveType ?? row.type ?? subtype ?? componentType ?? row.componentFamily;
  const prov = row.provenance ?? {};
  const importedStatus=row.sourceDataStatus??row.dataStatus??row.status??prov.dataStatus??null;
  const reducerIssue=componentType==='REDUCER'&&(row.reducerType==='UNKNOWN'||Boolean(row.dimensions?.smallEndOdMm?.sourceIssue));
  return {
    ...row,
    componentType,
    subtype,
    valveType: row.valveType ?? row.type ?? subtype ?? null,
    type,
    nps: row.nps == null ? null : String(row.nps),
    classRating: row.classRating == null ? null : String(row.classRating),
    schedule: row.schedule ?? row.largeSchedule ?? row.scheduleOrRating ?? null,
    standard: row.standard ?? prov.standard ?? null,
    source: row.source ?? prov.source ?? null,
    ...(componentType==='REDUCER'?{sourceDataStatus:importedStatus}:{}),
    dataStatus: reducerIssue&&importedStatus==='READY'?'PARTIAL':row.dataStatus ?? row.status ?? prov.dataStatus ?? 'PARTIAL',
    svgKey: row.svgKey ?? deriveSvgKey({ ...row, componentType, type, subtype }),
  };
}

export function normalizeRows(rows = []) {
  return rows.map(normalizePipeSpecRow);
}

export function deriveSvgKey(row) {
  const component = String(row.componentType ?? row.component ?? 'COMPONENT').toUpperCase();
  const type = String(row.valveType ?? row.type ?? row.subtype ?? row.reducerType ?? row.oletType ?? 'GENERIC').toUpperCase();
  const end = String(row.endType ?? row.endConnection ?? 'NA').toUpperCase();
  const facing = String(row.facing ?? 'NA').toUpperCase();
  return [component, type, end, facing].join('_');
}

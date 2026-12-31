import { filterPipeSpecRows, getRowSubtype } from '../pipespecFilters.js';
import { isoCatalogComponentMass, isoCatalogInlineLength, readIsoCatalogMeasure } from '../../../src/iso3d/isoCatalogDimensions.js';
import { currentIsoPlacement, defaultIsoCatalogFilters, isIsoBlindFlange, isoCatalogContext, isoCatalogTarget, isoRowsForContext } from './isoCatalogContext.js';
import { dbFamilyForIsoType } from './isoCatalogLoader.js';

export const humanizeIsoFitting = value => String(value ?? '').replace(/[_-]+/g,' ').toLowerCase()
  .replace(/\b\w/g,letter=>letter.toUpperCase());

export function compactIsoFitting(iso) {
  const draft=currentIsoPlacement(iso);
  if (!draft?.compact) return null;
  const context=isoCatalogContext(iso,isoCatalogTarget(iso)), family=dbFamilyForIsoType(draft.type);
  const ready=iso.catalog.contextKey===context.key && !iso.catalog.loading;
  const rows=ready ? isoRowsForContext(iso.catalog.rows,context) : [];
  const filters=defaultIsoCatalogFilters(context,{},family,rows,iso.catalog.pipeRows);
  delete filters.subtype;
  const {nps,classRating}=filters;
  const matches=nps && classRating ? filterPipeSpecRows(rows,filters) : [];
  const types=[...new Set(matches.map(getRowSubtype).filter(Boolean))];
  const saved=iso.fittingPreferences?.[draft.type]?.placedSubtype;
  const subtype=[draft.compactSubtype,saved,types[0]].find(value=>types.includes(value));
  const variants=matches.filter(row=>getRowSubtype(row)===subtype);
  const row=variants.find(item=>item===draft.row);
  const blind=row && isIsoBlindFlange(row);
  const trim=draft.segmentId ?? draft.result?.pipeId ?? (blind ? context.sizeSource?.id : null);
  const action=blind || draft.kind==='extend' || draft.kind==='valveFlange' && !context.valveFace?.connected.length ? 'Add' : 'Insert';
  const problem=!nps && ready ? 'Set the connected pipe size in Properties.'
    : !classRating ? 'Set a default Class in Settings.'
    : !ready ? 'Loading PipeSpec…'
    : iso.catalog.issues?.length && !rows.length ? 'PipeSpec catalogue unavailable.'
    : !variants.length ? 'No compatible PipeSpec rows.'
    : row && !draft.result?.ok ? draft.result?.error : '';
  return {draft,types,subtype,variants,row,action,trim,nps,classRating,problem};
}

export function compactIsoFittingFacts(row) {
  const length=isIsoBlindFlange(row) ? readIsoCatalogMeasure(row,['flangeThicknessMm','overallLengthMm','faceToFaceMm']) : isoCatalogInlineLength(row);
  const mass=isoCatalogComponentMass(row);
  const endLabels={BUTTWELD:'BW',SOCKETWELD:'SW',THREADED:'Threaded',WAFER:'Wafer',LUG:'Lug'};
  const end=endLabels[String(row.endType).replace(/[^a-z]/gi,'').toUpperCase()] ?? humanizeIsoFitting(row.endType);
  const face=row.facing && row.facing!=='NA' ? row.facing : '';
  const connection=[end==='Flanged' && face ? '' : end,face].filter(Boolean).join(' ');
  return { length,mass,label:[connection,length ? `${length} mm` : 'Length unavailable'].filter(Boolean).join(' · ') };
}

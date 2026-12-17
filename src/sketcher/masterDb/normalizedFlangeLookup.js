// Exact match against existing source-backed vendored PCD normalized rows.
import {weldNeckEnvelope} from './weldNeckEnvelope.js';
export function numericNps(value){
  const text=String(value??'').trim();
  if(!text)return NaN;
  const m=/^(?:(\d+)\s*[+\s-]\s*)?(\d+)\/(\d+)$/.exec(text);
  return m&&Number(m[3])>0?Number(m[1]||0)+Number(m[2])/Number(m[3]):Number(text);
}
export function resolveNormalizedFlange(query,catalog){
  if(!String(query.componentType).startsWith('FLANGE_'))return null;
  const subtype=query.componentType.slice(7),nps=numericNps(query.nps),rating=Number(query.rating),facing=query.facing;
  if(!(nps>0&&rating>0)||!facing)return null;
  const rows=[...(catalog.flanges?.rows||[]),...(catalog.rtjFlanges?.rows||[])];
  const hits=rows.filter(r=>r.dataStatus==='READY'&&r.subtype===subtype&&r.facing===facing&&numericNps(r.nps)===nps&&Number(r.classRating)===rating);
  if(hits.length!==1)return null;
  const r=hits[0],row={id:r.id,componentType:query.componentType,standard:r.standard,nps,dn:r.dn,rating,facing,sourceStatus:r.dataStatus,rawCatalogueRow:r,matchKey:r.id};
  if(r.valueBasis?.flangeThicknessMm==='SOURCE_VALUE'&&r.flangeThicknessMm>0)row.thickness_mm=r.flangeThicknessMm;
  if(r.valueBasis?.weightKg==='SOURCE_VALUE'&&r.weightKg>=0)row.componentWeight_kg=r.weightKg;
  const envelope=weldNeckEnvelope(r);if(envelope)row.weldNeckEnvelope=envelope;
  return {query,row,source:'pipe-component-data: '+r.source+' row '+r.sourceRow};
}

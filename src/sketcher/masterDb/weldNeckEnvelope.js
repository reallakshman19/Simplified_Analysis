// Source-backed external envelope only: no bore, bolt holes or raised-face assumptions.
export function weldNeckEnvelope(row){
  if(row?.subtype!=='WN')return null;
  const keys=['wnLengthMm','flangeThicknessMm','flangeOdMm','hubXMm','weldDiaMm'];
  if(keys.some(k=>row.valueBasis?.[k]!=='SOURCE_VALUE'||!Number.isFinite(row[k])||row[k]<=0))return null;
  const [length,thickness,od,hub,weld]=keys.map(k=>row[k]);
  if(!(length>thickness&&od>=hub&&hub>=weld))return null;
  return {length,thickness,od,hub,weld,profile:[[0,0],[od/2,0],[od/2,thickness],[hub/2,thickness],[weld/2,length],[0,length]]};
}

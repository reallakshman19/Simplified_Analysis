// The index and runtime must resolve identical ordered packs identically.
// Later packs supersede earlier rows; original source packs remain intact.
export function canonicalCatalogRows(rows = []) {
  const byId = new Map();
  for (const row of rows) {
    if (row && typeof row === 'object') byId.set(row.id || Symbol(), row);
  }
  return [...byId.values()];
}

const identityFields=['nps','schedule','classRating','subtype','endType','endConnection','facing','odMm','wallMm','weightKg','weightKgPerM'];
const comparable=v=>v&&typeof v==='object'&&'value' in v?v.value:v;

/** Collapse grade rows that only reference a dimension record already in the lookup. */
export function pipeDimensionRecords(rows, sectionKey) {
  const sources = new Map(rows.filter(row => row.id && !row.dimensionRowId).map(row => [row.id,row]));
  return rows.filter(row => {
    const source = sources.get(row.dimensionRowId);
    return !source || comparable(row.weightKgPerM) != null || sectionKey(row) !== sectionKey(source);
  });
}

function fields(row){
 const out=new Map();
 for(const k of identityFields){const v=comparable(row[k]);if(v!=null&&['number','string','boolean'].includes(typeof v))out.set(k,v);}
 for(const group of ['dimensions','weights'])for(const [k,raw] of Object.entries(row[group]??{})){const v=comparable(raw);if(v!=null&&['number','string','boolean'].includes(typeof v))out.set(group+'.'+k,v);}
 return out;
}
// Preserve documented later-pack precedence, but make disagreeing overlapping engineering fields traceable.
export function catalogIdentityConflicts(rows=[]){
 const seen=new Map(),conflicts=new Map();
 for(const row of rows){
  if(!row?.id)continue;
  const current=fields(row),old=seen.get(row.id);
  if(old){
   const differences=[];
   for(const [key,v] of current){const previous=old.values.get(key);if(previous&&String(previous.value)!==String(v))differences.push({field:key,previous:previous.value,selected:v,previousSource:previous.source,selectedSource:row.source??row.provenance?.source??null});}
   if(differences.length)conflicts.set(row.id,[...(conflicts.get(row.id)??[]),...differences]);
  }
  const values=old?.values??new Map();for(const [key,value] of current)values.set(key,{value,source:row.source??row.provenance?.source??null});seen.set(row.id,{values});
 }
 return [...conflicts].map(([id,differences])=>({id,differences}));
}

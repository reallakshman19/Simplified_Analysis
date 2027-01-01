// Presentation only: structured records and original warning channels stay
// unchanged. A string import warning is an alias of the structured message.
const stable=value=>Array.isArray(value)?value.map(stable):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(k=>[k,stable(value[k])])):value;
export function collectSketchDiagnostics(state){
 const structured=[...(state.lastImportDiagnostics??[]),...(state.lastImportLossContract??[]),...(state.topologyDiagnostics??[])].filter(Boolean);
 const existing=new Set(structured.filter(x=>typeof x.message==='string').map(x=>x.message));
 const aliases=(state.importWarnings??[]).filter(Boolean).flatMap(x=>typeof x==='string'?(existing.has(x)?[]:[{severity:'warn',code:'IMPORT_WARNING',message:x}]):[x]);
 const seen=new Set();
 return [...structured,...aliases].filter(row=>{
  const key=JSON.stringify(stable(row));if(seen.has(key))return false;seen.add(key);return true;
 });
}

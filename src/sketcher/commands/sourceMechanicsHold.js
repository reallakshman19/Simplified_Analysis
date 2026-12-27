// Narrow Sketcher -> Calc source-law gate. A declared type or display glyph
// is not proof that its actual mechanical law was projected.
const finite=v=>typeof v==='number'&&Number.isFinite(v);
export function sourceMechanicsHold(node,records=node.meta?.uxmlSupportRecords){
 const holds=[];
 for(const r of records??[]){
  if(!r.declared||!r.contract)continue;
  for(const row of r.rows??[]){
   const kind=String(row.kind??'').toUpperCase(),id=r.componentId;
   if(kind==='SPRING'){
    const rate=node.spring_N_per_mm??node.properties?.spring_N_per_mm;
    const preload=node.spring_preload_N??node.properties?.spring_preload_N;
    if((node.supportType??node.type)!=='spring'||!finite(rate)||rate<=0||!finite(preload))
     holds.push(id+': declared spring requires explicit positive rate and signed installed preload (including explicitly confirmed zero).');
   }
   if(['GUIDE','LINESTOP'].includes(kind)&&finite(row.gap)&&row.gap>0)
    holds.push(id+': declared '+kind+' clearance '+row.gap+' mm is not represented by the native hard-hold law; separate directional contact review required.');
  }
 }
 return holds;
}

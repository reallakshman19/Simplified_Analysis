import {sourceLawCompleteness,hasExplicitSourceRows} from './sourceLawCompleteness.js';
// Narrow Sketcher -> Calc source-law gate. A declared type or display glyph
// is not proof that its actual mechanical law was projected.
const finite=v=>typeof v==='number'&&Number.isFinite(v);
export function sourceMechanicsHold(node,records=node.meta?.uxmlSupportRecords,context=null){
 const holds=[];
 if(records!=null&&!Array.isArray(records))return ['Invalid source support row collection. Review source mechanics.'];
 for(const r of records??[]){
  if(!r||typeof r!=='object')return ['Invalid source support record. Review source mechanics.'];
  if(!r.declared||!hasExplicitSourceRows(r))continue;
  if(r.rows!=null&&!Array.isArray(r.rows)){holds.push(r.componentId+': invalid source support law rows.');continue;}
  for(const row of r.rows??[]){
   if(!row||typeof row!=='object'){holds.push(r.componentId+': invalid source support law row.');continue;}
   const kind=String(row.kind??'').toUpperCase(),id=r.componentId;
   if(kind==='SPRING'){
    const rate=node.spring_N_per_mm!==undefined?node.spring_N_per_mm:node.properties?.spring_N_per_mm;
    const preload=node.spring_preload_N!==undefined?node.spring_preload_N:node.properties?.spring_preload_N;
    if((node.supportType??node.type)!=='spring'||!finite(rate)||rate<=0||!finite(preload)||preload<0)
     holds.push(id+': declared spring requires explicit positive rate and upward nonnegative installed preload (including explicitly confirmed zero).');
   }
   if(['GUIDE','LINESTOP'].includes(kind)&&finite(row.gap)&&row.gap>0)
    holds.push(id+': declared '+kind+' clearance '+row.gap+' mm is not represented by the native hard-hold law; separate directional contact review required.');
  }
 }
 if(context?.verticalAxis&&!(records??[]).some(r=>r?.rows!=null&&(!Array.isArray(r.rows)||r.rows.some(x=>!x||typeof x!=='object'))))holds.push(...sourceLawCompleteness(node,records,context).map(h=>h.reason));
 return [...new Set(holds)];
}

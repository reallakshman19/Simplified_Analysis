import {catalogRowMatchesMember} from '../props/componentMass.js';
const finite=Number.isFinite,positive=v=>finite(v)&&v>0;
const leafValue=v=>v&&typeof v==='object'?v.value:v;
const sourceField=(r,k)=>{const v=r[k]??r.dimensions?.[k];return v&&typeof v==='object'?v.basis==='SOURCE_VALUE':r.valueBasis?.[k]==='SOURCE_VALUE';};
// Only a documented external flange OD can be substituted from the catalog.
// Valve height, handwheel diameter, nominal bore and fitting length are NOT body OD.
export function buildClearanceBasis(segments,settings={}){
 const rows=new Map();
 for(const row of settings.componentRows??[]){const id=row.id;if(!id)continue;if(rows.has(id))rows.set(id,null);else rows.set(id,row);}
 return Object.fromEntries(segments.map(s=>{
  const m=s.meta??{},type=String(s.type??'').toUpperCase(),explicit=m.envelopeOdMm??m.flangeOdMm;
  let envelopeOdMm=explicit??null,bodySource=explicit!=null?{basis:'DECLARED_COMPONENT_DIMENSION',field:m.envelopeOdMm!=null?'envelopeOdMm':'flangeOdMm',source:m.envelopeSource??m.auxiliarySource?.envelope??null}:null;
  const row=rows.get(m.catalogRowId);
  if(explicit==null&&type==='FLANGE'&&row&&!row.catalogIdentityConflict&&String(row.componentType??row.componentFamily??'').toUpperCase()==='FLANGE'&&catalogRowMatchesMember(s,row)){
   const od=leafValue(row.flangeOdMm??row.dimensions?.flangeOdMm),source=row.source??row.provenance?.source,sourceRow=row.sourceRow??row.sourceRowNumber??row.provenance?.sourceRow;
   if(positive(od)&&sourceField(row,'flangeOdMm')&&typeof source==='string'&&source.trim()&&sourceRow!=null){
    envelopeOdMm=od;bodySource={basis:'EXACT_CATALOG_SOURCE',field:'flangeOdMm',catalogRowId:row.id,source,sourceRow,datasetVersion:row.datasetVersion??null};
   }
  }
  const sectionSource=m.sectionSource??null;
  return [s.id,{odMm:m.pipe?.od_mm??m.od_mm??s.diameter,outletOdMm:type==='REDUCER'?m.outletOdMm??null:null,insulationMm:m.insulationMm??settings.insulationMm??0,envelopeOdMm,arc:m.arc??null,source:{body:bodySource,section:sectionSource,insulationBasis:m.insulationMm!=null?'RESOLVED_MEMBER':settings.insulationMm!=null?'CASE_SETTINGS':'UNSPECIFIED_ZERO_SCREEN'}}];
 }));
}

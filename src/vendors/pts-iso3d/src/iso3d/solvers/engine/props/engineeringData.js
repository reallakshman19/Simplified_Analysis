// Source registry for exact product-form records. Values are user/source supplied, not certified.
import {MATERIAL_MODULUS,MATERIAL_EXPANSION} from './materialCurves.js';
export const ENGINEERING_DATA_SCHEMA='engineering-material-data/v1';
export const PROPERTY_UNITS=Object.freeze({elasticModulus:'MPa',shearModulus:'MPa',poisson:'1',density:'kg/m3',expansion:'strain',yieldStrength:'MPa',ultimateStrength:'MPa',basicAllowable:'MPa'});
const text=v=>typeof v==='string'&&v.trim().length>0,finite=Number.isFinite;
// This is a declared source filter, not an authentication of a code table.
export function asmeMaterialSelections(data){
 const sources=new Map((data?.sources??[]).map(s=>[s.id,s]));
 const asme=s=>s&&s.accessBasis!=='REPOSITORY_UNRECONCILED'&&text(s.edition)&&text(s.reference)&&(/^ASME\s+(?:B31(?:\.\d+|J)|BPVC|Section\s+II|SA[-\s]?\d+|SB[-\s]?\d+)/i.test(s.title??'')||(s.authority==='ASME'&&text(s.standard)&&/^ASME\s+/i.test(s.standard)));
 return (data?.materials??[]).filter(m=>!m.manufacturer&&m.properties&&Object.keys(m.properties).length>0&&Object.values(m.properties).every(p=>text(p?.locator)&&asme(sources.get(p.sourceId))));
}
export function repositoryInventory(){
 const tables=[['modulus',MATERIAL_MODULUS,'million psi'],['expansion',MATERIAL_EXPANSION,'in/100 ft']].map(([property,table,unit])=>{
  const rows=Object.entries(table.values).map(([label,values])=>({label,property,unit,temperaturesF:table.temperatures,values,numeric:values.filter(finite).length,nulls:values.filter(v=>v===null).length,basis:'REPOSITORY_SCREENING_UNRECONCILED',source:'src/engine/props/materialCurves.js',edition:null}));
  return {property,rows,cellCount:rows.reduce((n,r)=>n+r.values.length,0),numeric:rows.reduce((n,r)=>n+r.numeric,0),nulls:rows.reduce((n,r)=>n+r.nulls,0),noNumericRows:rows.filter(r=>!r.numeric).length};
 });
 return {tables,rowCount:tables.reduce((n,t)=>n+t.rows.length,0),cellCount:tables.reduce((n,t)=>n+t.cellCount,0),numeric:tables.reduce((n,t)=>n+t.numeric,0),nulls:tables.reduce((n,t)=>n+t.nulls,0)};
}
function applicabilityIssues(a){
 if(a==null)return [];
 if(typeof a!=='object'||Array.isArray(a))return ['Invalid material applicability'];
 const issues=[];
 if(a.memberTypes!=null&&(!Array.isArray(a.memberTypes)||!a.memberTypes.length||!a.memberTypes.every(text)))issues.push('Invalid member types');
 for(const k of ['minOdMm','maxOdMm'])if(a[k]!=null&&(!finite(a[k])||a[k]<=0))issues.push('Invalid '+k);
 if(a.minOdMm!=null&&a.maxOdMm!=null&&a.minOdMm>a.maxOdMm)issues.push('Invalid OD range');
 if(a.wallRangeMm!=null&&(!Array.isArray(a.wallRangeMm)||a.wallRangeMm.length!==2||!a.wallRangeMm.every(finite)||a.wallRangeMm[0]<0||a.wallRangeMm[1]<a.wallRangeMm[0]))issues.push('Invalid applicability wall range');
 return issues;
}
const validValue=(name,v)=>v===null||finite(v)&&(name==='expansion'||name==='poisson'&&v>-1&&v<.5||name!=='poisson'&&v>0);
function propertyIssues(p,name,sources){
 const issues=[];
 if(!p||typeof p!=='object')return ['Property must be an object'];
 if(!Object.hasOwn(PROPERTY_UNITS,name)||p.unit!==PROPERTY_UNITS[name])issues.push('Unsupported property or unit: '+name);
 if(!sources.has(p.sourceId)||!text(p.locator))issues.push('Property source and locator required');
 if(name==='basicAllowable'&&!text(p.codeEdition))issues.push('Basic allowable requires code edition');
 if(name==='expansion'&&!finite(p.referenceTemperatureF))issues.push('Expansion requires explicit reference temperature');
 if(p.wallRangeMm!=null&&(!Array.isArray(p.wallRangeMm)||p.wallRangeMm.length!==2||!p.wallRangeMm.every(finite)||p.wallRangeMm[0]<0||p.wallRangeMm[0]>p.wallRangeMm[1]))issues.push('Invalid wall range');
 if(Object.hasOwn(p,'nominalDensityKgM3')){if(name!=='density'||!finite(p.nominalDensityKgM3)||p.nominalDensityKgM3<=0||p.points!=null)issues.push('Nominal reference density must be a positive density scalar, not a temperature curve');return issues;}
 const points=p.points;
 if(!Array.isArray(points)||points.length<1||!points.every((x,i)=>Array.isArray(x)&&x.length===2&&finite(x[0])&&validValue(name,x[1])&&(i===0||x[0]>points[i-1][0])))issues.push('Expected ordered [temperature °F, value or null] pairs with physically valid values');
 return issues;
}
export function validateEngineeringData(data){
 const issues=[],sources=new Map(),ids=new Set();
 if(data?.schema!==ENGINEERING_DATA_SCHEMA||!text(data?.revision))issues.push('Schema and revision required');
 if(!Array.isArray(data?.sources)||!Array.isArray(data?.materials))return [...issues,'Sources and materials must be arrays'];
 for(const s of data.sources){if(!text(s?.id)||sources.has(s.id)||!text(s.title)||!text(s.edition)||!text(s.reference)||!['USER_AUTHORIZED','PUBLIC_SOURCE','REPOSITORY_UNRECONCILED'].includes(s.accessBasis)){issues.push('Invalid or duplicate source '+String(s?.id));continue;}sources.set(s.id,s);}
 for(const m of data.materials){
  if(!text(m?.id)||ids.has(m.id)||!text(m.specification)||!text(m.grade)||!text(m.productForm)||!text(m.condition)||!text(m.specificationEdition)){issues.push('Incomplete or duplicate exact identity '+String(m?.id));continue;}ids.add(m.id);
  for(const issue of applicabilityIssues(m.applicability))issues.push(m.id+': '+issue);
  if(!m.properties||typeof m.properties!=='object'||Array.isArray(m.properties)){issues.push(m.id+': properties object required');continue;}
  for(const [name,p] of Object.entries(m.properties))for(const issue of propertyIssues(p,name,sources))issues.push(m.id+' / '+name+': '+issue);
 }
 return issues;
}
export function readEngineeringData(textValue){
 const data=JSON.parse(textValue),issues=validateEngineeringData(data);
 return {data,issues};
}
export function interpolateSourcePoints(points,t){
 if(!finite(t)||!Array.isArray(points))return null;
 for(let i=0;i<points.length;i++){const [x,y]=points[i];if(t===x)return finite(y)?y:null;const next=points[i+1];if(next&&t>x&&t<next[0])return finite(y)&&finite(next[1])?y+(t-x)*(next[1]-y)/(next[0]-x):null;}
 return null;
}
export function materialSourceRecord(data,id){
 if(data?.schema!==ENGINEERING_DATA_SCHEMA||!text(data?.revision)||!Array.isArray(data.materials)||!Array.isArray(data.sources))return null;
 const matches=data.materials.filter(m=>m?.id===id);
 if(matches.length!==1)return null;
 const m=matches[0];
 return ['id','specification','grade','productForm','condition','specificationEdition'].every(k=>text(m[k]))?m:null;
}
export function resolveSourceProperty(data,id,name,temperatureF,wallMm,memberContext){
 const m=materialSourceRecord(data,id),p=m?.properties?.[name];if(!p)return null;
 if(applicabilityIssues(m.applicability).length)return null;
 if(memberContext&&m.applicability){const a=m.applicability;if(a.memberTypes&&!a.memberTypes.includes(String(memberContext.type??'').toUpperCase()))return null;if(a.maxOdMm!=null&&(!finite(memberContext.odMm)||memberContext.odMm>a.maxOdMm))return null;if(a.minOdMm!=null&&(!finite(memberContext.odMm)||memberContext.odMm<a.minOdMm))return null;if(a.wallRangeMm&&(!finite(wallMm)||wallMm<a.wallRangeMm[0]||wallMm>a.wallRangeMm[1]))return null;}
 const sources=new Map();for(const s of data.sources){if(!text(s?.id)||sources.has(s.id)||!text(s.title)||!text(s.edition)||!text(s.reference)||!['USER_AUTHORIZED','PUBLIC_SOURCE','REPOSITORY_UNRECONCILED'].includes(s.accessBasis))return null;sources.set(s.id,s);}
 if(propertyIssues(p,name,sources).length)return null;
 if(p.wallRangeMm&&(!finite(wallMm)||wallMm<p.wallRangeMm[0]||wallMm>p.wallRangeMm[1]))return null;
 const nominal=Object.hasOwn(p,'nominalDensityKgM3'),value=nominal?p.nominalDensityKgM3:interpolateSourcePoints(p.points,temperatureF);if(value===null)return null;
 return {value,unit:p.unit,temperatureF:nominal?null:temperatureF,materialId:m.id,specification:m.specification,specificationEdition:m.specificationEdition,grade:m.grade,productForm:m.productForm,condition:m.condition,registryRevision:data.revision,source:{...sources.get(p.sourceId),locator:p.locator},basis:nominal?'DECLARED_NOMINAL_DENSITY':'DECLARED_EXACT_SOURCE',...(p.valueBasis?{valueBasis:p.valueBasis}:{}),...(name==='expansion'?{referenceTemperatureF:p.referenceTemperatureF}:{}),...(name==='basicAllowable'?{codeEdition:p.codeEdition}:{})};
}
export function memberSourceProperty(seg,settings,name,t){
 const m=seg.meta??{},material=seg.material||settings.defaultMaterial,temperature=t??settings.caseOperateF??settings.tOperateOverrideF??m.tOperate??settings.tOperate;
 const wall=m.pipe?.wall_mm??m.wall_mm??seg.thickness;
 return resolveSourceProperty(settings.engineeringData,material,name,temperature,wall,{type:seg.type,odMm:m.pipe?.od_mm??m.od_mm??seg.diameter});
}

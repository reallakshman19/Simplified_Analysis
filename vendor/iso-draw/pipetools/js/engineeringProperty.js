// Canonical interpretation of a stored engineering property. Never synthesizes values.
const labels={
 outletDimensionAMm:'A outlet (source)',inletDimensionBMm:'B inlet (source)',sourceDimensionCMm:'C (source)',sourceClearanceMm:'Clear (source)',
 shortPatternRfMm:'Short pattern RF F2F',shortPatternRtjMm:'Short pattern RTJ F2F',shortPatternBwMm:'Short pattern BW length',
 sourceThreadLength1Mm:'Source thread length column 3',sourceThreadLength2Mm:'Source thread length column 4',sourceThreadLength3Mm:'Source thread length column 5',
 faceToFaceMm:'F2F',faceToFaceRfMm:'F2F RF',faceToFaceRtjMm:'F2F RTJ',
 buttWeldLengthMm:'BW length',buttWeldShortMm:'BW short',rtjAddLengthMm:'RTJ add',
 rfRtjKg:'RF/RTJ weight',buttWeldKg:'BW weight',waferKg:'Wafer wt',
 weightKg:'Weight',weightKgPerM:'Weight / m',weightWithWaterKgPerM:'Water-filled weight / m',
 emptyPipeKgPerM:'Weight / m',pipeKgPerM:'Weight / m',kgPerM:'Weight / m',
 smallEndOdMm:'Small OD',largeEndOdMm:'Large OD',ringNo:'Ring no.',
 boltSizeUnc:'Bolt size UNC',boltDiaUnc:'Bolt dia UNC',boltCount:'Bolt count',
 boltDiaMm:'Bolt dia',boltLengthMm:'Bolt length',boltSizeMetric:'Bolt size metric',momentOfInertiaSource:'Moment of inertia (source)',
 pitchDiaMm:'Pitch dia',odMm:'OD',outerDiaMm:'OD',flangeOdMm:'OD',innerDiaMm:'ID',idMm:'ID',
 };
export const readPropertyPath=(row,path)=>String(path).split('.').reduce((o,k)=>o?.[k],row);
export const unwrapProperty=raw=>raw&&typeof raw==='object'&&Object.hasOwn(raw,'value')?raw.value:raw;
export function propertyUnit(key,raw,category) {
 if(raw?.unit)return raw.unit;
 if(/Unc$/i.test(key))return 'in';
 if(key==='boltCount')return 'bolts';
 if(/KgPerM$/i.test(key)||key==='kgPerM')return 'kg/m';
 if(/Kg$/i.test(key)||key==='kg')return 'kg';
 if(/Mm$/i.test(key))return 'mm';
 if(/Deg$/i.test(key))return 'deg';
 // A source inertia with no unit remains unitless, not an inferred cm4 value.
 return category==='weight'&&key==='weight'?'kg':'';
}
export function propertyLabel(key) {
 return labels[key]||key.replace(/(?:KgPerM|Kg|Mm|Deg)$/i,'').replace(/([a-z0-9])([A-Z])/g,'$1 $2').replace(/^./,x=>x.toUpperCase());
}
export function propertyCategory(path) {
 const key=String(path).split('.').at(-1);
 return path.startsWith('weights.')||/Kg(?:PerM)?$/i.test(key)||['kg','kgPerM'].includes(key)?'weight':'dimension';
}
export function propertyApplicability(row,key) {
 const family=String(row.componentType??row.component??row.componentFamily??'').toUpperCase();
 if(family!=='VALVE')return 'COMMON';
 if(['shortPatternRfMm','shortPatternRtjMm','shortPatternBwMm'].includes(key))return 'ALTERNATIVE';
 const end=String(row.endType??row.endConnection??'').toUpperCase().replace(/[\s_-]/g,'');
 const facing=String(row.facing??'').toUpperCase();
 let matches;
 if(['faceToFaceRfMm'].includes(key))matches=end==='FLANGED'&&facing==='RF';
 else if(['faceToFaceRtjMm','rtjAddLengthMm'].includes(key))matches=end==='FLANGED'&&facing==='RTJ';
 else if(['buttWeldLengthMm','buttWeldShortMm','buttWeldKg'].includes(key))matches=['BW','BUTTWELD'].includes(end);
 else if(key==='rfRtjKg')matches=end==='FLANGED'&&['RF','RTJ'].includes(facing);
 else if(key==='waferKg')matches=['WAFER','LUG'].includes(end);
 else return 'COMMON';
 return matches?'ACTIVE':'ALTERNATIVE';
}
export function makePropertyFact(row,path,options={}) {
 const raw=readPropertyPath(row,path);
 if(raw===undefined)return null;
 const key=path.split('.').at(-1), value=unwrapProperty(raw);
 if(value!=null&&!['string','number','boolean'].includes(typeof value))return null;
 const available=value!=null&&value!==''&&!(typeof value==='number'&&!Number.isFinite(value));
 const category=options.category??propertyCategory(path);
 const sourceRowNumber=raw&&typeof raw==='object'&&Object.hasOwn(raw,'sourceRowNumber')?raw.sourceRowNumber:
  row.sourceRowNumber??row.sourceRow??row.provenance?.sourceRowNumber??row.provenance?.sourceRow??null;
 const unit=raw?.unit??options.unit??propertyUnit(key,raw,category);
 const label=options.label??propertyLabel(key);
 const basis=raw?.basis??raw?.valueBasis??row.valueBasis?.[path]??row.valueBasis?.[key]??'';
 const displayValue=available&&typeof value==='number'?Math.round((value+Number.EPSILON*Math.sign(value))*1000)/1000:value;
 return {path,label,value:available?displayValue:null,rawValue:available?value:null,available,unit,category,
  applicability:propertyApplicability(row,key),basis,source:raw?.source??row.source??row.provenance?.source??null,
  sourceColumn:raw?.sourceColumn??'',sourceColumnNumber:raw?.sourceColumnNumber??null,sourceRowNumber,sourceCell:raw?.sourceCell??null,sourceIssue:raw?.sourceIssue??null};
}
// Presentation alias only: raw catalog provenance and exported records are untouched.
export function displaySourceText(value) {
 return String(value??'').replace(/docs[\\/]pipedata[\\/]database[\\/]/gi,'Source catalog/').replace(/pipedata[- ]?pro\d*(?:\.\d+)?/gi,'Source catalog').replace(/pipedata/gi,'catalog');
}
export function propertyTitle(fact) {
 return displaySourceText([fact.path,fact.basis,fact.applicability==='ALTERNATIVE'?'Alternative construction':'',displaySourceText(fact.source),
  fact.sourceRowNumber!=null?(/\.csv$/i.test(fact.source??'')?'CSV row ':'Source row ')+fact.sourceRowNumber:'',fact.sourceColumn,fact.sourceCell,fact.sourceIssue].filter(Boolean).join(' · '));
}

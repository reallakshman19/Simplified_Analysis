/** Exact material identity lookup and conversion for the isolated ISO material library. */
export const ISO_MATERIAL_CODES = Object.freeze(['0','1','3','4','5','8','10','12','13','24','29','32','33','37','38','39','40','43','44','50','52','53','54']);
export const ISO_MATERIAL_REVISION = '933ea2d95cd03e6a7f6ad4e3854e2a787e5d542953b37aa0373868683089f77e';
export const ISO_DEFAULT_MATERIAL_CODE = '3';
export const ISO_MATERIAL_SCHEMA = 'iso-material-library/v1';
const finite = Number.isFinite;
const cToF = c=>Math.round((c*1.8+32)*1e8)/1e8;
const nameKey = value => String(value??'').toUpperCase().trim()
  .replace(/^ASTM\s+/,'').replace(/\b(?:GRADE|GR)\.?\s*/g,'').replace(/[^A-Z0-9]/g,'');
const materialNumber = value=>/^\d+$/.test(String(value??'').trim())?Number(value):null;
export const isoMaterialCode = (seg,defaultCode=ISO_DEFAULT_MATERIAL_CODE) => {
  const code=String(seg.meta?.materialCode??defaultCode??ISO_DEFAULT_MATERIAL_CODE).trim();
  return /^(?:ASME\s*)?B31\.3$/i.test(code)?'3':code;
};
export const isoHasDeclaredMaterial = seg=>Boolean(seg.meta?.materialNumber!=null||seg.material&&!['Carbon Steel','Austenitic Stainless Steel 18 Cr 8 Ni'].includes(seg.material));

export function validateIsoMaterialPack(pack,code) {
  if (pack?.schema!==ISO_MATERIAL_SCHEMA || pack.revision!==ISO_MATERIAL_REVISION ||
      pack.code!==code || !Array.isArray(pack.materials)) throw Error('Material library revision/schema mismatch.');
  return pack;
}

// The choice carries the code, number and name through either editor and their drafts.
export const isoMaterialChoice = (row,code) => row.name+' · C2MAT '+code+'/#'+row.number;
const choicePattern = /^(.*) · C2MAT (\d+)\/#(\d+)$/;
export function isoMaterialEdit(seg,value) {
  const input=String(value??'').trim();
  const choice=choicePattern.exec(input);
  const material=(choice?.[1]??input)||null;
  const meta={...seg.meta,materialBasis:'user'};
  delete meta.rawMaterial;
  delete meta.materialInheritedFromId;
  delete meta.materialNumber;
  if (choice) {
    meta.materialCode=choice[2];
    meta.materialNumber=choice[3];
  }
  return {...seg,material,meta};
}
export function isoMaterialIdentity(seg) {
  return [seg.material??null,seg.meta?.materialNumber??null,seg.meta?.materialCode??null];
}

const indices = new WeakMap();
function index(pack) {
  if (indices.has(pack)) return indices.get(pack);
  const names=new Map(),numbers=new Map();
  for (const row of pack.materials) {
    const add=(map,key)=>{const list=map.get(key)??[];list.push(row);map.set(key,list);};
    add(names,nameKey(row.name));add(numbers,row.number);
  }
  const result={names,numbers};indices.set(pack,result);return result;
}
function distinct(rows) {
  return rows.filter((row,i)=>!rows.slice(0,i).some(other=>{
    const {ordinal:a,...x}=row,{ordinal:b,...y}=other;
    return JSON.stringify(x)===JSON.stringify(y);
  }));
}
export function matchIsoMaterial(pack,seg) {
  if (!pack || !isoHasDeclaredMaterial(seg)) return {status:'UNAVAILABLE'};
  const raw=String(seg.material??seg.meta?.rawMaterial??'').trim();
  const number=materialNumber(seg.meta?.materialNumber??raw);
  if (materialNumber(raw)!==null && number!==materialNumber(raw)) return {status:'UNMATCHED'};
  const key=materialNumber(raw)!==null || (number!==null && ['Carbon Steel','Austenitic Stainless Steel 18 Cr 8 Ni'].includes(raw) && !seg.meta?.rawMaterial)?'':nameKey(raw);
  const idx=index(pack);
  const byNumber=number==null?null:idx.numbers.get(number)??[];
  const byName=key?idx.names.get(key)??[]:null;
  // Never silently use a number/name pair that disagrees.
  const candidates=distinct(byNumber&&byName?byNumber.filter(row=>byName.includes(row)):byNumber??byName??[]);
  if (candidates.length!==1) return {status:candidates.length?'AMBIGUOUS':'UNMATCHED'};
  return {status:'MAPPED',record:candidates[0],code:pack.code};
}

const convertedRecords=new WeakMap();
export function isoMaterialRecord(match) {
  const {record:r,code}=match;
  if(convertedRecords.has(r))return convertedRecords.get(r);
  const id=`ISO-MAT:${code}:${r.number}:${r.ordinal}`;
  const locator=`Code ${code}, material ${r.number} (${r.name}), record ${r.ordinal}`;
  const sourceId='iso-material-export-v1',props={};
  const points=(name,unit,column,convert=v=>v,extra={})=>{
    const values=r.rows.map(row=>[cToF(row[0]),row[column]==null?null:convert(row[column],row[0])]);
    if(values.some(([,v])=>v!==null))props[name]={unit,sourceId,locator,points:values,...extra};
  };
  points('elasticModulus','MPa',3);
  points('yieldStrength','MPa',4);
  points('ultimateStrength','MPa',5);
  points('basicAllowable','MPa',2,v=>v,{codeEdition:`Source code ${code} · edition unspecified`});
  // Source labels coefficients per °C; use a declared secant coefficient basis at 21°C.
  // Data edition/reference remain unverified, so mapped allowables are always provisional.
  points('expansion','strain',1,(alpha,c)=>alpha*(c-21),{referenceTemperatureF:cToF(21),valueBasis:'ASSUMED_MEAN_COEFFICIENT_21C'});
  if (r.densityKgM3>0) props.density={unit:'kg/m3',sourceId,locator,nominalDensityKgM3:r.densityKgM3};
  if (finite(r.poisson)&&r.poisson>-1&&r.poisson<.5) props.poisson={unit:'1',sourceId,locator,
    points:[[cToF(r.rows[0][0]),r.poisson],[cToF(r.rows.at(-1)[0]),r.poisson]].filter((p,i,a)=>i===0||p[0]>a[0][0])};
  const record={id,specification:r.name,grade:r.name,productForm:'Not identified in source',condition:'Not identified in source',
    specificationEdition:'Not identified in source',sourceMaterialNumber:r.number,sourcePipingCode:code,sourceOrdinal:r.ordinal,
    sourceExpansionCoefficientPerC:r.rows.map(row=>[cToF(row[0]),row[1]]), properties:props};
  convertedRecords.set(r,record);return record;
}
const source = {id:'iso-material-export-v1',title:'Authorized material library',edition:'Source export; code editions unspecified',
  reference:'Provided material export · numeric code and material record · SHA256 '+ISO_MATERIAL_REVISION,
  accessBasis:'USER_AUTHORIZED',provisional:true};

export function isoMaterialInputs(doc,packs,defaultCode) {
  const custom=doc.caseInputs?.registry;
  const ids=new Set((custom?.materials??[]).map(row=>row.id)), materials=new Map(),assignments={},issues={};
  for (const seg of doc.segments??[]) {
    if (!isoHasDeclaredMaterial(seg) || ids.has(seg.material) || (seg.meta?.scMaterialId && seg.meta.scMaterialBasis===seg.material && ids.has(seg.meta.scMaterialId))) continue;
    const code=isoMaterialCode(seg,defaultCode),match=matchIsoMaterial(packs?.[code],seg);
    if (match.status!=='MAPPED') {
      issues[seg.id]=`Material ${seg.material??seg.meta?.materialNumber} · code ${code}: ${match.status.toLowerCase()}; no automatic allowable assigned.`;
      continue;
    }
    const record=isoMaterialRecord(match);
    materials.set(record.id,record);
    assignments[seg.id]=record.id;
  }
  return {assignments,issues,registry:materials.size?{schema:'engineering-material-data/v1',
    revision:`ISO-material-${ISO_MATERIAL_REVISION}`,sources:[source],materials:[...materials.values()]}:null};
}

export function mergeIsoMaterialRegistry(custom,bundled) {
  if (!bundled) return custom;
  if (!custom) return bundled;
  const ids=new Set(custom.materials.map(m=>m.id)),sourceIds=new Set(custom.sources.map(s=>s.id));
  return {...custom,revision:custom.revision+' + '+bundled.revision,
    sources:[...custom.sources,...bundled.sources.filter(s=>!sourceIds.has(s.id))],
    materials:[...custom.materials,...bundled.materials.filter(m=>!ids.has(m.id))]};
}

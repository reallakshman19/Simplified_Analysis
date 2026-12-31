import { PSI_TO_MPA } from '../units.js';
import { MATERIAL_MODULUS,MATERIAL_EXPANSION } from './materialCurves.js';
import {resolveSourceProperty,materialSourceRecord} from './engineeringData.js';
import { STAINLESS_PIPE_GRADES } from './stainlessPipeGrades.js';

export const B313_EXPANSION_IN_PER_100FT = Object.freeze({
  'Carbon Steel': [[-20, -0.70], [70, 0.0], [100, 0.23], [150, 0.61], [200, 0.99], [250, 1.40], [300, 1.82], [350, 2.26], [400, 2.70], [450, 3.16], [500, 3.62], [550, 4.11], [600, 4.60], [650, 5.11], [700, 5.63], [750, 6.16], [800, 6.70]],
  'Austenitic Stainless Steel 18 Cr 8 Ni': [[-20, -0.98], [70, 0.0], [100, 0.34], [150, 0.90], [200, 1.46], [250, 2.03], [300, 2.61], [350, 3.20], [400, 3.80], [450, 4.41], [500, 5.01], [550, 5.62], [600, 6.24], [650, 6.87], [700, 7.50], [750, 8.15], [800, 8.80]],
});

export const B313_MODULUS_PSI = Object.freeze({
  'Carbon Steel': [[-20, 29.5e6], [70, 29.5e6], [200, 28.8e6], [300, 28.3e6], [400, 27.7e6], [500, 27.3e6], [600, 26.7e6], [700, 25.5e6], [800, 24.2e6]],
  'Austenitic Stainless Steel 18 Cr 8 Ni': [[-20, 28.3e6], [70, 28.3e6], [200, 27.6e6], [300, 27.0e6], [400, 26.5e6], [500, 25.8e6], [600, 25.3e6], [700, 24.8e6], [800, 24.1e6]],
});

export const B313_AMBIENT_EXPANSION_IN_PER_100FT = 0.00;
export const B313_AMBIENT_TEMP_F = 70;

const finite = v => typeof v === 'number' ? (Number.isFinite(v) ? v : null) : typeof v === 'string' && v.trim() && Number.isFinite(Number(v)) ? Number(v) : null;

// Exact repository table labels; preserve null cells and do not infer grade.
const expansionKeys=new Map([
 ['Carbon steels, C ≤ 0.3%','Carbon Steel Carbon-Moly-Low-Chrome (Through 3Cr-Mo)'],['Carbon steels, C > 0.3%','Carbon Steel Carbon-Moly-Low-Chrome (Through 3Cr-Mo)'],['Carbon-moly steels','Carbon Steel Carbon-Moly-Low-Chrome (Through 3Cr-Mo)'],['Cr-Mo steels, ½%-2%','Carbon Steel Carbon-Moly-Low-Chrome (Through 3Cr-Mo)'],['Cr-Mo steels, 2¼%-3%','Carbon Steel Carbon-Moly-Low-Chrome (Through 3Cr-Mo)'],['Cr-Mo steels, 5%-9%','5Cr-Mo Through 9Cr-Mo'],['Austenitic steels (TP304, 310, 316, 321, 347)','Austenitic Stainless Steels 18Cr-8Ni'],['Chromium steels, Cr12%, 17%, 27%','12Cr,  17Cr,  27Cr'],['36% Ni steel (Invar)','Invar 36Ni'],['Gray cast iron','Gray Cast Iron'],['70Cu-30Ni (C71500)','70Cu-30Ni'],['Alloy 400 N04400','UNS N04400 67Ni-30Cu'],['Alloy N10675','UNS N10675'],['Alloy N06035','UNS N06035 Series Ni-Cr-Mo'],['Grades 1, 2, 3, and 7','Titanium Gr. 1,2,3,7, 11,12,16,17'],['Copper (C11000)','Copper and Copper Alloys']
]);
// Table-key compatibility for the existing Main Pipe Span and engineering callers.
// Explicit aliases only: never infer an exact alloy from an unknown designation.
const repositoryAliases=new Map([
 ['carbon steel','Carbon steels, C ≤ 0.3%'],['cs','Carbon steels, C ≤ 0.3%'],['a106','Carbon steels, C ≤ 0.3%'],['a53','Carbon steels, C ≤ 0.3%'],['carbon steels, c <= 0.30%','Carbon steels, C ≤ 0.3%'],
 ...['austenitic stainless steel 18 cr 8 ni','austenitic stainless steel 18cr-8ni','ss','stainless steel','austenitic stainless steel','tp304','tp316','304','316'].map(k=>[k,'Austenitic steels (TP304, 310, 316, 321, 347)'])
]);
const steelCurve='Carbon steels, C ≤ 0.3%';
const stainlessCurve='Austenitic steels (TP304, 310, 316, 321, 347)';
const gradeCurve = name => {
 const s=String(name??'').trim();
 if(/^(?:ASTM\s*)?(?:SA|A)[-\s]?106\s*(?:GR\.?\s*)?[-\s]?B$/i.test(s))return steelCurve;
 if(/^(?:(?:ASTM\s*)?(?:SA|A)[-\s]?312\s*(?:TP\s*)?|(?:TP|SS)[-\s]*)?(?:304L?|310|316L?|321|347)$/i.test(s))return stainlessCurve;
 return null;
};
export function resolveMaterialTableKey(name){
 if(typeof name!=='string'||!name.trim())return null;
 const n=name.trim();
 return Object.hasOwn(MATERIAL_MODULUS.values,n)?n:gradeCurve(n)??repositoryAliases.get(n.toLowerCase())??null;
}
export function resolveExpansionTableKey(name){
 return expansionKeys.get(resolveMaterialTableKey(name))??null;
}
export const repositoryMaterialKeys=()=>Object.keys(MATERIAL_MODULUS.values);
export function interpolateMaterialTable(table,key,t,scale=1){
 const row=table.values[key],ts=table.temperatures;if(!row||!Number.isFinite(t))return null;
 for(let i=0;i<ts.length;i++){if(t===ts[i])return Number.isFinite(row[i])?row[i]*scale:null;
  if(t>ts[i]&&t<ts[i+1])return Number.isFinite(row[i])&&Number.isFinite(row[i+1])?(row[i]+(t-ts[i])*(row[i+1]-row[i])/(ts[i+1]-ts[i]))*scale:null;}
 return null;
}
export function normalizeMaterialKey(name = '') {
  const s = String(name ?? '').trim();
  if(Object.hasOwn(MATERIAL_MODULUS.values,s))return s;
  const grade=gradeCurve(s);
  if(grade)return grade;
  if (/^(?:cs|carbon steel(?:s.*)?|(?:astm\s*)?a(?:106|53)(?:\b.*)?|(?:astm\s*)?a333(?:\b.*)?)$/i.test(s)) return 'Carbon Steel';
  if (/^(?:ss|stainless steel|austenitic stainless steel(?:.*)?|(?:tp)?(?:304|316)L?|(?:astm\s*)?a312\s*(?:tp)?(?:304|316)L?|18\s*cr[- ]?8\s*ni)$/i.test(s)) return 'Austenitic Stainless Steel 18 Cr 8 Ni';
  return null;
}

/** Repository screening families and selectable pipe material designations. */
export function isoBundleMaterialChoices(){
 const groupNames=repositoryMaterialKeys().filter(key=>expansionKeys.has(key));
 return ['A106 Gr B',...STAINLESS_PIPE_GRADES.SS,'A312 TP310','A312 TP321','A312 TP347',
   ...STAINLESS_PIPE_GRADES.DSS,...STAINLESS_PIPE_GRADES.SDSS,...groupNames];
}

/** Default dry density for the isolated sketch solver, following 3D Calc's weight defaults. */
export function isoScreeningMaterialDensity(seg,settings){
 const meta=seg.meta??{}, material=String(seg.material??'').trim();
 if(settings.isoMaterialMassScreening!==true || meta.rigid || meta.dryMassUnavailable ||
   !(meta.sourceDensityScreening===true||meta.materialBasis==='user'||meta.materialBasis==='catalogue'&&STAINLESS_PIPE_GRADES.SS.includes(material)) ||
   !['PIPE','ELBOW','REDUCER','TEE'].includes(seg.type))return null;
 if(materialSourceRecord(settings.engineeringData,material))return null;
 const family=material?normalizeMaterialKey(material):'Carbon Steel';
 const carbon=['Carbon Steel',steelCurve,'Carbon steels, C > 0.3%'].includes(family);
 if(!carbon&&!['Austenitic Stainless Steel 18 Cr 8 Ni',stainlessCurve].includes(family))return null;
 return {value:carbon?7850:8000,basis:'PROJECT_SCREENING',
   source:`Simplified Analysis 180c050 · ${carbon?'carbon steel':'austenitic stainless steel'} weight default`};
}

export function validCurve(curve) {
  return Array.isArray(curve) && curve.length >= 2 && curve.every((row, i) =>
    Array.isArray(row) && row.length === 2 && row.every(Number.isFinite) && (i === 0 || row[0] > curve[i - 1][0]));
}

export function interpolateCurve(curve, tempF, rangePolicy = 'endpoint') {
  const t = finite(tempF);
  if (!validCurve(curve) || t === null) return null;
  if (t < curve[0][0] || t > curve.at(-1)[0]) {
    if (rangePolicy !== 'endpoint') return null;
    return t < curve[0][0] ? curve[0][1] : curve.at(-1)[1];
  }
  for (let i = 0; i < curve.length - 1; i += 1) {
    const [t1, v1] = curve[i], [t2, v2] = curve[i + 1];
    if (t >= t1 && t <= t2) return v1 + ((t - t1) / (t2 - t1)) * (v2 - v1);
  }
  return null;
}

// Direct differential expansion and operating modulus overrides take precedence.
// Properties resolve independently; legacy consumers can request a complete pair.
export function resolveMaterialProperties(material = 'Carbon Steel', tOperateF = 70, tInstallF = 70, options = {}) {
  const requestedMaterial = String(material ?? '');
  const key = normalizeMaterialKey(material);
  const op = finite(tOperateF), inst = finite(tInstallF);
  const warnings = [];
  const custom = options.materialCurves;
  const sourceRecord=materialSourceRecord(options.engineeringData,requestedMaterial),sourceProp=(name,t)=>resolveSourceProperty(options.engineeringData,requestedMaterial,name,t,options.wallMm,options.memberContext);
  const sourceE=sourceProp('elasticModulus',op),sourceExpOp=sourceProp('expansion',op),sourceExpInst=sourceProp('expansion',inst);
  const sourced=typeof custom?.source==='string'&&custom.source.trim();
  const familyAllowed=options.allowFamilyScreening!==false&&!sourceRecord,exact=familyAllowed&&Object.hasOwn(MATERIAL_MODULUS.values,key),expansionKey=options.expansionTableKey??expansionKeys.get(key);
  const own=(k)=>custom?.[k]!=null;
  const validExp=Boolean(sourced&&validCurve(custom?.expansion));
  const validE=Boolean(sourced&&validCurve(custom?.modulusPsi)&&custom.modulusPsi.every(([,e])=>e>0));
  const expansionCurve=own('expansion')?(validExp?custom.expansion:null):familyAllowed?B313_EXPANSION_IN_PER_100FT[key]:null;
  const modulusCurve=own('modulusPsi')?(validE?custom.modulusPsi:null):familyAllowed?B313_MODULUS_PSI[key]:null;
  const policy = options.rangePolicy ?? 'unavailable';
  const interpolate = (curve, t, label) => {
    if (!validCurve(curve)||t===null) return null;
    const outside = t < curve[0][0] || t > curve.at(-1)[0];
    if (outside) warnings.push(`${requestedMaterial}: ${label} at ${t}°F outside ${curve[0][0]}…${curve.at(-1)[0]}°F; ${policy === 'endpoint' ? 'endpoint screening approximation' : 'property unavailable'}.`);
    return interpolateCurve(curve, t, policy);
  };
  const directE = finite(options.modulusPsi);
  const directExp = finite(options.expansionInPer100ft);
  const supplied=v=>v!==null&&v!==undefined&&v!=='';
  const hasE=supplied(options.modulusPsi),hasExp=supplied(options.expansionInPer100ft);
  const repoE=exact&&!own('modulusPsi'),repoExp=exact&&!own('expansion');
  const eOp=hasE?(directE>0?directE:null):!own('modulusPsi')&&sourceE?sourceE.value/PSI_TO_MPA:repoE?interpolateMaterialTable(MATERIAL_MODULUS,key,op,1e6):interpolate(modulusCurve,op,'operating modulus');
  const expOp=hasExp?null:!own('expansion')&&sourceExpOp?sourceExpOp.value*1200:repoExp?interpolateMaterialTable(MATERIAL_EXPANSION,expansionKey,op):interpolate(expansionCurve,op,'operating expansion');
  const expInst=hasExp?null:!own('expansion')&&sourceExpInst?sourceExpInst.value*1200:repoExp?interpolateMaterialTable(MATERIAL_EXPANSION,expansionKey,inst):interpolate(expansionCurve,inst,'installation expansion');
  const expansionInPer100ft=hasExp?directExp:expOp===null||expInst===null?null:expOp-expInst;
  const basisFor=(v,explicit,valid)=>v===null?'UNAVAILABLE':explicit?'USER_OVERRIDE':valid?'USER_CURVES':'FAMILY_SCREENING';
  const exactE=!hasE&&!own('modulusPsi')&&sourceE&&eOp!==null,exactExp=!hasExp&&!own('expansion')&&sourceExpOp&&sourceExpInst&&expansionInPer100ft!==null;
  const modulusBasis=exactE?'DECLARED_EXACT_SOURCE':repoE&&!hasE&&eOp!==null?'REPOSITORY_TABLE_SCREENING':basisFor(eOp,hasE,validE),expansionBasis=exactExp?'DECLARED_EXACT_SOURCE':repoExp&&!hasExp&&expansionInPer100ft!==null?'REPOSITORY_TABLE_SCREENING':basisFor(expansionInPer100ft,hasExp,validExp);
  if(sourceE?.source?.provisional)warnings.push('Mapped material modulus: source code edition unspecified; verify the applicable project basis.');
  if(exactExp&&sourceExpOp.valueBasis==='ASSUMED_MEAN_COEFFICIENT_21C')warnings.push('Thermal strain assumes the supplied coefficient is mean expansion relative to 21°C; verify the source coefficient basis.');
  if(sourceRecord?.serviceAdvisory&&op!==null&&op>sourceRecord.serviceAdvisory.aboveF)warnings.push(sourceRecord.serviceAdvisory.message);
  if(sourceRecord?.properties?.expansion&&expansionInPer100ft===null&&[op,inst].some(t=>t!==null&&t<sourceRecord.properties.expansion.points?.[0]?.[0]))warnings.push('Source expansion curve does not cover the specified lower temperature; supply a sourced differential strain or curve. No cold extrapolation.');
  if(sourceRecord?.manufacturer)warnings.push('Historical manufacturer-specific project input; not ASME material authority. Replace with an authorized ASME edition/table record for new engineering analysis.');
  if(repoE||repoExp)warnings.push('Repository material transcription used only for screening; null cells and out-of-range values remain unavailable; code edition/source reconciliation outstanding.');
  if([modulusBasis,expansionBasis].includes('FAMILY_SCREENING'))warnings.push(`Material ${requestedMaterial}: existing family screening table; exact grade/edition not independently established.`);
  if(eOp===null)warnings.push('Elastic modulus unavailable; supply a positive explicit value or sourced curve.');
  if(expansionInPer100ft===null)warnings.push('Differential thermal expansion unavailable; supply explicit value or sourced curve.');
  const referenceE = finite(options.referenceModulusPsi) ?? (!own('modulusPsi')&&sourceProp('elasticModulus',inst)?sourceProp('elasticModulus',inst).value/PSI_TO_MPA:repoE?interpolateMaterialTable(MATERIAL_MODULUS,key,inst,1e6):inst===null?null:interpolateCurve(modulusCurve,inst,'unavailable'));
  return {
    materialKey: key ?? requestedMaterial, requestedMaterial,modulusTableKey:repoE?key:null,expansionTableKey:repoExp?expansionKey??null:null,
    E_psi: eOp, E_MPa: eOp===null?null:eOp * PSI_TO_MPA,
    referenceE_psi: referenceE > 0 ? referenceE : null,
    expansionInPer100ft, thermalStrain: expansionInPer100ft===null?null:expansionInPer100ft / 1200,
    basis:modulusBasis===expansionBasis?(modulusBasis==='FAMILY_SCREENING'?'ASME_B31_3_TABLE_C1_C6_SCREENING':modulusBasis):'MIXED',
    modulusBasis,expansionBasis,source:validExp||validE?custom.source:null,
    ...(sourceRecord?{engineeringSource:{materialId:requestedMaterial,registryRevision:options.engineeringData.revision,modulus:exactE?sourceE:null,expansion:exactExp?{operating:sourceExpOp,installation:sourceExpInst}:null}}:{}),
    warnings,
  };
}

export function resolveMaterialThermalProps(...args){const p=resolveMaterialProperties(...args);return p.E_MPa>0&&p.thermalStrain!==null?p:null;}

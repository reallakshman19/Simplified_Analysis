import {APPROVED_FAMILIES,lookupApprovedCatalogue} from './approvedCatalogue.js';
import {lookupSk13Catalogue,SK13_FAMILIES} from './sk13Catalogue.js';
import {numericNps} from './normalizedFlangeLookup.js';
const number=v=>typeof v==='number'&&Number.isFinite(v)&&v>0?v:null;
const tagged=field=>field&&['SOURCE_VALUE','DERIVED_VALUE'].includes(field.basis)?number(field.value):null;
const dimension=(row,key)=>tagged(row.dimensions?.[key]);
export function resolveNormalizedComponent(query,dataset){
 const type=query.componentType,match=(dataset?.rows||[]).filter(r=>(r.componentType==='VALVE'?'VALVE_'+r.valveType:r.subtype??r.componentType)===type&&numericNps(r.nps)===Number(query.nps)&&
 (type.startsWith('VALVE_')?String(r.classRating)===String(query.rating)&&r.facing===query.facing:String(r.schedule)===String(query.schedule)));
 if(match.length!==1)return null;
 const r=match[0],faceKey={RF:'faceToFaceRfMm',RTJ:'faceToFaceRtjMm',BW:'buttWeldLengthMm'}[query.facing];
 const row={id:r.id,dn:r.dn,nps:numericNps(r.nps),rawCatalogueRow:r,upstreamCommit:dataset.upstreamCommit,upstreamPath:dataset.upstreamPath,
   od_mm:number(r.odMm)??dimension(r,'odMm'),wall_mm:number(r.wallMm)??dimension(r,'wallMm'),
   c2e_mm:dimension(r,'centerToEndMm'),branchC2e_mm:dimension(r,'branchCenterToEndMm'),overCap_mm:dimension(r,'overCapMm'),overCapE1_mm:dimension(r,'overCapE1Mm'),developedLength_mm:dimension(r,'developedLengthMm'),
   faceToFace_mm:faceKey?dimension(r,faceKey):null,height_mm:dimension(r,'heightMm'),handwheelDiameter_mm:dimension(r,'handwheelDiaMm'),
   componentWeight_kg:tagged(r.weights?.weightKg)??tagged(r.weights?.[query.facing==='BW'?'buttWeldKg':'rfRtjKg']),dataStatus:r.dataStatus};
 return {query,row,source:r.source+' @ '+dataset.upstreamCommit.slice(0,8)};
}
const loaders={PIPE:()=>import('./data/PIPE.json'),ELBOW_90:()=>import('./data/ELBOW_90.json'),TEE_STRAIGHT:()=>import('./data/TEE_STRAIGHT.json'),CAP:()=>import('./data/CAP.json'),VALVE_GATE:()=>import('./data/VALVE_GATE.json')};
export async function lookupNormalizedComponent(query){
 if(APPROVED_FAMILIES.includes(query.componentType))return lookupApprovedCatalogue(query);
 const loader=loaders[query.componentType];
 if(loader){
  const data=(await loader()).default,hit=resolveNormalizedComponent(query,data);if(hit)return hit;
  // Supplement contains only missing keys; an ambiguous legacy key is never
  // rescued by a newer row. Legacy pipe/fitting behaviour is unchanged.
 }
 return SK13_FAMILIES.includes(query.componentType)?lookupSk13Catalogue(query):null;
}

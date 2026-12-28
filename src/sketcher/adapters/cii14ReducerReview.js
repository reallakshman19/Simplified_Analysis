import {verifyCii14NativeReview} from '../../core/geometry/adapters/cii14NativeReview.js';
import {appendHistory} from '../commands/historyRetention.js';
const fail=reason=>({ok:false,reason}),near=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=.00001;
export function nativeReducerRows(native,owners){
 if(native.status!=='VERIFIED_ORIGINAL_BYTES'||native.reducers?.status!=='NATIVE_FIELDS_REVIEWED'||native.memberInputs?.status!=='NATIVE_FIELDS_REVIEWED')return fail('Original native reducer and member records unavailable.');
 const results=[];
 for(const r of native.reducers.rows){
  const candidates=owners.filter(o=>o.element===r.element),m=native.memberInputs.rows.find(x=>x.element===r.element),o=candidates[0];
  if(candidates.length!==1||!m||o.type!=='REDUCER'||o.locked||r.authority!=='NATIVE_DIRECTED_OUTLET_ANNULUS_ONLY')return fail('Unqualified or ambiguous native reducer E'+r.element);
  const direct=o.from===r.from&&o.to===r.to,reverse=o.from===r.to&&o.to===r.from;
  if(direct===reverse||!(m.odMm>2*m.wallMm&&m.wallMm>0))return fail('Native reducer endpoints or inlet annulus unresolved E'+r.element);
  const expected=reverse?[r.outletOdMm,r.outletWallMm]:[m.odMm,m.wallMm];
  if(!near(o.od,expected[0])||!near(o.wall,expected[1]))return fail('Converter-directed working reducer does not match original end section E'+r.element);
  results.push({element:r.element,sourceLine:r.sourceLine,sourceSha256:native.sourceSha256,from:r.from,to:r.to,memberId:o.id,sourceRecordId:o.sourceRecordId,oldFrom:o.from,oldTo:o.to,oldOdMm:o.od,oldWallMm:o.wall,reverse,inletOdMm:m.odMm,inletWallMm:m.wallMm,outletOdMm:r.outletOdMm,outletWallMm:r.outletWallMm,alphaRawDegrees:r.alphaRawDegrees,authority:'EXPLICIT_ORIGINAL_DIRECTED_REDUCER_ANNULUS_ONLY'});
 }
 return {ok:true,rows:results};
}
export async function previewCii14ReducerReview(s,confirmed){
 if(!confirmed||s.interactionMode!=='edit'||!s.sourceModel?.cii14GeometryReview||s.sourceModel.cii14GeometryReview.reducerReview)return fail('Confirm original directed annuli in Edit mode; Undo existing review before replacing.');
 const src=s.sourceModel,native=await verifyCii14NativeReview(src.rawText),records=new Map(src.records.map(r=>[r.id,r]));
 const owners=s.segments.map(m=>({id:m.id,element:Number(records.get(m.properties?.sourceRecordId)?.raw?.rawAttributes?.['CII-ELEMENT']),sourceRecordId:m.properties?.sourceRecordId,type:m.properties?.type,from:Number(s.nodes[m.startNode]?.meta?.sourceNodeId),to:Number(s.nodes[m.endNode]?.meta?.sourceNodeId),od:m.properties?.od_mm,wall:m.properties?.wall_mm,locked:!!m.manualLock||!!m.properties?.manualLock}));
 const p=nativeReducerRows(native,owners);if(!p.ok||!p.rows.length)return p.ok?fail('No original reducers declared.'):p;
 return {ok:true,receipt:{schema:'cii14-native-reducer-review/v1',sourceSha256:native.sourceSha256,rows:p.rows,authority:'EXPLICIT_ORIGINAL_DIRECTED_REDUCER_ANNULUS_ONLY',analysisRelease:'BLOCKED'},baseSource:src,baseNodes:s.nodes,baseSegments:s.segments,revision:s.modelRevision,epoch:s.interactionEpoch};
}
export function commitCii14ReducerReview(s,p){
 if(!p?.ok||p.baseSource!==s.sourceModel||p.baseNodes!==s.nodes||p.baseSegments!==s.segments||p.revision!==s.modelRevision||p.epoch!==s.interactionEpoch||s.interactionMode!=='edit'||p.receipt?.authority!=='EXPLICIT_ORIGINAL_DIRECTED_REDUCER_ANNULUS_ONLY')return null;
 const rows=new Map(p.receipt.rows.map(r=>[r.memberId,r])),src=s.sourceModel;
 const segments=s.segments.map(m=>{const r=rows.get(m.id);if(!r)return m;const properties={...m.properties,od_mm:r.inletOdMm,wall_mm:r.inletWallMm,outletOdMm:r.outletOdMm,outletWallMm:r.outletWallMm,reducerOutlet:{od_mm:r.outletOdMm,wall_mm:r.outletWallMm},ciiNativeReducerReview:true};if(properties.pipe)properties.pipe={...properties.pipe,od_mm:r.inletOdMm,wall_mm:r.inletWallMm};return {...m,startNode:r.reverse?m.endNode:m.startNode,endNode:r.reverse?m.startNode:m.endNode,properties};});
 return {segments,sourceModel:{...src,cii14GeometryReview:{...src.cii14GeometryReview,reducerReview:p.receipt}},history:{past:appendHistory(s.history.past,{nodes:s.nodes,segments:s.segments,sourceModel:src},s.historyLimit),future:[]},repairPreview:null,transformPreview:null};
}

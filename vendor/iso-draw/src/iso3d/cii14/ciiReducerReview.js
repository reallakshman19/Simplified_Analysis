import {verifyCii14NativeReview} from './cii14NativeReview.js';
import {stableJson} from './ciiReviewCustody.js';
import {pushIsoHistory} from '../isoRouteModel.js';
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

export async function previewCii14ReducerReview(doc,confirmed){
 if(!confirmed||!doc.cii14SourceReview||doc.cii14SourceReview.reducerReview)return fail('Confirm original directed annuli in Edit mode. Undo existing review before replacing.');
 const native=await verifyCii14NativeReview(doc.cii14SourceReview.rawText),records=new Map(doc.sourceMap.graph.components.map(c=>[c.id,c])),nodes=new Map(doc.nodes.map(n=>[n.id,n]));
 const owners=doc.segments.map(m=>({id:m.id,element:Number(records.get(m.meta?.sourceComponentId)?.rawAttributes?.['CII-ELEMENT']),sourceRecordId:m.meta?.sourceComponentId,type:m.type,from:Number(nodes.get(m.startNodeId)?.meta?.ciiStationId),to:Number(nodes.get(m.endNodeId)?.meta?.ciiStationId),od:m.diameter,wall:m.thickness,locked:!!m.meta?.manualLock}));
 const p=nativeReducerRows(native,owners);if(!p.ok||!p.rows.length)return p.ok?fail('No original reducers declared.'):p;
 return {ok:true,doc,receipt:{schema:'cii14-native-reducer-review/v1',sourceSha256:native.sourceSha256,rows:p.rows,authority:'EXPLICIT_ORIGINAL_DIRECTED_REDUCER_ANNULUS_ONLY',analysisRelease:'BLOCKED'}};
}
export function applyCii14ReducerReview(doc,p){
 if(!p?.ok||p.doc!==doc||p.receipt?.authority!=='EXPLICIT_ORIGINAL_DIRECTED_REDUCER_ANNULUS_ONLY')return null;
 const rows=new Map(p.receipt.rows.map(r=>[r.memberId,r])),segments=doc.segments.map(m=>{const r=rows.get(m.id);if(!r)return m;const meta={...m.meta,od_mm:r.inletOdMm,wall_mm:r.inletWallMm,outletOdMm:r.outletOdMm,outletWallMm:r.outletWallMm,ciiNativeReducerReview:true};if(meta.pipe)meta.pipe={...meta.pipe,od_mm:r.inletOdMm,wall_mm:r.inletWallMm};return {...m,startNodeId:r.reverse?m.endNodeId:m.startNodeId,endNodeId:r.reverse?m.startNodeId:m.endNodeId,diameter:r.inletOdMm,thickness:r.inletWallMm,meta};});
 const baseline=doc.sourceTopologyBaseline??doc.sourceMap;
 return {...doc,segments,history:pushIsoHistory(doc).history,sourceTopologyBaseline:{...baseline,segments},cii14SourceReview:{...doc.cii14SourceReview,reducerReview:p.receipt}};
}
export async function verifyCii14ReducerArchive(doc){
 const r=doc.cii14SourceReview?.reducerReview;if(!r)return true;
 const n=await verifyCii14NativeReview(doc.cii14SourceReview.rawText),native=new Map(n.reducers.rows.map(x=>[x.element,x])),member=new Map(n.memberInputs.rows.map(x=>[x.element,x])),nodes=new Map(doc.nodes.map(x=>[x.id,x]));
 if(r.sourceSha256!==n.sourceSha256||r.rows.length!==n.reducers.rows.length||r.analysisRelease!=='BLOCKED')throw Error('Native reducer archive identity differs.');
 for(const q of r.rows){const a=native.get(q.element),b=member.get(q.element),s=doc.segments.find(x=>x.id===q.memberId);
 if(!a||!b||!s||q.authority!=='EXPLICIT_ORIGINAL_DIRECTED_REDUCER_ANNULUS_ONLY'||q.sourceSha256!==n.sourceSha256||q.sourceLine!==a.sourceLine||q.inletOdMm!==b.odMm||q.inletWallMm!==b.wallMm||q.outletOdMm!==a.outletOdMm||q.outletWallMm!==a.outletWallMm||s.diameter!==b.odMm||s.thickness!==b.wallMm||s.meta.outletOdMm!==a.outletOdMm||s.meta.outletWallMm!==a.outletWallMm||Number(nodes.get(s.startNodeId)?.meta?.ciiStationId)!==a.from||Number(nodes.get(s.endNodeId)?.meta?.ciiStationId)!==a.to)throw Error('Native reducer archive annulus or direction differs E'+q.element);}
 return true;
}

import {verifyCii14NativeReview} from './cii14NativeReview.js';
import {stableJson} from './ciiReviewCustody.js';
import {pushIsoHistory} from '../isoRouteModel.js';
const fail=reason=>({ok:false,reason}),mag=v=>Math.hypot(...v);
const mapNative=v=>[v[0],-v[2]||0,v[1]];
export function reconcileCii14DisplayClosure(native,stationRows){
 if(native.status!=='VERIFIED_ORIGINAL_BYTES'||native.geometry?.status!=='NATIVE_FIELDS_REVIEWED'||native.upAxis!=='Y')throw Error('Verified Y-up source and exact Z-up displayed station map required.');
 const map=new Map();for(const s of stationRows){if(!Number.isInteger(s.station)||!Array.isArray(s.point)||s.point.length!==3||!s.point.every(Number.isFinite))throw Error('Invalid displayed station.');const x=map.get(s.station)??[];x.push(s.point);map.set(s.station,x);}
 const rigid=new Set(native.rigids.rows.map(r=>r.element)),bend=new Set(native.bends.rows.map(r=>r.element)),rows=[];
 for(const e of native.geometry.elements){const a=map.get(e.from),b=map.get(e.to);if(a?.length!==1||b?.length!==1)throw Error('Missing or ambiguous displayed original station E'+e.element);
  const sourceDeltaMm=mapNative(e.deltaMm),displayDeltaMm=b[0].map((v,i)=>v-a[0][i]),correctionMm=displayDeltaMm.map((v,i)=>v-sourceDeltaMm[i]),magnitudeMm=mag(correctionMm);
  rows.push({element:e.element,sourceLine:e.line,from:e.from,to:e.to,sourceDeltaMm,displayDeltaMm,correctionMm,magnitudeMm,owner:rigid.has(e.element)?'RIGID':bend.has(e.element)?'BEND':'OTHER',classification:magnitudeMm<=.002?'DISPLAY_ROUNDING':rigid.has(e.element)||bend.has(e.element)?'PROTECTED_FITTING_DISCREPANCY':'DISPLAY_DIMENSION_DISCREPANCY'});
 }
 const byElement=new Map(rows.map(r=>[r.element,r])),cycles=native.geometry.cycles.map(c=>{
  const sum=c.walk.reduce((a,w)=>a.map((v,i)=>v+w.sign*byElement.get(w.element).displayDeltaMm[i]),[0,0,0]);
  const correction=c.walk.reduce((a,w)=>a.map((v,i)=>v+w.sign*byElement.get(w.element).correctionMm[i]),[0,0,0]);
  if(mag(sum)>1e-6||mag(correction.map((v,i)=>v+mapNative(c.residualMm)[i]))>1e-6)throw Error('Display loop reconciliation inconsistent: '+c.id);
  return {id:c.id,chordElement:c.chordElement,sourceResidualMm:mapNative(c.residualMm),displayResidualMm:sum,correctionMm:correction,sourceMagnitudeMm:c.magnitudeMm,displayMagnitudeMm:mag(sum),discrepancyElements:c.walk.filter(w=>byElement.get(w.element).magnitudeMm>.002).map(w=>w.element)};
 });
 return {schema:'cii14-display-closure-review/v1',sourceSha256:native.sourceSha256,roundingThresholdMm:.002,elementCount:rows.length,stationCount:map.size,rows,cycles,discrepancies:rows.filter(r=>r.magnitudeMm>.002),authority:'REVIEWED_DISPLAY_EVIDENCE_NOT_NATIVE_DIMENSION_CORRECTION',analysisRelease:'BLOCKED'};
}

function graphStations(graph){
 const map=new Map();
 for(const a of graph.anchors){
  if(!/^\d+$/.test(String(a.meta?.ciiStationId??'')))continue;
  const station=Number(a.meta.ciiStationId),point=[a.point.x,a.point.y,a.point.z],prior=map.get(station);
  if(prior&&mag(point.map((v,i)=>v-prior[i]))>1e-9)throw Error('Conflicting original display anchors at '+station);
  if(!prior)map.set(station,point);
 }
 return [...map].map(([station,point])=>({station,point}));
}
export async function previewCii14DisplayClosure(doc,confirmed){
 if(!confirmed||!doc.cii14SourceReview||doc.cii14SourceReview.displayClosureReview)return fail('Confirm original displayed closure evidence; Undo existing review before replacement.');
 try{
  const n=await verifyCii14NativeReview(doc.cii14SourceReview.rawText);
  if(stableJson(doc.nodes)!==stableJson(doc.sourceMap.nodes)||stableJson(doc.segments)!==stableJson(doc.sourceMap.segments))return fail('Review original Z-up geometry before modifying fittings or nodes.');
  const stations=graphStations(doc.sourceMap.graph);
  return {ok:true,doc,receipt:reconcileCii14DisplayClosure(n,stations)};
 }catch(e){return fail(String(e.message??e));}
}
export function applyCii14DisplayClosure(doc,p){
 if(!p?.ok||p.doc!==doc||doc.cii14SourceReview.displayClosureReview||p.receipt?.authority!=='REVIEWED_DISPLAY_EVIDENCE_NOT_NATIVE_DIMENSION_CORRECTION')return null;
 return {...doc,history:pushIsoHistory(doc).history,cii14SourceReview:{...doc.cii14SourceReview,displayClosureReview:p.receipt}};
}
export async function verifyCii14DisplayClosureArchive(doc){
 const saved=doc.cii14SourceReview?.displayClosureReview;if(!saved)return true;
 const n=await verifyCii14NativeReview(doc.cii14SourceReview.rawText),stations=graphStations(doc.sourceMap.graph);
 if(stableJson(saved)!==stableJson(reconcileCii14DisplayClosure(n,stations)))throw Error('CII14 displayed closure evidence differs from original native and display coordinates.');
 return true;
}

// Reconcile the original native delta graph with the original displayed
// coordinate graph. A closed display is not proof that native dimensions are
// correct; retain each signed delta and classify protected fitting ownership.
import {verifyCii14NativeReview} from '../../core/geometry/adapters/cii14NativeReview.js';
import {prepareSourceImport} from '../../core/geometry/adapters/prepareSourceImport.js';
import {appendHistory} from '../commands/historyRetention.js';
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
export async function previewCii14DisplayClosure(s,confirmed){
 const src=s.sourceModel;if(!confirmed||s.interactionMode!=='edit'||!src?.cii14GeometryReview||src.cii14GeometryReview.displayClosureReview)return fail('Confirm original displayed closure evidence in Edit mode. Undo existing review before replacing.');
 try{
  const n=await verifyCii14NativeReview(src.rawText),original=prepareSourceImport('uxml',src.rawText,{verticalAxis:'Z'});
  if(src.appliedOrientation||JSON.stringify(original.nodes)!==JSON.stringify(s.nodes)||JSON.stringify(original.segments)!==JSON.stringify(s.segments))return fail('Review original Z-up geometry before modifying fittings or nodes.');
  const stationRows=Object.values(s.nodes).filter(v=>/^\d+$/.test(String(v.meta?.sourceNodeId??""))).map(v=>({station:Number(v.meta.sourceNodeId),point:v.pos}));
  return {ok:true,receipt:reconcileCii14DisplayClosure(n,stationRows),baseSource:src,baseNodes:s.nodes,baseSegments:s.segments,revision:s.modelRevision,epoch:s.interactionEpoch};
 }catch(e){return fail(String(e.message??e));}
}
export function commitCii14DisplayClosure(s,p){
 if(!p?.ok||p.baseSource!==s.sourceModel||p.baseNodes!==s.nodes||p.baseSegments!==s.segments||p.revision!==s.modelRevision||p.epoch!==s.interactionEpoch||s.interactionMode!=='edit'||s.sourceModel.cii14GeometryReview.displayClosureReview||p.receipt?.authority!=='REVIEWED_DISPLAY_EVIDENCE_NOT_NATIVE_DIMENSION_CORRECTION')return null;
 const src=s.sourceModel;return {sourceModel:{...src,cii14GeometryReview:{...src.cii14GeometryReview,displayClosureReview:p.receipt}},history:{past:appendHistory(s.history.past,{nodes:s.nodes,segments:s.segments,sourceModel:src},s.historyLimit),future:[]},repairPreview:null,transformPreview:null};
}

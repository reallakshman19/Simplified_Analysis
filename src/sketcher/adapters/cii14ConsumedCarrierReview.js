// A native corner-to-tangent carrier can be completely consumed by the
// exact preceding bend. Account for the original row without adding mass or
// deleting its source record. Only identical cold W-reference properties.
const fail=reason=>({ok:false,reason}),dist=(a,b)=>Math.hypot(...a.map((x,i)=>x-b[i])),validPoint=p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite);
const coldFields=['odMm','wallMm','insulationMm','fluidDensityRawKgM3','insulationDensityRawKgM3','materialId','pipeDensityRawKgM3','coldModulusRawMPa','poissonRaw'];
export function reviewConsumedCarriers(native,nodes,members,materials,{confirmed=false,chainPlans=[],nativeStations=[]}={}){
 if(!confirmed||native?.status!=='VERIFIED_ORIGINAL_BYTES'||materials?.sourceSha256!==native.sourceSha256)return fail('Explicit original consumed-carrier W-only review required.');
 const byElement=new Map(),byNode=new Map(nodes.map(n=>[n.id,n])),p=new Map(materials.rows.map(r=>[r.element,r.properties])),byE=new Map(native.memberInputs.rows.map(r=>[r.element,r])),g=new Map(native.geometry.elements.map(r=>[r.element,r])),bendRows=new Map(native.bends.rows.map(r=>[r.element,r]));
 for(const m of members){if(!byE.has(m.element))return fail('Working member lacks a known original native owner.');const a=byElement.get(m.element)??[];a.push(m);byElement.set(m.element,a);}
 const rows=[];
 for(const missing of native.memberInputs.rows.filter(r=>!byElement.has(r.element))){
  const source=g.get(missing.element);if(!source||native.rigids.rows.some(r=>r.element===missing.element)||native.reducers.rows.some(r=>r.element===missing.element)||bendRows.has(missing.element))return fail('Missing native element is not a consumed straight carrier: E'+missing.element);
  const candidates=native.bends.rows.filter(b=>g.get(b.element)?.to===source.from).flatMap(b=>(byElement.get(b.element)??[]).filter(m=>m.type==='ELBOW'&&m.arc&&Number(byNode.get(m.endNodeId)?.station)===source.to).map(m=>({b,m})));
  if(candidates.length!==1)return fail('Missing carrier has no unique exact preceding arc ending at original far station: E'+missing.element);
  const {b,m}=candidates[0],owner=byE.get(b.element),a=byNode.get(m.startNodeId),z=byNode.get(m.endNodeId);
  if(!owner||!validPoint(a?.point)||!validPoint(z?.point)||!validPoint(m.arc.center)||!Number.isFinite(m.arc.radius)||Math.abs(m.arc.radius-b.radiusMm)>1e-8||Math.abs(dist(z.point,m.arc.center)-b.radiusMm)>1e-6)return fail('Consumed carrier arc geometry differs: E'+missing.element+' R '+m.arc.radius+' native '+b.radiusMm+' endpoint radial error '+(validPoint(z?.point)&&validPoint(m.arc.center)?dist(z.point,m.arc.center)-b.radiusMm:'invalid')+'.');
  const takeout=b.radiusMm*Math.tan(m.arc.sweep/2),oldLength=Math.hypot(...source.deltaMm),chain=chainPlans.find(c=>c.element===b.element&&c.side==='OUTGOING');
  // Native exact carrier may have a reviewed signed short-chain movement;
  // its source vector remains unchanged. No unreviewed geometric allowance.
  if(chain&&(chain.carrierElement!==missing.element||chain.sourceSha256!==native.sourceSha256||dist(chain.departure,z.point)>1e-6||!chain.moves.some(x=>x.station===source.to&&dist(x.newPoint,z.point)<=1e-6)))return fail('Reviewed chain does not bind the consumed native carrier.');
  const approvedLength=chain?dist(chain.corner,chain.departure):oldLength;
  if(Math.abs(approvedLength-takeout)>1e-6)return fail('Original carrier is not fully taken out by exact bend geometry: E'+missing.element);
  const corner=source.from,hasBoundary=native.rows.some(r=>r.node===corner||r.cnode===corner)||(native.displacements?.rows??[]).some(r=>r.node===corner)||(native.misc?.hangers??[]).some(r=>r.node===corner)||(native.geometry.anchors??[]).some(r=>r.node===corner);
  if(hasBoundary)return fail('A consumed original corner carries unresolved constraint or prescribed-motion evidence: E'+missing.element);
  const forces=(native.forces?.rows??[]).filter(r=>r.node===corner),w=nativeStations.find(r=>r.station===corner&&r.recordId===m.sourceRecordId&&dist(r.farTangent,z.point)<=1e-6);
  if(forces.length&&!forces.every(f=>w?.records?.some(r=>r.kind==='FORCE'&&r.line===f.line&&r.node===corner)))return fail('Original corner force source receipt is missing: E'+missing.element);
  if(!coldFields.every(k=>Object.is(missing[k],owner[k]))||!['coldModulusMPa','poisson','pipeDensityKgM3'].every(k=>Number.isFinite(p.get(missing.element)?.[k]?.value)&&p.get(missing.element)[k].value===p.get(owner.element)?.[k]?.value))return fail('Cold W-reference properties differ across consumed bend carrier: E'+missing.element);
  rows.push({element:missing.element,sourceLine:missing.sourceLine,from:missing.from,to:missing.to,bendElement:b.element,oldLengthMm:oldLength,reviewedCarrierLengthMm:approvedLength,exactTakeoutMm:takeout,exactRadiusMm:b.radiusMm,arcSweepRad:m.arc.sweep,sourceArcOwner:m.sourceRecordId,deferredForceLines:forces.map(f=>f.line),sourceCodeDifference:missing.explicitCodeId!==owner.explicitCodeId||missing.allowablePointer!==owner.allowablePointer,authority:'EXPLICIT_FULLY_CONSUMED_TANGENT_CARRIER_W_ONLY_NO_EXTRA_MASS'});
 }
 if(!rows.length)return fail('No fully consumed native carrier rows.');
 return {ok:true,receipt:{schema:'cii14-consumed-carrier-review/v1',sourceSha256:native.sourceSha256,rows,totals:{original:native.memberInputs.rows.length,direct:byElement.size,consumed:rows.length,accounted:byElement.size+rows.length},authority:'W_ONLY_COLD_PROPERTY_COVERAGE_REFERENCE',analysisRelease:'BLOCKED'}};
}
import {verifyCii14NativeReview} from '../../core/geometry/adapters/cii14NativeReview.js';
import {appendHistory} from '../commands/historyRetention.js';
const stableJson=x=>JSON.stringify(x,(_k,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
export async function previewCii14ConsumedCarriers(s,confirmed){
 const src=s.sourceModel,review=src?.cii14GeometryReview;if(s.interactionMode!=='edit'||!review?.fittingReviews?.length||!review.materialReview||review.consumedCarrierReview)return fail('Complete native bend/material review in Edit mode first; consumed-carrier review may already be saved.');
 const native=await verifyCii14NativeReview(src.rawText),records=new Map(src.records.map(r=>[r.id,r.raw?.rawAttributes])),nodes=Object.entries(s.nodes).map(([id,x])=>({id,station:x.meta?.sourceNodeId,point:x.pos})),members=s.segments.map(m=>({id:m.id,startNodeId:m.startNode,endNodeId:m.endNode,type:m.properties.type,element:Number(records.get(m.properties.sourceRecordId)?.['CII-ELEMENT']),sourceRecordId:m.properties.sourceRecordId,arc:m.properties.sourceElbowArc??null}));
 const r=reviewConsumedCarriers(native,nodes,members,review.materialReview,{confirmed,chainPlans:review.fittingReviews.flatMap(x=>x.nativeBendChain?[x.nativeBendChain]:[]),nativeStations:review.fittingReviews.flatMap(x=>x.nativeBendStation?[x.nativeBendStation]:[])});
 return r.ok?{...r,baseSource:src,baseNodes:s.nodes,baseSegments:s.segments,revision:s.modelRevision,epoch:s.interactionEpoch}:r;
}
export function commitCii14ConsumedCarriers(s,p){
 if(!p?.ok||p.baseSource!==s.sourceModel||p.baseNodes!==s.nodes||p.baseSegments!==s.segments||p.revision!==s.modelRevision||p.epoch!==s.interactionEpoch||s.interactionMode!=='edit'||s.sourceModel.cii14GeometryReview.consumedCarrierReview)return null;
 const src=s.sourceModel;return {sourceModel:{...src,cii14GeometryReview:{...src.cii14GeometryReview,consumedCarrierReview:p.receipt}},history:{past:appendHistory(s.history.past,{nodes:s.nodes,segments:s.segments,sourceModel:src},s.historyLimit),future:[]},repairPreview:null,transformPreview:null};
}
export function matchConsumedCarrierReceipts(a,b){
 if(!a||!b||!Array.isArray(a.rows)||!Array.isArray(b.rows)||a.rows.length!==b.rows.length)return false;
 const n=x=>({...x,rows:x.rows.map(r=>({...r,exactTakeoutMm:0,arcSweepRad:0,reviewedCarrierLengthMm:0}))});
 return stableJson(n(a))===stableJson(n(b))&&a.rows.every((r,i)=>['exactTakeoutMm','reviewedCarrierLengthMm','arcSweepRad'].every(k=>Number.isFinite(b.rows[i][k])&&Math.abs(r[k]-b.rows[i][k])<=(k==='arcSweepRad'?1e-10:1e-8)));
}

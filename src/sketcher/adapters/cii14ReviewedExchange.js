import {previewCii14ConsumedCarriers,commitCii14ConsumedCarriers,matchConsumedCarrierReceipts} from './cii14ConsumedCarrierReview.js';
import {previewCii14AnchorGroup,commitCii14AnchorGroup} from './cii14AnchorGroupReview.js';
import {previewCii14MicroSpan,commitCii14MicroSpan,matchCiiMicroSpanReceipt} from './cii14MicroSpanReview.js';
import {nativeContactLawEvidence,contactOwnersFromSketch} from './cii14ContactLawReview.js';
import {previewCii14ReducerReview,commitCii14ReducerReview} from './cii14ReducerReview.js';
import {previewCii14RigidSpanRepair,commitCii14RigidSpanRepair} from './cii14RigidSpanRepair.js';
import {reconcileCii14DisplayClosure} from './cii14DisplayClosureReview.js';
import {reviewCii14MaterialCandidates} from './cii14MaterialReview.js';
import {ISO_MATERIAL_CODES} from '../material/isoMaterialLibrary.js';
// Versioned CII14 review-only UXML from updated PipingTools Analysis. Older
// software must not interpret this as an analysis-ready standard UXML.
import {prepareSourceImport} from '../../core/geometry/adapters/prepareSourceImport.js';
import {verifyCii14NativeReview} from '../../core/geometry/adapters/cii14NativeReview.js';
import {cii14FittingRows} from './cii14FittingReview.js';
import {previewCii14FittingGroup,commitCii14FittingGroup} from './cii14FittingGroupReview.js';
import {previewCii14RigidWeights,commitCii14RigidWeights} from './cii14RigidWeightReview.js';
export const CII14_REVIEWED_EXCHANGE_SCHEMA='uxml-topology-v1-cii14-review';
export const isCii14ReviewedExchange=text=>typeof text==='string'&&/^\s*(?:<\?xml[^>]*\?>\s*)?<UXML\b[^>]*\bschemaVersion=["']uxml-topology-v1-cii14-review["']/.test(text);
const stable=x=>JSON.stringify(x,(_k,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
const same=(a,b)=>stable(a)===stable(b),need=(ok,msg)=>{if(!ok)throw Error('Reviewed CII14 exchange: '+msg);},near=(a,b,tol=1e-6)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=tol;
const distance=(a,b)=>Math.hypot(...a.map((x,i)=>x-b[i]));
const sourceWitness=s=>stable(Object.fromEntries(['rawText','records','sourceSegments','sourceSupports','sourceFrame','axes','appliedOrientation'].map(k=>[k,s[k]??null])));
// Native ISO review projects contain the original XML as a JSON string.
// Decode the attribute exactly once; the generic exchange parser may decode
// nested XML entities twice. Deliberate explicit version and structure.
const sectionNames=['sources','mappings','pipelines','components','anchors','ports','segments','supports','topologyHints','rayEvidence','lossContract','diagnostics'];
export function parseReviewedGraph(text){
 const unesc=v=>String(v).replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&gt;/g,'>').replace(/&lt;/g,'<').replace(/&amp;/g,'&');
 const attrs=raw=>{const a={};for(const m of raw.matchAll(/([A-Za-z0-9_:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)){if(Object.hasOwn(a,m[1]))throw Error('Duplicate XML attribute.');a[m[1]]=unesc(m[2]??m[3]);}return a;};
 const root=text.match(/^\s*<UXML\b([^>]*)>/);need(root&&/<\/UXML\s*>\s*$/.test(text),'unsupported XML envelope.');
 const a=attrs(root[1]),g={schemaVersion:a.schemaVersion,profile:a.profile};
 const tagRe=/<(\/?)([A-Za-z0-9_:-]+)\b((?:[^"'/>]|"[^"]*"|'[^']*'|\/(?!>))*)(\/?)>/g;
 const tags=new Map(sectionNames.map(k=>[k[0].toUpperCase()+k.slice(1),k]));for(const k of sectionNames)g[k]=[];
 let section=null;const seen=new Set();
 for(const m of text.matchAll(tagRe)){const [,close,tag,raw,end]=m;if(close){if(tags.get(tag)===section)section=null;continue;}
  if(['Header','Units','Adapter'].includes(tag)){need(!seen.has(tag),'duplicate '+tag);seen.add(tag);g[tag.toLowerCase()]=JSON.parse(attrs(raw).data);}
  else if(tags.has(tag)){need(!seen.has(tag),'duplicate '+tag);seen.add(tag);if(!end)section=tags.get(tag);}
  else if(tag==='Item'&&section){g[section].push(JSON.parse(attrs(raw).data));}
 }
 return g;
}
function matchPhysicalGraph(g,state){
 need(g.anchors.length===Object.keys(state.nodes).length&&g.segments.length===state.segments.length,'working node/member count differs; partial or approximate exchange refused.');
 const seen=new Set(),map=new Map();
 for(const [id,n] of Object.entries(state.nodes)){
  const matches=g.anchors.filter(a=>Array.isArray(a.point)&&a.point.length===3&&a.point.every(Number.isFinite)&&distance(n.pos,a.point)<=1e-6&&(!n.meta?.sourceNodeId||!a.meta?.ciiStationId||String(n.meta.sourceNodeId)===String(a.meta.ciiStationId)));
  need(matches.length===1&&!seen.has(matches[0].id),'ambiguous or absent exact physical station '+id);
  seen.add(matches[0].id);map.set(id,matches[0].id);
 }
 const members=new Set(),memberMap=new Map();
 for(const m of state.segments){
  const a=map.get(m.startNode),b=map.get(m.endNode),p=m.properties,arc=p.sourceElbowArc;
  const matches=g.segments.filter(s=>s.meta?.sourceComponentId===p.sourceRecordId&&s.type===p.type&&([s.startAnchorId,s.endAnchorId].includes(a)&&[s.startAnchorId,s.endAnchorId].includes(b))&&near(s.diameter,p.od_mm)&&near(s.thickness,p.wall_mm));
  need(matches.length===1&&!members.has(matches[0].id),'native member ownership, type, section or ports differ on '+m.id);
  const s=matches[0];if(p.ciiNativeReducerReview)need(s.startAnchorId===a&&s.endAnchorId===b&&near(s.meta?.outletOdMm,p.outletOdMm)&&near(s.meta?.outletWallMm,p.outletWallMm),'directed native reducer section differs on '+m.id);if(arc){
   need(s.meta?.arc&&Array.isArray(s.meta.arc.centerMm)&&distance(s.meta.arc.centerMm,arc.center)<=1e-6&&near(s.meta.bendRadiusMm,arc.radius)&&near(Math.abs(s.meta.arc.sweepRad),Math.abs(arc.sweep??Math.PI/2),1e-8),'native physical arc differs on '+m.id);
  }else need(!s.meta?.arc,'unexpected source arc on '+m.id);
  members.add(s.id);memberMap.set(m.id,s.id);
 }
 return {nodes:Object.fromEntries(map),members:Object.fromEntries(memberMap)};
}
function verifySourceProjectWitness(g,archive){
 const baseline=archive.sourceTopologyBaseline??archive.sourceMap;
 need(baseline&&Array.isArray(baseline.nodes)&&Array.isArray(baseline.segments),'source topology baseline missing.');
 const nodes=new Map(baseline.nodes.map(n=>[n.id,n])),segments=new Map(baseline.segments.map(s=>[s.id,s]));
 need(nodes.size===g.anchors.length&&segments.size===g.segments.length,'source archive baseline counts differ.');
 for(const a of g.anchors){const n=nodes.get(a.id);need(n&&Array.isArray(a.point)&&same(a.point,[n.x,n.y,n.z])&&same(a.meta??{},n.meta??{})&&a.restraint===n.restraint,'source current station differs from approved baseline '+a.id);}
 for(const s of g.segments){const n=segments.get(s.id);need(n&&n.type===s.type&&n.startNodeId===s.startAnchorId&&n.endNodeId===s.endAnchorId&&same(n.meta??{},s.meta??{})&&s.diameter===(n.diameter??null)&&s.thickness===(n.thickness??null)&&s.material===(n.material??null),'source current member differs from approved baseline '+s.id);}
 need(!g.adapter.isoDocState.caseInputs&&!g.adapter.isoDocState.branchReviews?.length,'unrepresented source case or branch decisions require a new exchange review.');
 // Native source export contains a redundant component witness.
 need(g.components.length===g.segments.length&&g.components.every(c=>{const s=g.segments.find(x=>x.componentId===c.id);return s&&c.type===s.type&&c.diameter===s.diameter&&c.thickness===s.thickness&&c.material===s.material&&same(c.meta??{},s.meta??{});}), 'source native component/segment witness differs.');
}
export async function prepareCii14ReviewedExchange(text,{verticalAxis='Z',orientation=null,materialPackLoader=null}={}){
 need(isCii14ReviewedExchange(text)&&verticalAxis==='Z'&&!orientation,'versioned review-only UXML and Z-up import required.');
 const g=parseReviewedGraph(text),archive=g.adapter?.isoDocState?.ciiReviewArchive,review=archive?.review;
 need(g.schemaVersion===CII14_REVIEWED_EXCHANGE_SCHEMA&&g.header?.analysisRelease==='BLOCKED'&&g.header?.purpose==='geometry-review-only'&&g.adapter?.kind==='ISO3D_ROUNDTRIP_ADAPTER'&&review?.schema==='iso-cii14-source-review/v1'&&review.analysisRelease==='BLOCKED','invalid or release-promoted review envelope.');
 const raw=review.rawText,originalGraph=parseReviewedGraph(raw),native=await verifyCii14NativeReview(raw);
 need(native.status==='VERIFIED_ORIGINAL_BYTES'&&originalGraph.header?.analysisRelease==='BLOCKED','original neutral envelope does not verify.');
 for(const k of ['header','units','adapter','components','anchors','ports','segments','supports','diagnostics','sources','lossContract'])need(same(archive.sourceMap?.graph?.[k],originalGraph[k]),'original source graph evidence differs: '+k);
 verifySourceProjectWitness(g,archive);
 let s={...prepareSourceImport('uxml',raw,{verticalAxis:'Z'}),interactionMode:'edit',history:{past:[],future:[]},modelRevision:0,interactionEpoch:0};
 if(review.displayClosureReview){
  const stations=Object.values(s.nodes).filter(v=>/^\d+$/.test(String(v.meta?.sourceNodeId??''))).map(v=>({station:Number(v.meta.sourceNodeId),point:v.pos}));
  const expected=reconcileCii14DisplayClosure(native,stations);
  need(same(expected,review.displayClosureReview),'source displayed closure evidence differs from verified original coordinates.');
  s={...s,sourceModel:{...s.sourceModel,cii14GeometryReview:{...s.sourceModel.cii14GeometryReview,displayClosureReview:expected}}};
 }
 const allFittings=cii14FittingRows(s).filter(r=>['ELBOW','BEND'].includes(r.type));
 const group=review.exactBendGroup,selected=group?.selected??allFittings.map(r=>r.recordId),fittings=allFittings.filter(r=>selected.includes(r.recordId));
 need(fittings.length===selected.length,'source exact bend selection unknown.');
 need(Array.isArray(review.farTangentReviews)&&Array.isArray(review.rigidReviews),'source review receipts missing.');
 if(fittings.length){
  const p=previewCii14FittingGroup(s,fittings.map(r=>r.recordId),{relocateFarSupports:review.farTangentReviews.length>0,native:group?native:null,chainRequests:group?.chainRequests??[],retainNativeStations:group?.retainNativeStations===true,relocateRoundingStations:group?.rounding===true||(review.exactElbowReviews??[]).some(x=>x.roundingStationMoves?.length)});
  need(p.ok,'source exact elbow geometry not reproducible: '+p.reason);
  const exact=review.exactElbowReviews??[];need(exact.length===p.receipts.length&&p.receipts.every(r=>exact.some(x=>x.recordId===r.recordId&&x.sourceSha256===native.sourceSha256&&x.authority==='EXPLICIT_SOURCE_TANGENT_ROUNDING_REVIEW'&&near(x.exactRadiusMm,r.radiusMm)&&x.points?.length===2&&r.tangentPorts.every(t=>x.points.some(q=>distance(q.after,t)<=1e-6)))),'source exact elbow-port receipts must cover every reviewed original elbow.');
  need(p.moved.length===review.farTangentReviews.length&&p.moved.every(m=>review.farTangentReviews.some(r=>String(r.station)===m.station&&r.sourceSha256===native.sourceSha256&&distance(r.originalCorner,m.originalCorner)<=1e-6&&distance(r.farTangent,m.farTangent)<=1e-6)),'protected far tangent source receipts differ.');
  if(group){
   need(group.authority==='EXPLICIT_NATIVE_RADIUS_GROUP_REVIEW'&&group.analysisRelease==='BLOCKED'&&group.sourceSha256===native.sourceSha256,'invalid source exact bend group authority.');
   need(same(group.chainPlans??[],p.chainPlans??[]),'source native bend-chain geometry alternative differs.');
   const short=p.changes.filter(x=>!x.consumed&&x.newLengthMm<=.002);
   need(group.shortSpans?.length===short.length&&short.every(x=>group.shortSpans.some(y=>near(y.lengthMm,x.newLengthMm,1e-8)&&y.authority==='RETAINED_DISPLAY_ROUNDING_MICRO_SPAN_HOLD')),'source micro-span evidence differs.');
   const nativeRows=p.nativeStations??[],keys=['recordId','station','aliasOnly','records','authority'];
   need(group.nativeStations?.length===nativeRows.length&&nativeRows.every(x=>group.nativeStations.some(y=>keys.every(k=>same(x[k],y[k]))&&distance(x.sourceCorner,y.sourceCorner)<=1e-6&&distance(x.farTangent,y.farTangent)<=1e-6)),'source native bend-end force/restraint evidence differs.');
   const roundKeys=['recordId','station','nativeStationEvidence','nativeCarrierLengthMm','authority'];
   need(group.roundingMoves?.length===p.roundingMoves.length&&p.roundingMoves.every(x=>group.roundingMoves.some(y=>roundKeys.every(k=>same(x[k]??null,y[k]??null))&&distance(x.before,y.before)<=1e-6&&distance(x.after,y.after)<=1e-6&&near(x.correctionMm,y.correctionMm,1e-6))),'source protected/free station rounding evidence differs.');
  }
  s={...s,...commitCii14FittingGroup(s,p)};
 }
 const micro=review.microSpanReviews??[];
 if(micro.length){
  const ids=micro.map(r=>{const options=s.segments.filter(m=>m.properties.type==='PIPE'&&m.properties.sourceRecordId===r.sourceRecordId);need(options.length===1,'ambiguous source micro-span owner.');return options[0].id;});
  const p=previewCii14MicroSpan(s,ids,true);
  need(p.ok&&p.receipts.length===micro.length&&p.receipts.every((r,i)=>matchCiiMicroSpanReceipt(r,micro[i])),'source shared tangent receipt differs from original reconstruction: '+p.reason);
  s={...s,...commitCii14MicroSpan(s,p)};
 }
 for(const r of review.rigidSpanReviews??[]){
  const p=await previewCii14RigidSpanRepair(s,r.element,r.station,r.toleranceMm,true);
  need(p.ok,'source rigid span review not reproducible: '+p.reason);
  const own=p.receipt,keys=['element','sourceLine','station','pipeElement','oldPoint','newPoint','oldRigidLengthMm','newRigidLengthMm','oldPipeLengthMm','newPipeLengthMm','correctionMm','magnitudeMm','toleranceMm','authority','analysisRelease','sourceSha256'];
  need(keys.every(k=>same(own[k],r[k])),'source rigid span correction evidence differs.');
  s={...s,...commitCii14RigidSpanRepair(s,p)};
 }
 if(native.rigids.rows.length){
  const p=await previewCii14RigidWeights(s,true);need(p.ok,'native rigid owner review not reproducible: '+p.reason);
  need(p.receipt.rows.length===review.rigidReviews.length&&p.receipt.rows.every(r=>review.rigidReviews.some(x=>x.element===r.element&&x.sourceSha256===native.sourceSha256&&x.record===r.record&&x.sourceRecordId===r.recordId&&x.rawWeightN===r.weightN&&x.typeCode===r.typeCode&&x.authority==='EXPLICIT_NATIVE_DRY_BODY_WEIGHT_ONLY')),'source native rigid review receipts differ.');
  s={...s,...commitCii14RigidWeights(s,p)};
 }
 if(review.reducerReview){
  const p=await previewCii14ReducerReview(s,true);need(p.ok,'native reducer receipt not reproducible: '+p.reason);
  const keys=['element','sourceLine','sourceSha256','from','to','sourceRecordId','oldFrom','oldTo','oldOdMm','oldWallMm','reverse','inletOdMm','inletWallMm','outletOdMm','outletWallMm','alphaRawDegrees','authority'];
  need(review.reducerReview.rows.length===p.receipt.rows.length&&p.receipt.rows.every(x=>review.reducerReview.rows.some(y=>keys.every(k=>same(x[k],y[k])))),'source directed reducer receipt differs.');
  s={...s,...commitCii14ReducerReview(s,p)};
 }
 if(review.contactLawReview){
  const p=nativeContactLawEvidence(native,contactOwnersFromSketch(s.sourceModel));
  need(p.ok&&same(p.receipt,review.contactLawReview),'source native contact law receipt differs.');
  s={...s,sourceModel:{...s.sourceModel,cii14GeometryReview:{...s.sourceModel.cii14GeometryReview,contactLawReview:p.receipt}}};
 }
 if(review.materialReview){
  const loader=materialPackLoader??(await import('../material/materialPackLoader.js')).loadMaterialPack;
  const packs=Object.fromEntries(await Promise.all(ISO_MATERIAL_CODES.map(async c=>[c,await loader(c)])));
  const expected=reviewCii14MaterialCandidates(native,packs);
  need(same(expected,review.materialReview),'source cold material review differs from verified original IDs and data shards.');
  s={...s,sourceModel:{...s.sourceModel,cii14GeometryReview:{...s.sourceModel.cii14GeometryReview,materialReview:expected}}};
 }
 if(review.anchorGroupReview){const p=await previewCii14AnchorGroup(s,true);need(p.ok&&same(p.receipt,review.anchorGroupReview),'native anchor group receipt differs from original source.');s={...s,...commitCii14AnchorGroup(s,p)};}
 if(review.consumedCarrierReview){const p=await previewCii14ConsumedCarriers(s,true);need(p.ok&&matchConsumedCarrierReceipts(p.receipt,review.consumedCarrierReview),'native consumed carrier receipt differs from original source.');s={...s,...commitCii14ConsumedCarriers(s,p)};}
 const mapping=matchPhysicalGraph(g,s);
 const sourceModel={...s.sourceModel,cii14ReviewedExchange:{schema:CII14_REVIEWED_EXCHANGE_SCHEMA,rawText:text,originalSourceSha256:native.sourceSha256,mapping,geometryWitness:stable({nodes:s.nodes,segments:s.segments}),reviewWitness:stable(s.sourceModel.cii14GeometryReview),sourceWitness:sourceWitness(s.sourceModel),authority:'VERIFIED_REVIEW_ONLY_NO_SOLVE_RELEASE'}};
 return {nodes:s.nodes,segments:s.segments,sourceModel,summary:{sourceFormat:'cii14-reviewed-uxml',records:sourceModel.records.length},diagnostics:[{severity:'warn',code:'CII14_REVIEW_EXCHANGE_HOLD',message:'Versioned CII14 reviewed geometry and dry body weights round-trip verified. Original source production analysis remains BLOCKED; source peer active support mechanics are evidence only.'}]};
}
export function exportUnchangedCii14ReviewedExchange(s){
 const x=s.sourceModel?.cii14ReviewedExchange;
 need(x?.schema===CII14_REVIEWED_EXCHANGE_SCHEMA&&x.authority==='VERIFIED_REVIEW_ONLY_NO_SOLVE_RELEASE'&&x.geometryWitness===stable({nodes:s.nodes,segments:s.segments})&&x.reviewWitness===stable(s.sourceModel.cii14GeometryReview)&&x.sourceWitness===sourceWitness(s.sourceModel)&&!Object.keys(s.sourceModel.supportMapping?.decisions??{}).length&&!s.sketchCaseProfile,'reviewed exchange changed or new case/engineering evidence exists. Use native Save and reconcile the shared exchange first.');
 return x.rawText;
}

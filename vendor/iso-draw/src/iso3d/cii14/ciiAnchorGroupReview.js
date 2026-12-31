// Original CII type 1 restraint law only. User confirms ideal sentinel
// comparison and *exactly coincident* displayed CNodes. Never merge stations.
const fail=reason=>({ok:false,reason});
const dofs=['x','y','z','rx','ry','rz'];
export function nativeAnchorGroup(native,nodes,{confirmed=false,idealNativeRigidSentinel=false}={}){
 if(native?.status!=='VERIFIED_ORIGINAL_BYTES'||native.stiffnessUnits?.label!=='N/cm'||!confirmed||!idealNativeRigidSentinel)return fail('Verify original native bytes and explicitly review ideal rigid-marker and displayed relative anchor comparison.');
 const idx=new Map();for(const n of nodes){if(!/^\d+$/.test(String(n.station??'')))continue;const k=Number(n.station);if(!idx.has(k))idx.set(k,[]);idx.get(k).push(n);}
 const rows=[],used=new Set(),edges=new Map(),abs=new Set();
 const get=k=>idx.get(k)?.length===1?idx.get(k)[0]:null;
 for(const r of native.rows.filter(x=>x.type===1)){
  const a=get(r.node),b=r.cnode?get(r.cnode):null,rawN=Number(r.raw?.[2]);
  if(!a||!Array.isArray(a.point)||a.point.length!==3||!a.point.every(Number.isFinite)||r.cnode&&(!b||b.id===a.id||!Array.isArray(b.point)||b.point.length!==3||!b.point.every(Number.isFinite)))return fail('Unique source anchor stations are required for native line '+r.line+'.');
  if(![1751200000000,1751270000000].includes(rawN)||Number(r.raw?.[3])!==0||Number(r.raw?.[4])!==0||!r.cosines?.every(x=>x===0))return fail('Finite/unsupported anchor law at native line '+r.line+'.');
  if(used.has(r.line))return fail('Duplicate native anchor line.');used.add(r.line);
  if(r.cnode){
   const w=native.geometry?.cnodeLinks?.find(x=>x.line===r.line&&x.node===r.node&&x.cnode===r.cnode&&x.type===1);
   if(!w||w.sourceOffset!=='NOT_DECLARED_IN_RESTRAINT_SLOT'||a.point.some((x,i)=>x!==b.point[i]))return fail('CNode is not exactly coincident in the reviewed displayed model; source offset authority required.');
   if(edges.has(a.id))return fail('Duplicate dependent station.');edges.set(a.id,b.id);
  }else {if(abs.has(a.id))return fail('Duplicate absolute anchor.');abs.add(a.id);}
  rows.push({line:r.line,node:r.node,cnode:r.cnode,stationPoint:a.point,relativePoint:b?.point??null,rawStiffness:rawN,stiffnessUnit:native.stiffnessUnits.label,raw:r.raw,sourceOffset:r.cnode?'NOT_DECLARED_IN_RESTRAINT_SLOT':null,dofs,authority:r.cnode?'EXPLICIT_EXACT_COINCIDENT_RELATIVE_IDEAL_ANCHOR_REFERENCE':'EXPLICIT_ABSOLUTE_IDEAL_ANCHOR_REFERENCE'});
 }
 for(const a of edges.keys()){let p=a;const seen=new Set();while(edges.has(p)){if(seen.has(p))return fail('Rigid relative anchor cycle.');seen.add(p);p=edges.get(p);}}
 if(!rows.length)return fail('No native type 1 anchors.');
 const receipt={schema:'cii14-native-anchor-group-review/v1',sourceSha256:native.sourceSha256,rows,totals:{absolute:abs.size,relative:edges.size},analysisRelease:'BLOCKED',authority:'EXPLICIT_REFERENCE_COMPARISON_ONLY'};
 return {ok:true,receipt,absoluteNodes:[...abs],rigidLinks:rows.filter(r=>r.cnode).map(r=>({id:'native-anchor:'+r.line,masterNodeId:get(r.cnode).id,slaveNodeId:get(r.node).id,enabled:true}))};
}
import {verifyCii14NativeReview} from './cii14NativeReview.js';
import {pushIsoHistory} from '../isoRouteModel.js';
import {stableJson} from './ciiReviewCustody.js';
const nodesFor=nodes=>nodes.map(n=>({id:n.id,station:n.meta?.ciiStationId,point:[n.x,n.y,n.z]}));
export async function previewCii14AnchorGroup(doc,confirmed){
 if(!doc?.cii14SourceReview||doc.cii14SourceReview.anchorGroupReview)return fail('Original CII source required; review already saved or unavailable.');
 const native=await verifyCii14NativeReview(doc.cii14SourceReview.rawText),p=nativeAnchorGroup(native,nodesFor(doc.nodes),{confirmed,idealNativeRigidSentinel:confirmed});
 if(!p.ok)return p;
 const before=nativeAnchorGroup(native,nodesFor(doc.sourceMap.nodes),{confirmed,idealNativeRigidSentinel:confirmed});
 if(!before.ok||stableJson(before.receipt)!==stableJson(p.receipt))return fail('Anchor placement differs from the immutable original displayed stations.');
 return {...p,doc};
}
export function applyCii14AnchorGroup(doc,p){
 if(!p?.ok||p.doc!==doc||doc.cii14SourceReview.anchorGroupReview)return null;
 return {...doc,history:pushIsoHistory(doc).history,cii14SourceReview:{...doc.cii14SourceReview,anchorGroupReview:p.receipt}};
}
export async function verifyCii14AnchorGroupArchive(doc){
 const saved=doc.cii14SourceReview?.anchorGroupReview;if(!saved)return true;
 const p=await previewCii14AnchorGroup({...doc,cii14SourceReview:{...doc.cii14SourceReview,anchorGroupReview:null}},true);
 if(!p.ok||stableJson(p.receipt)!==stableJson(saved))throw Error('Native anchor group review no longer matches original source placement and laws.');
 return true;
}

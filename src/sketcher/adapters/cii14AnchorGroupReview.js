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
import {verifyCii14NativeReview} from '../../core/geometry/adapters/cii14NativeReview.js';
import {prepareSourceImport} from '../../core/geometry/adapters/prepareSourceImport.js';
import {appendHistory} from '../commands/historyRetention.js';
const stable=x=>JSON.stringify(x,(_k,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
const nodesFor=nodes=>Object.entries(nodes).map(([id,n])=>({id,station:n.meta?.sourceNodeId,point:n.pos}));
export async function previewCii14AnchorGroup(s,confirmed){
 const src=s.sourceModel;if(s.interactionMode!=='edit'||!src?.cii14GeometryReview||src.cii14GeometryReview.anchorGroupReview)return fail('Original CII source and Edit mode required; review already saved or unavailable.');
 const native=await verifyCii14NativeReview(src.rawText),p=nativeAnchorGroup(native,nodesFor(s.nodes),{confirmed,idealNativeRigidSentinel:confirmed});
 if(!p.ok)return p;
 const original=prepareSourceImport('uxml',src.rawText,{verticalAxis:src.appliedOrientation?.projectUpAxis??src.sourceFrame?.verticalAxis??'Z',orientation:src.appliedOrientation??null}),before=nativeAnchorGroup(native,nodesFor(original.nodes),{confirmed,idealNativeRigidSentinel:confirmed});
 if(!before.ok||stable(before.receipt)!==stable(p.receipt))return fail('Anchor placement differs from immutable original displayed stations.');
 return {...p,baseSource:src,baseNodes:s.nodes,baseSegments:s.segments,revision:s.modelRevision,epoch:s.interactionEpoch};
}
export function commitCii14AnchorGroup(s,p){
 if(!p?.ok||p.baseSource!==s.sourceModel||p.baseNodes!==s.nodes||p.baseSegments!==s.segments||p.revision!==s.modelRevision||p.epoch!==s.interactionEpoch||s.interactionMode!=='edit'||s.sourceModel.cii14GeometryReview.anchorGroupReview)return null;
 const src=s.sourceModel;return {sourceModel:{...src,cii14GeometryReview:{...src.cii14GeometryReview,anchorGroupReview:p.receipt}},history:{past:appendHistory(s.history.past,{nodes:s.nodes,segments:s.segments,sourceModel:src},s.historyLimit),future:[]},repairPreview:null,transformPreview:null};
}

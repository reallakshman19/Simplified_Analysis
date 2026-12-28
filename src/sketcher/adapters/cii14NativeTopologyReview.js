import {verifyCii14NativeReview} from '../../core/geometry/adapters/cii14NativeReview.js';
import {prepareSourceImport} from '../../core/geometry/adapters/prepareSourceImport.js';
import {appendHistory} from '../commands/historyRetention.js';
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b),refuse=reason=>({ok:false,reason});
export function nativeClosureCandidate(g,cycleId,element,toleranceMm){
 if(g?.status!=='NATIVE_FIELDS_REVIEWED'||!Number.isFinite(toleranceMm)||toleranceMm<0)return refuse('Choose a finite explicit review tolerance.');
 const c=g.cycles.find(x=>x.id===cycleId),edge=g.elements.find(x=>x.element===element),walk=c?.walk.find(x=>x.element===element);
 if(!c||!edge||!walk)return refuse('Selected element is not on this exact source cycle.');
 const delta=c.residualMm.map(v=>-walk.sign*v),after=edge.deltaMm.map((v,i)=>v+delta[i]);
 const impacts=g.cycles.filter(x=>x.walk.some(w=>w.element===element)).map(x=>{const w=x.walk.find(v=>v.element===element),r=x.residualMm.map((v,i)=>v+w.sign*delta[i]);return {id:x.id,beforeMm:x.residualMm,afterMm:r,beforeMagnitudeMm:x.magnitudeMm,afterMagnitudeMm:Math.hypot(...r)};});
 return {ok:true,element,sourceLine:edge.line,oldDeltaMm:edge.deltaMm,newDeltaMm:after,correctionMm:delta,magnitudeMm:Math.hypot(...delta),toleranceMm,impacts,withinTolerance:Math.hypot(...delta)<=toleranceMm&&impacts.every(x=>x.afterMagnitudeMm<=toleranceMm),authority:'REVIEW_ALTERNATIVE_NOT_SOURCE_CORRECTION'};
}
export function nativeCnodeWitness(g,nodes,link){
 const raw=g?.cnodeLinks?.find(x=>x.line===link?.line);
 if(!raw)return refuse('Original connected restraint is not available.');
 const find=node=>Object.entries(nodes).filter(([,n])=>String(n.meta?.sourceNodeId)===String(node));
 const a=find(raw.node),b=find(raw.cnode);
 if(raw.type!==1||a.length!==1||b.length!==1||a[0][0]===b[0][0])return refuse('Only a unique pair of distinct original relative anchor stations is supported.');
 const delta=a[0][1].pos.map((v,i)=>b[0][1].pos[i]-v),distanceMm=Math.hypot(...delta);
 return {ok:true,raw,nodeIds:[a[0][0],b[0][0]],positions:[a[0][1].pos,b[0][1].pos],deltaMm:delta,distanceMm,coincident:distanceMm<=1e-6,authority:'DISPLAY_COORDINATES_ONLY_SOURCE_OFFSET_NOT_DECLARED'};
}
export async function previewCii14Cnode(s,line,confirmed){
 if(!confirmed||s.interactionMode!=='edit')return refuse('Review the current coincident placement and explicitly confirm in Edit mode.');
 const src=s.sourceModel;if(!src?.cii14GeometryReview||!src.rawText)return refuse('Original CII14 source required.');
 const native=await verifyCii14NativeReview(src.rawText);if(native.status!=='VERIFIED_ORIGINAL_BYTES')return refuse('Original source integrity failed.');
 const w=nativeCnodeWitness(native.geometry,s.nodes,{line});if(!w.ok||!w.coincident)return refuse(w.reason??'Working stations are not exactly coincident; physical offset authority is required.');
 const original=prepareSourceImport('uxml',src.rawText,{verticalAxis:src.appliedOrientation?.projectUpAxis??src.sourceFrame?.verticalAxis??'Z',orientation:src.appliedOrientation??null});
 if(!w.nodeIds.every(id=>same(original.nodes[id]?.pos,s.nodes[id]?.pos)))return refuse('A source station moved; original displayed placement no longer corroborates.');
 if((src.cii14GeometryReview.cnodePlacementReviews??[]).some(r=>r.line===line))return refuse('This CNode placement already reviewed.');
 const receipt={schema:'cii14-cnode-placement-review/v1',sourceSha256:native.sourceSha256,line,node:w.raw.node,cnode:w.raw.cnode,nodeIds:w.nodeIds,displayedPositions:w.positions,sourceOffset:w.raw.sourceOffset,proposedEqualDofs:['x','y','z','rx','ry','rz'],authority:'OWNER_REVIEWED_COINCIDENT_DISPLAY_NOT_MECHANICAL_RELEASE',analysisRelease:'BLOCKED'};
 return {ok:true,receipt,baseSource:src,baseNodes:s.nodes,baseSegments:s.segments,revision:s.modelRevision,epoch:s.interactionEpoch};
}
export function commitCii14Cnode(s,p){
 if(!p?.ok||p.baseSource!==s.sourceModel||p.baseNodes!==s.nodes||p.baseSegments!==s.segments||p.revision!==s.modelRevision||p.epoch!==s.interactionEpoch||s.interactionMode!=='edit')return null;
 const src=s.sourceModel,r=p.receipt;if(!r||r.authority!=='OWNER_REVIEWED_COINCIDENT_DISPLAY_NOT_MECHANICAL_RELEASE'||(src.cii14GeometryReview.cnodePlacementReviews??[]).some(x=>x.line===r.line))return null;
 return {sourceModel:{...src,cii14GeometryReview:{...src.cii14GeometryReview,cnodePlacementReviews:[...(src.cii14GeometryReview.cnodePlacementReviews??[]),r]}},history:{past:appendHistory(s.history.past,{nodes:s.nodes,segments:s.segments,sourceModel:src},s.historyLimit),future:[]},repairPreview:null,transformPreview:null};
}

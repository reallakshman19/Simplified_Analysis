import {cii14FittingRows} from './cii14FittingReview.js';
import {liveCii14IssueWitness} from '../../core/geometry/adapters/cii14SourceIssues.js';
import {reviewedWaterEvidence} from '../diagnostics/reviewedWaterAssignment.js';
import {reviewedWallEvidence} from '../commands/reviewedWall.js';
import {sourceCustodyAuthority} from '../commands/sourceCustodyAuthority.js';
import {sourceMechanicsHold} from '../commands/sourceMechanicsHold.js';
import {authoredSupportHolds} from '../commands/authoredSupport.js';
import {applyReviewedSupports} from '../commands/supportMapper.js';
import {liveSupportCustody} from '../commands/liveSupportCustody.js';
import {referenceReviewIndex,liveReferenceState} from '../commands/sourceReferenceReview.js';
import {connectionIndex} from '../commands/connectionIndex.js';
import {selectedNodeIds} from '../commands/nodePatchHistory.js';
import {sketcherToCanonicalGeometry} from '../../core/geometry/adapters/sketcherToCanonicalGeometry.js';
// Selection seeds whole actually connected systems; never cut a connected run
// or infer missing source-reference connections.
export function extractConnectedSystem(state,seeds=null){
 const index=connectionIndex(state.segments),seen=seeds?new Set(seeds.filter(id=>Object.hasOwn(state.nodes,id))):selectedNodeIds(state),queue=[...seen],spans=new Set();
 for(let i=0;i<queue.length;i++)for(const s of index.byNode.get(queue[i])||[]){
  spans.add(s.id);for(const id of [s.startNode,s.endNode])if(state.nodes[id]&&!seen.has(id)){seen.add(id);queue.push(id);}
 }
 return {nodes:Object.fromEntries(Object.entries(state.nodes).filter(([id])=>seen.has(id))),segments:state.segments.filter(s=>spans.has(s.id))};
}
export function buildSketchAnalysisInput(state,scope='FULL_MODEL',{verticalAxis='Z',seeds=null,bindScope=true}={}){
 const scopeSeeds=scope==='CONNECTED_SELECTION'?(seeds??[...selectedNodeIds(state)]):null;
 const selected=scopeSeeds?extractConnectedSystem(state,scopeSeeds):state;
 const {segments}=selected,mapped=applyReviewedSupports(state,verticalAxis);
 const nodes=scope==='CONNECTED_SELECTION'&&mapped.nodes!==state.nodes
   ?Object.fromEntries(Object.keys(selected.nodes).map(id=>[id,mapped.nodes[id]]))
   :scope==='CONNECTED_SELECTION'?selected.nodes:mapped.nodes;
 const geometry=sketcherToCanonicalGeometry(nodes,segments,{source:'sketcher',unit:'mm',plane:state.workingPlane,designTemperature_F:state.designTemperature});
 geometry.diagnostics.push(...mapped.diagnostics.filter(d=>scope==='FULL_MODEL'||Object.hasOwn(nodes,d.data?.nodeId??'')));
 geometry.summary={...geometry.summary,mappedSupports:mapped.projected.filter(r=>Object.hasOwn(nodes,r.nodeId)).length};
 const branches=new Set(segments.map(s=>s.properties?.sourceBranchId).filter(Boolean));
 const review=referenceReviewIndex(nodes,segments);
 for(const link of state.sourceModel?.links||[]){
  if(scope!=='FULL_MODEL'&&!branches.has(link.branchId)&&!branches.has(link.targetBranchId))continue;
  const {status}=liveReferenceState(nodes,segments,link,review);
  if(status.startsWith('CONNECTED_'))continue;
  const sourceNodeId=link.canonicalSourceNode??link.sourceNode;
  const targetNodeId=link.canonicalTargetNode??link.targetNode;
  geometry.diagnostics.push({
   severity:'warn',code:'ANALYSIS_SOURCE_REFERENCE_UNRESOLVED',
   message:link.branchId+' '+link.field+' '+link.reference+' '+status+'; no analytical connection inferred.',
   data:{
    branchId:link.branchId,targetBranchId:link.targetBranchId,field:link.field,reference:link.reference,status,
    targetRecordId:link.targetRecordId,
    ...(sourceNodeId&&nodes[sourceNodeId]?{nodeId:sourceNodeId}:{}),
    ...(targetNodeId&&nodes[targetNodeId]?{targetNodeId}:{}),
   },
  });
 }
 const custody=liveSupportCustody(mapped.nodes,state.segments,state.sourceModel).filter(r=>scope==='FULL_MODEL'||branches.has(r.branchId)||r.owners.some(o=>nodes[o.id]));
 const counts={connected:custody.filter(r=>r.status==='CONNECTED').length,unattached:custody.filter(r=>r.status==='UNATTACHED').length,missing:custody.filter(r=>r.status==='NO_LIVE_NODE').length,duplicate:custody.filter(r=>r.status==='DUPLICATE').length,unassigned:custody.filter(r=>r.status==='CONNECTED'&&!r.restraintAssigned).length};
 if(counts.unattached||counts.missing||counts.duplicate||counts.unassigned)geometry.diagnostics.push({severity:'warn',code:'ANALYSIS_SOURCE_SUPPORT_CUSTODY',message:'Source support review: '+counts.unattached+' unattached, '+counts.missing+' missing, '+counts.duplicate+' duplicate, '+counts.unassigned+' attached to a station with no assigned restraint. No restraint inferred.',data:counts});
 geometry.summary={...geometry.summary,analysisScope:scope,sourceModelRevision:state.modelRevision??null,sourceSupportCustody:counts};
 const source=state.sourceModel,format=source?.format;
 const pendingUxml=format==='uxml'&&source.records.some(r=>r.restraintEvidence?.declared&&
   (r.restraintEvidence.nodeId?nodes[r.restraintEvidence.nodeId]&&!hasAssignedRestraint(nodes[r.restraintEvidence.nodeId]):scope==='FULL_MODEL'));
 const pendingPcf=format==='pcf'&&(Object.values(nodes).some(n=>n.meta?.sourceSupportEvidence?.length&&!hasAssignedRestraint(n))||
   scope==='FULL_MODEL'&&source.records.some(r=>r.attachmentStatus==='NO_COORDINATE'));
 const map=source?.supportMapping;
 const reviewReceipt=map?{
   profile:map.profile??null,rules:map.rules??[],verticalAxis,
   decisions:Object.entries(map.decisions??{}).map(([id,d])=>({id,action:d.action,override:d.override??null,basis:d.binding})),
   mappedStations:geometry.summary.mappedSupports,
 }:null;
 const designTemperature=format&&state.designTemperature===source.initialSketchDesignTemperature?undefined:state.designTemperature;
 const unqualified=segments.filter(s=>s.properties?.componentMechanicsReview==='GEOMETRY_ONLY_UNQUALIFIED'||s.properties?.reviewedReducerOutlet);
 for(const s of unqualified)geometry.diagnostics.push({severity:'warn',code:'ANALYSIS_AUTHORED_FITTING_REVIEW',message:s.id+': dimensional geometry only; verify fitting mechanics and source properties before analysis.',data:{segmentId:s.id}});
 const wallHolds=segments.filter(s=>s.properties?.reviewedGc3dWall&&!reviewedWallEvidence(s.properties)?.valid);
 for(const s of wallHolds)geometry.diagnostics.push({severity:'warn',code:'ANALYSIS_REVIEWED_WALL_HOLD',message:s.id+': reviewed GC3D wall section changed; review again.',data:{segmentId:s.id}});
 const waterHolds=segments.filter(s=>s.properties?.reviewedWaterDensity&&!reviewedWaterEvidence(s.properties)?.valid);
 for(const s of waterHolds)geometry.diagnostics.push({severity:'warn',code:'ANALYSIS_REVIEWED_WATER_HOLD',message:s.id+': reviewed IF97 fixed density is stale for current member state.',data:{segmentId:s.id}});
 const neutralHolds=segments.filter(s=>s.properties?.neutralExchangeHold);
 for(const s of neutralHolds)geometry.diagnostics.push({severity:'warn',code:'ANALYSIS_NEUTRAL_EXCHANGE_HOLD',message:s.id+': '+s.properties.neutralExchangeHold,data:{segmentId:s.id}});
 const sourceLawHolds=Object.entries(nodes).flatMap(([id,n])=>sourceMechanicsHold(n,undefined,{verticalAxis,nodeId:id,nodes,segments}).map(reason=>({id,reason})));
 for(const h of sourceLawHolds)geometry.diagnostics.push({severity:'warn',code:'ANALYSIS_SOURCE_MECHANICS_HOLD',message:h.reason,data:{nodeId:h.id}});
 if(source?.cii14GeometryReview){const lawHolds=new Set(sourceLawHolds.map(h=>h.id));for(const row of custody){const nodeId=row.owners.length===1?row.owners[0].id:null;
  if(row.status==='CONNECTED'&&row.restraintAssigned&&!lawHolds.has(nodeId))continue;
  geometry.diagnostics.push({severity:'warn',code:'CII14_SUPPORT_REVIEW_REQUIRED',message:row.recordId+': '+row.status+(row.restraintAssigned?' / source law requires review':' / restraint assignment requires review')+'. Inspect every source row; no missing value inferred.',data:{sourceRecordId:row.recordId,...(nodeId&&nodes[nodeId]?{nodeId}:{}),custodyStatus:row.status}});
 }}
 const supportHolds=authoredSupportHolds(nodes,verticalAxis,segments);
 for(const h of supportHolds)geometry.diagnostics.push({severity:'warn',code:'ANALYSIS_AUTHORED_SUPPORT_HOLD',message:h.id+': '+h.reason,data:{nodeId:h.id}});
 const custodyAuthority=sourceCustodyAuthority({...state,nodes:mapped.nodes},nodes,segments,scope,verticalAxis);
 const sourceCriticalHolds=[...custodyAuthority.holds];
 if(source?.legacyCiiUnrepresented?.length)sourceCriticalHolds.push('Unrepresented legacy CII rigid bodies require explicit source review.');
 if(format==='staged')sourceCriticalHolds.push('Staged source requires reviewed conversion before solving.');
 if(pendingUxml||pendingPcf)sourceCriticalHolds.push('Source support restraints are not fully assigned; review original source before solving.');
 if(source?.coordinateReconciliation||source?.bendRoundings)sourceCriticalHolds.push('Source coordinate or bend reconciliation requires review before solving.');
 if(sourceCriticalHolds.length)for(const message of new Set(sourceCriticalHolds))geometry.diagnostics.push({severity:'warn',code:'ANALYSIS_SOURCE_CRITICAL_HOLD',message});
 // Read-only source conflict evidence travels through the same handoff as all
 // other source diagnostics. No coordinate is moved or joined here.
 for(const row of source?.cii14GeometryReview?.coordinateDisagreements??[]){
  if(!nodes[row.nodeId]&&!nodes[row.referenceNodeId])continue;
  const nodeId=nodes[row.nodeId]?row.nodeId:row.referenceNodeId;
  geometry.diagnostics.push({severity:'warn',code:'CII14_STATION_COORDINATE_CONFLICT',message:'Station '+row.station+' has distinct source positions '+row.distanceMm.toPrecision(6)+' mm apart. Review exact source anchors in TopoFix; no automatic join.',data:{...row,nodeId}});
 }
 const scopedFittingMembers=source?.cii14GeometryReview?new Set(segments.map(m=>m.id)):null;
 if(scopedFittingMembers)for(const row of cii14FittingRows(state)){
  if(!['ELBOW','BEND','TEE'].includes(row.type)||row.reviewed)continue;
  const nodeId=row.nodeId&&nodes[row.nodeId]?row.nodeId:null,segmentId=row.liveMembers.find(id=>scopedFittingMembers.has(id))??null;
  if(scope!=='FULL_MODEL'&&!nodeId&&!segmentId)continue;
  geometry.diagnostics.push({severity:'warn',code:'CII14_FITTING_REVIEW_REQUIRED',message:row.type+' '+row.recordId+': '+(row.receipt?'reviewed geometry changed; re-open original source.':'original point fitting requires explicit geometry review.'),data:{...(nodeId?{nodeId}:segmentId?{segmentId}:{}),sourceRecordId:row.recordId}});
 }
 // Original converter omissions, not inferred replacement support laws.
 if(source?.cii14GeometryReview)for(const row of source.cii14GeometryReview.sourceIssues??[]){
  if(!row.actionable)continue;
  const live=liveCii14IssueWitness(row,nodes,segments,source.records??[]);
  if(scope!=='FULL_MODEL'&&!live.nodeIds.length&&!live.segmentIds.length)continue;
  geometry.diagnostics.push({severity:'warn',code:'CII14_NATIVE_SOURCE_ISSUE',message:row.code+': '+row.message,data:{sourceRecordId:row.id,nativeCode:row.code,category:row.category,...(live.nodeIds.length===1?{nodeId:live.nodeIds[0]}:{}),...(live.segmentIds.length===1?{segmentId:live.segmentIds[0]}:{})}});
 }
  const sourceDiagnostics=geometry.diagnostics.filter(d=>['CII14_NATIVE_SOURCE_ISSUE','CII14_SUPPORT_REVIEW_REQUIRED','CII14_FITTING_REVIEW_REQUIRED','CII14_STATION_COORDINATE_CONFLICT','ANALYSIS_SOURCE_REFERENCE_UNRESOLVED','ANALYSIS_SOURCE_SUPPORT_CUSTODY','ANALYSIS_AUTHORED_FITTING_REVIEW','ANALYSIS_AUTHORED_SUPPORT_HOLD','ANALYSIS_NEUTRAL_EXCHANGE_HOLD','ANALYSIS_SOURCE_MECHANICS_HOLD','ANALYSIS_SOURCE_CRITICAL_HOLD','ANALYSIS_REVIEWED_WALL_HOLD','ANALYSIS_REVIEWED_WATER_HOLD'].includes(d.code)||d.code.startsWith('SUPPORT_MAPPING_'));
 if(format&&scope==='FULL_MODEL')sourceDiagnostics.push(...(state.lastImportDiagnostics??state.diagnostics??[]).filter(d=>d.severity!=='info'));
 const settings={designTemperature,...(state.sketchCaseProfile?{sketchCaseProfile:state.sketchCaseProfile}:{}),sourceModelRevision:state.modelRevision??null,analysisScope:scope,sourceDiagnostics,supportReviewReceipt:reviewReceipt,...(format?{sourceCustodyWitness:{scope,expected:custodyAuthority.expected},sourceCriticalHolds:[...new Set(sourceCriticalHolds)]}:{}),
   ...(format?{sourceFormat:format,sourceOrientationReceipt:{sourceFrame:source.sourceFrame,appliedOrientation:source.appliedOrientation??null},deferRun:format==='staged'||pendingUxml||pendingPcf||Boolean(source.coordinateReconciliation||source.bendRoundings)}:{}),
   ...(unqualified.length||waterHolds.length||wallHolds.length||supportHolds.length||neutralHolds.length||sourceLawHolds.length||sourceCriticalHolds.length?{deferRun:true}:{}),
 };
 const input={nodes,segments,geometry,settings};
 if(scopeSeeds?.length&&bindScope)settings.scopeWitness={seeds:scopeSeeds,key:scopeInputKey(input)};
 return input;
}
function scopeInputKey({nodes,segments,settings}){
 const {sourceModelRevision:_revision,scopeWitness:_witness,...basis}=settings;
 return JSON.stringify({nodes,segments,basis});
}
export function witnessMatchesSketch(state,witness,verticalAxis){
 if(!witness?.seeds?.length)return false;
 const input=buildSketchAnalysisInput(state,'CONNECTED_SELECTION',{seeds:witness.seeds,verticalAxis,bindScope:false});
 return input.segments.length>0&&scopeInputKey(input)===witness.key;
}
function hasAssignedRestraint(node){
 return Boolean(node.supportType&&node.supportType!=='free'||node.support||Object.values(node.restraint??{}).some(Boolean));
}
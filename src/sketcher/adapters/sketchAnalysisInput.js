import {referenceReviewIndex,referenceEvidence} from '../commands/sourceReferenceReview.js';
import {connectionIndex} from '../commands/connectionIndex.js';
import {selectedNodeIds} from '../commands/nodePatchHistory.js';
import {sketcherToCanonicalGeometry} from '../../core/geometry/adapters/sketcherToCanonicalGeometry.js';
// Selection seeds whole actually connected systems; never cut a connected run
// or infer missing source-reference connections.
export function extractConnectedSystem(state){
 const index=connectionIndex(state.segments),seen=selectedNodeIds(state),queue=[...seen],spans=new Set();
 for(let i=0;i<queue.length;i++)for(const s of index.byNode.get(queue[i])||[]){
  spans.add(s.id);for(const id of [s.startNode,s.endNode])if(state.nodes[id]&&!seen.has(id)){seen.add(id);queue.push(id);}
 }
 return {nodes:Object.fromEntries(Object.entries(state.nodes).filter(([id])=>seen.has(id))),segments:state.segments.filter(s=>spans.has(s.id))};
}
export function buildSketchAnalysisInput(state,scope='FULL_MODEL'){
 const {nodes,segments}=scope==='CONNECTED_SELECTION'?extractConnectedSystem(state):state;
 const geometry=sketcherToCanonicalGeometry(nodes,segments,{source:'sketcher',unit:'mm',plane:state.workingPlane,designTemperature_F:state.designTemperature});
 const branches=new Set(segments.map(s=>s.properties?.sourceBranchId).filter(Boolean));
 const review=referenceReviewIndex(nodes,segments);
 for(const l of state.sourceModel?.links||[])if(l.status!=='exact'&&!referenceEvidence(review,l)&&(scope==='FULL_MODEL'||branches.has(l.branchId)||branches.has(l.targetBranchId)))geometry.diagnostics.push({severity:'warn',code:'ANALYSIS_SOURCE_REFERENCE_UNRESOLVED',message:l.branchId+' '+l.field+' '+l.reference+' remains unresolved; no analytical connection inferred.'});
 geometry.summary={...geometry.summary,analysisScope:scope,sourceModelRevision:state.modelRevision??null};
 return {nodes,segments,geometry,settings:{designTemperature:state.designTemperature,sourceModelRevision:state.modelRevision??null,analysisScope:scope,sourceDiagnostics:geometry.diagnostics.filter(d=>d.code==='ANALYSIS_SOURCE_REFERENCE_UNRESOLVED')}};
}

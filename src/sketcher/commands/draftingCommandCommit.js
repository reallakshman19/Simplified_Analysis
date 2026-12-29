import {validateSketchTopology} from '../topology/validateSketchTopology.js';
import {appendHistory} from './historyRetention.js';
import {captureNodePatch} from './nodePatchHistory.js';

// A rejected command can report diagnostics but can never install its candidate.
export function draftingCommandCommit(current,result){
  const diagnosticState={topologyDiagnostics:result?.diagnostics||[],lastDraftingCommand:result?.command||null,
    topologyValidationSummary:result?.meta?.validationSummary||null,showTopologyDiagnostics:true};
  if(!result?.ok)return diagnosticState;
  const nodes=result.nodes??current.nodes,segments=result.segments??current.segments;
  if(nodes===current.nodes&&segments===current.segments)return diagnosticState;
  if(!validateSketchTopology(nodes,segments).ok||diagnosticState.topologyDiagnostics.some(d=>d.severity==='error')){
    return {...diagnosticState,topologyDiagnostics:[...diagnosticState.topologyDiagnostics,{severity:'error',code:'TRANSACTION_REFUSED',message:'Invalid candidate not committed.'}]};
  }
  let inverse;
  if(segments===current.segments&&Object.keys(nodes).length===Object.keys(current.nodes).length&&Object.keys(nodes).every(id=>Object.hasOwn(current.nodes,id))){
    inverse=captureNodePatch(current.nodes,Object.keys(nodes).filter(id=>nodes[id]!==current.nodes[id]));
  }else{
    // Legacy topology repair is rare: snapshot preserves source and exact node
    // order. SK-06 can replace it with an order-aware sparse inverse.
    inverse={nodes:structuredClone(current.nodes),segments:structuredClone(current.segments),sourceModel:current.sourceModel??null,
      sourceDiagnosticState:{lastImportDiagnostics:current.lastImportDiagnostics??[],importWarnings:current.importWarnings??[],topologyDiagnostics:current.topologyDiagnostics??null}};
  }
  if(!inverse)return diagnosticState;
  const selectedNodeId=Object.hasOwn(nodes,current.selectedNodeId)?current.selectedNodeId:null;
  const segmentIds=new Set(segments.map(s=>s.id));
  return {...diagnosticState,nodes,segments,selectedNodeId,selectedSegmentId:segmentIds.has(current.selectedSegmentId)?current.selectedSegmentId:null,
    selectedItems:{nodes:current.selectedItems.nodes.filter(id=>Object.hasOwn(nodes,id)),segments:current.selectedItems.segments.filter(id=>segmentIds.has(id))},
    snapNodeId:null,transformPreview:null,
    history:{past:appendHistory(current.history.past,inverse,current.historyLimit),future:[]}};
}

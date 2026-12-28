import {Cii14FittingReviewPanel} from './Cii14FittingReviewPanel.jsx';
import {Cii14OriginalIssueReview} from './Cii14NativeReviewPanel.jsx';
import {UxmlPhysicalProjectionReview} from './UxmlPhysicalProjectionReview.jsx';
import {StagedSourceTopologyReview} from './StagedSourceTopologyReview.jsx';
import {TopoFixInventory} from "./TopoFixInventory.jsx";
import {SourceReferenceReview} from './SourceReferenceReview.jsx';
import React,{useMemo,useState} from 'react';
import {useSketchStore} from './SketcherStore';
import {SourceSupportReview} from './SourceSupportReview.jsx';
import {referenceReviewIndex,liveReferenceState} from './commands/sourceReferenceReview.js';
import {branchIndex} from './modelBranchIndex.js';
export function ModelExplorer({issueTarget,scope,onSelect,onIsolate,onShowAll,onFocusTopology,topologyOverlay,onTopologyOverlay,onTopologyGhost}){
  const nodes=useSketchStore(s=>s.nodes),segments=useSketchStore(s=>s.segments),source=useSketchStore(s=>s.sourceModel);
  const [query,setQuery]=useState(''),[page,setPage]=useState(0);
  const index=useMemo(()=>branchIndex(nodes,segments,source),[nodes,segments,source]);
  const filtered=useMemo(()=>[...index.values()].filter(b=>(b.id+' '+b.name).toLowerCase().includes(query.trim().toLowerCase())),[index,query]);
  const links=useMemo(()=>{const m=new Map();if(!source?.links?.length)return m;const review=referenceReviewIndex(nodes,segments);for(const l of source.links){const live=liveReferenceState(nodes,segments,l,review);if(live.status.startsWith('CONNECTED_'))continue;const a=m.get(l.branchId)||[];a.push({...l,liveStatus:live.status});m.set(l.branchId,a);}return m;},[source,nodes,segments]);
  const pageSize=20, pageCount=Math.max(1,Math.ceil(filtered.length/pageSize)),current=Math.min(page,pageCount-1);
  return <section className="h-full flex flex-col min-h-0 overflow-y-auto gap-2 p-2 text-xs text-slate-200" aria-label="Model explorer">
    <div className="font-semibold text-sm">Model explorer</div>
    <div data-testid="sketcher-branch-count">{index.size} {[...index.keys()].every(k=>k.startsWith("line:"))&&index.size?"lines":"source branches"} · {segments.length} segments</div>
    <TopoFixInventory overlay={topologyOverlay} onOverlay={onTopologyOverlay} onGhost={onTopologyGhost} onFocus={onFocusTopology} issueTarget={issueTarget?.owner==="Sketcher TopoFix"?issueTarget:null}/>
    <SourceSupportReview issueTarget={issueTarget?.code==="ANALYSIS_SOURCE_SUPPORT_CUSTODY"?issueTarget:null}/>
    {source?.cii14GeometryReview?<><Cii14FittingReviewPanel issueTarget={issueTarget} onFocus={()=>onFocusTopology?.(null)}/><Cii14OriginalIssueReview issueTarget={issueTarget} onFocus={onFocusTopology}/></>:<UxmlPhysicalProjectionReview/>}<StagedSourceTopologyReview/><SourceReferenceReview issueTarget={issueTarget?.code==="ANALYSIS_SOURCE_REFERENCE_UNRESOLVED"?issueTarget:null}/>
    <input aria-label="Search branches" className="ws-input w-full" placeholder="Branch ID or name" value={query} onChange={e=>{setQuery(e.target.value);setPage(0);}}/>
    <button className="ws-btn ws-btn-sm" onClick={onShowAll} data-testid="sketcher-show-all-branches">Show all branches</button>
    {scope&&<div className="text-sky-300 break-words" role="status">Isolated: {index.get(scope)?.name??scope}</div>}
    <div className="flex-1 min-h-24 overflow-y-auto space-y-1">
      {!filtered.length&&<p className="text-slate-400">{index.size?'No matching branches.':'No source branch metadata. Use Commands to import a staged model.'}</p>}
      {filtered.slice(current*pageSize,(current+1)*pageSize).map(b=><div key={b.id} className={'rounded border p-1.5 '+(scope===b.id?'border-sky-500 bg-sky-950':'border-slate-700')}>
        <div className="font-medium break-words" title={b.name}>{b.name}</div>
        <div className="text-slate-400">{b.id} · {b.segmentIds.size} spans · {b.nodeIds.size} nodes</div>
        {!!links.get(b.id)?.length&&<details className="text-amber-200"><summary>{links.get(b.id).length} unresolved / mismatched references</summary>{links.get(b.id).map((l,i)=><div className="break-words" key={i}>{l.field}: {l.reference} — {l.liveStatus} (source: {l.status}){l.targetBranchId&&<div>Target: {l.targetBranchId}{l.targetRecordId?' / '+l.targetRecordId:''}</div>}{l.sourcePortCoordinate&&<div>Source port: {l.sourcePortCoordinate.join(', ')} mm; {l.sourceNode?'source node found':'source port missing'} / {l.targetNode?'target node found':'target port missing'}</div>}{l.canonicalSourceNode&&<div>Current source: {nodes[l.canonicalSourceNode]?.pos?.join(', ')??'deleted'} mm ({l.canonicalSourceNode})</div>}{l.canonicalTargetNode&&<div>Current target: {nodes[l.canonicalTargetNode]?.pos?.join(', ')??'deleted'} mm ({l.canonicalTargetNode})</div>}{!!l.nearestReferencedPorts?.length&&<div>Nearest ports of explicitly referenced object (not joined): {l.nearestReferencedPorts.map(port=><div key={port.id}>{port.canonicalId}: {port.distanceMm.toFixed(3)} mm</div>)}</div>}{l.candidateTargets&&<div>{l.candidateTargets.length} explicit candidates</div>}</div>)}</details>}
        <div className="flex gap-1 mt-1"><button className="ws-btn ws-btn-sm flex-1" data-testid={'sketcher-select-branch-'+b.id} onClick={()=>onSelect(b.id)}>Select</button><button className="ws-btn ws-btn-sm flex-1" data-testid={'sketcher-isolate-branch-'+b.id} onClick={()=>onIsolate(b.id)}>Isolate</button></div>
      </div>)}
    </div>
    <div className="flex items-center justify-between gap-1"><button className="ws-btn ws-btn-sm" disabled={current===0} onClick={()=>setPage(current-1)}>Previous</button><span>{current+1}/{pageCount}</span><button className="ws-btn ws-btn-sm" disabled={current+1>=pageCount} onClick={()=>setPage(current+1)}>Next</button></div>
  </section>;
}

import React,{useEffect,useMemo,useState} from 'react';
import {CataloguePanel} from './CataloguePanel.jsx';
import {ContextExactEditor} from './ContextExactEditor.jsx';
import {SupportPlacementPanel} from './SupportPlacementPanel.jsx';
import {useSketchStore} from './SketcherStore.js';
import {connectionIndex,rigidSpan} from './commands/connectionIndex.js';
import {stationWitness,commitStation} from './commands/routeStation.js';
import {fitPhysicalElbowAtNode} from './commands/quickElbowFit.js';
export function ContextActions({overlayRef,inspect,compact=false,onGhost}){
 const selectedNodeId=useSketchStore(s=>s.selectedNodeId),selectedSegmentId=useSketchStore(s=>s.selectedSegmentId),
  tool=useSketchStore(s=>s.activeTool),mode=useSketchStore(s=>s.interactionMode),nodes=useSketchStore(s=>s.nodes),segments=useSketchStore(s=>s.segments),
  picked=useSketchStore(s=>s.selectedStation),epoch=useSketchStore(s=>s.interactionEpoch),revision=useSketchStore(s=>s.modelRevision);
 const [action,setAction]=useState(null),[datum,setDatum]=useState('start'),[distance,setDistance]=useState(''),[preview,setPreview]=useState(null),[message,setMessage]=useState(''),[exact,setExact]=useState(null);
 const span=useMemo(()=>connectionIndex(segments).byId.get(selectedSegmentId),[segments,selectedSegmentId]);
 const node=nodes[selectedNodeId],a=span&&nodes[span.startNode]?.pos,b=span&&nodes[span.endNode]?.pos,length=a&&b?Math.hypot(...b.map((v,i)=>v-a[i])):null;
 const isCornerNode=useMemo(()=>Boolean(node&&segments.filter(s=>s.startNode===selectedNodeId||s.endNode===selectedNodeId).length===2),[node,segments,selectedNodeId]);
 useEffect(()=>{setAction(null);setPreview(null);setMessage('');setDatum('start');setDistance('');setExact(null);},[selectedNodeId,selectedSegmentId,nodes,segments,epoch]);
 if(mode==='view'||tool!=='select'||(!node&&!span))return null;
 const startRoute=id=>{const s=useSketchStore.getState();if(!s.nodes[id]||s.nodes[id].meta?.internalPort||s.nodes[id].meta?.catalogueTeeGroup){setMessage('Internal fitting ports cannot start a route.');return;}s.setActiveTool('draw_pipe');s.commitRoutePoint(s.nodes[id].pos,id);};
 const choose=kind=>{
  setExact(null);
  if(compact&&kind==='fitting'){setAction('catalogue');setPreview(null);return;}
  if(node){
   if(kind==='pipe')startRoute(selectedNodeId);
   else if(compact&&kind==='support'&&!node.meta?.uxmlSupportRecords?.length&&!node.meta?.sourceSupportRecords?.length&&!node.meta?.sourceSupportEvidence?.length&&(node.type==='free'||node.meta?.authoredSupport)){setAction('node-support');setPreview(null);}
   else inspect(kind);return;
  }
  if(kind==='fitting'||kind==='branch'){inspect(kind);return;}
  if(!span||rigidSpan(span)){setMessage('Select a straight pipe station.');return;}
  const s=useSketchStore.getState(),w=picked?.segmentId===span.id?stationWitness(s,span.id,{hit:picked.hit}):null;
  setDatum('start');setDistance(w?String(Number(w.distanceMm.toFixed(6))):'');setAction(kind);setPreview(null);setMessage('');
 };
 const review=()=>{const s=useSketchStore.getState(),w=distance.trim()?stationWitness(s,selectedSegmentId,{distanceMm:Number(distance),datum}):null;setPreview(w);setMessage(w?'Preview shared station. No geometry changed.':'Enter a distance inside the live straight pipe.');};
 const apply=()=>{const s=useSketchStore.getState(),tx=commitStation(s,preview);if(!tx){setMessage('Station preview stale; review again.');setPreview(null);return;}useSketchStore.setState(tx);if(action==='pipe')startRoute(tx.selectedNodeId);else inspect('support');setAction(null);setPreview(null);};
 const fitPhysicalElbow=async()=>{
  const s=useSketchStore.getState();
  const res=await fitPhysicalElbowAtNode(s,selectedNodeId);
  if(res.ok){useSketchStore.setState(res.patch);setMessage(res.message);}
  else setMessage(res.message);
 };
 return <div ref={overlayRef} data-testid="sketcher-context-actions" role="group" aria-label="Selected geometry context actions" className="absolute z-30 rounded border border-sky-700/90 bg-slate-900/95 backdrop-blur-sm text-xs px-2 py-1.5 shadow-lg max-w-[320px] max-h-[calc(100%-24px)] overflow-y-auto" style={{left:10,top:10,...(compact?{width:320,maxWidth:'calc(100% - 20px)'}:{maxWidth:278})}} onPointerDown={e=>e.stopPropagation()}>
   <div className="flex items-center justify-between gap-2 mb-1">
     <div className="text-sky-200 font-semibold truncate">{selectedNodeId||selectedSegmentId}</div>
     <button type="button" title="Dismiss selection card" aria-label="Dismiss selection card" className="text-slate-400 hover:text-slate-100 px-1" onClick={()=>useSketchStore.getState().clearSelection()}>×</button>
   </div>
   <div className="flex gap-1 flex-wrap">
   {['pipe','support','fitting',...(span&&!rigidSpan(span)?['branch']:[])].map(k=><button key={k} data-testid={'sketcher-context-'+k} className="ws-btn ws-btn-sm" onClick={()=>choose(k)}>{k==='pipe'?'+ Pipe':k==='support'?'+ Support':k==='branch'?'+ Branch':'+ Fitting'}</button>)}
   {isCornerNode&&<button type="button" data-testid="sketcher-context-fit-elbow" title="Fit physical LR elbow at this corner using verified catalogue C2E" className="ws-btn ws-btn-sm ws-btn-primary" onClick={fitPhysicalElbow}>Fit Elbow</button>}</div>
   <div className="flex gap-1 flex-wrap mt-1">{(node?[['move','Move XYZ']]:span&&!rigidSpan(span)?[['split','Split'],['resize','Length'],['reroute','Offset']]:[]).map(([kind,label])=><button key={kind} data-testid={'sketcher-context-exact-'+kind} className="ws-btn ws-btn-sm" onClick={()=>{setAction(null);setPreview(null);setExact(kind);}}>{label}</button>)}</div>
   {exact&&<ContextExactEditor key={exact+':'+(selectedNodeId||selectedSegmentId)+':'+revision} kind={exact} id={selectedNodeId||selectedSegmentId} onClose={()=>setExact(null)}/>}
   {compact&&action==='catalogue'&&<div data-testid="compact-fitting-panel"><button className="ws-btn ws-btn-sm" onClick={()=>setAction(null)}>Close fit editor</button><CataloguePanel onGhost={onGhost}/></div>}
   {compact&&action==='node-support'&&node&&<div data-testid="compact-support-panel"><button className="ws-btn ws-btn-sm" onClick={()=>setAction(null)}>Close support editor</button><SupportPlacementPanel key={selectedNodeId} target={{nodeId:selectedNodeId,...(node.meta?.authoredSupport?{replaceReviewed:true}:{})}} initialReview={node.meta?.authoredSupport} onApplied={()=>setAction(null)}/></div>}
   {['pipe','support'].includes(action)&&length!=null&&<div className="grid gap-1 mt-1" data-testid="sketcher-station-ruler">
     <span>Physical straight length: {length.toFixed(3)} mm</span>
     <label>Datum <select aria-label="Station datum" className="ws-input" value={datum} onChange={e=>{setDatum(e.target.value);setPreview(null);}}><option value="start">Start</option><option value="end">End</option></select></label>
     <input aria-label="Exact station distance mm" className="ws-input" type="number" step="any" value={distance} onChange={e=>{setDistance(e.target.value);setPreview(null);}}/>
     <button className="ws-btn ws-btn-sm" onClick={review}>Preview station</button>
     {preview&&<p data-testid="station-preview">XYZ {preview.position.map(v=>v.toFixed(3)).join(' / ')} mm · start {preview.distanceMm.toFixed(3)} · end {preview.fromEndMm.toFixed(3)}</p>}
     <button className="ws-btn ws-btn-sm ws-btn-primary" disabled={!preview} onClick={apply}>Apply station</button>
     {action==='support'&&preview&&<details><summary>Place physical support in one edit</summary><SupportPlacementPanel key={selectedSegmentId+':'+datum+':'+distance} target={{segmentId:selectedSegmentId,distanceMm:Number(distance),datum}} onApplied={()=>{inspect('support');setAction(null);setPreview(null);}}/></details>}
     <button className="ws-btn ws-btn-sm" onClick={()=>{setAction(null);setPreview(null);}}>Cancel station</button>
   </div>}
   {!!message&&<div role="status">{message}</div>}
 </div>;
}

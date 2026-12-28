import {recordUiRepair} from './adapters/recordUiRepair.js';
import React,{useMemo,useState} from 'react';
import {useSketchStore} from './SketcherStore.js';
import {stagedTopologyInventory,previewStagedProjection,commitStagedProjection} from './adapters/stagedSourceTopology.js';
import {downloadTextFile} from '../core/pcfx/pcfxFileUtils.js';
export function StagedSourceTopologyReview(){
 const source=useSketchStore(s=>s.sourceModel),[open,setOpen]=useState(false);
 if(source?.schema!=='inputxml-managed-stage/v1')return null;
 return <section className="border border-slate-700 rounded p-1"><button className="ws-btn ws-btn-sm w-full" aria-expanded={open} onClick={()=>setOpen(x=>!x)}>Source topology · generator review</button>{open&&<Review/>}</section>;
}
function Review(){
 const nodes=useSketchStore(s=>s.nodes),segments=useSketchStore(s=>s.segments),sourceModel=useSketchStore(s=>s.sourceModel),mode=useSketchStore(s=>s.interactionMode);
 const [chosen,setChosen]=useState([]),[query,setQuery]=useState(''),[kind,setKind]=useState('candidates'),[page,setPage]=useState(0),[preview,setPreview]=useState(null),[message,setMessage]=useState('');
 const audit=useMemo(()=>stagedTopologyInventory({nodes,segments,sourceModel},7),[nodes,segments,sourceModel]);
 if(!audit)return null;
 const candidates=audit.candidates,eligible=new Set(candidates.map(r=>r.id)),selected=chosen.filter(id=>eligible.has(id));
 const rows=audit[kind]||[],text=r=>kind==='candidates'?r.id+' · '+r.kind+' · '+r.lengthMm.toFixed(3)+' mm':(r.key??r.recordId??r.id??[r.a,r.b].join(' / '))+' · '+(r.classification??r.status)+' '+(r.detail??'');
 const filtered=rows.filter(r=>text(r).toLowerCase().includes(query.toLowerCase())),maxPage=Math.max(0,Math.ceil(filtered.length/12)-1),p=Math.min(page,maxPage);
 const current=preview&&preview.nodes===nodes&&preview.segments===segments&&preview.sourceModel===sourceModel&&JSON.stringify(preview.ids)===JSON.stringify(selected);
 const focus=r=>{const ids=[r.sourceNode,r.centerNode,r.runStart,r.runEnd,r.a,r.b,...(r.nodeIds??[]),r.id].filter(id=>nodes[id]);useSketchStore.setState({selectedNodeId:null,selectedSegmentId:null,selectedItems:{nodes:[...new Set(ids)],segments:[]},activeTool:'select'});};
 const setSelection=ids=>{setChosen(ids);setPreview(null);};
 const prepare=()=>{const v=previewStagedProjection(useSketchStore.getState(),selected);setPreview(v);setMessage(v?'Review the source-coordinate projection before applying. No existing coordinate moves.':'No eligible projection for the selected live source rows.');};
 const apply=()=>{const before=useSketchStore.getState(),tx=current&&commitStagedProjection(before,preview);if(!tx){setMessage('Stale or invalid source projection. Preview again.');setPreview(null);return;}useSketchStore.setState(tx);recordUiRepair(before,'Staged source geometry projection',preview.receipts);setSelection([]);setMessage('Source projection applied as one undoable edit. Geometry only; analysis remains HOLD.');};
 return <div data-testid="sk15-source-review" className="space-y-1 text-[11px] max-h-[60vh] overflow-y-auto">
 <p>{audit.totals.groups} groups · {audit.totals.orphans} orphans · {audit.totals.nearby} close pairs · {audit.totals.ends} ends</p>
 <p>{audit.totals.references} branch boundary fields · {audit.totals.crefs} component CREFs · {candidates.length} source-backed candidates.</p>
 <p>Only reciprocal original records and exact source ports. Point instruments attach without a pipe. No proximity joins or solver assumptions.</p>
 <select aria-label="Source topology inventory kind" className="ws-input w-full" value={kind} onChange={e=>{setKind(e.target.value);setPage(0);setQuery('');}}>{['candidates','references','crefs','groups','ends','orphans','nearby','custody'].map(k=><option key={k}>{k}</option>)}</select>
 <input aria-label="Find source topology row" className="ws-input w-full" value={query} onChange={e=>{setQuery(e.target.value);setPage(0);}}/>
 {kind==='candidates'&&mode==='edit'&&<><button className="ws-btn ws-btn-sm" onClick={()=>setSelection([...new Set([...selected,...filtered.map(x=>x.id)])])}>Select filtered source rows ({filtered.length})</button><button className="ws-btn ws-btn-sm" onClick={()=>setSelection([])}>Clear selection</button></>}
 <div className="max-h-48 overflow-auto">{filtered.slice(p*12,(p+1)*12).map((r,i)=><div key={r.key??r.id??r.recordId??i} className="border-t border-slate-700 py-1">
 {kind==='candidates'&&mode==='edit'&&<input type="checkbox" aria-label={'Select '+r.id} checked={selected.includes(r.id)} onChange={e=>setSelection(e.target.checked?[...selected,r.id]:selected.filter(id=>id!==r.id))}/>}
 <span className="break-all">{text(r)}</span> <button className="ws-btn ws-btn-sm" onClick={()=>focus(r)}>Focus</button>
 {kind==='candidates'&&<p>{r.center.join(' / ')} → {r.port.join(' / ')} mm</p>}{r.witness&&<p>Ordered source-port residual: {r.witness.distanceMm.toFixed(6)} mm{r.witness.boundaryRecordId?' · '+r.witness.boundaryRecordId+' '+r.witness.portField:''}</p>}</div>)}</div>
 <div className="flex justify-between"><button className="ws-btn ws-btn-sm" disabled={!p} onClick={()=>setPage(p-1)}>Previous</button><span>{p+1}/{maxPage+1}</span><button className="ws-btn ws-btn-sm" disabled={p===maxPage} onClick={()=>setPage(p+1)}>Next</button></div>
 {mode==='edit'&&<button className="ws-btn w-full" disabled={!selected.length} onClick={prepare}>Preview source projection ({selected.length})</button>}
 {current&&<div data-testid="sk15-source-preview"><p>{preview.receipts.length} source records · groups {preview.groupsBefore} → {preview.groupsAfter} · {preview.orphansAfter} remaining orphans · {preview.segmentDelta} net fitting legs</p><p>Original coordinates and support custody unchanged. Geometry only; no mechanical qualification.</p><button className="ws-btn w-full" disabled={mode!=='edit'} onClick={apply}>Apply reviewed source projection</button></div>}
 <button className="ws-btn ws-btn-sm w-full" onClick={()=>downloadTextFile('staged-source-topology-review.json',JSON.stringify(audit,null,2),'application/json')}>Export source topology audit</button>
 <p role="status">{message}</p></div>;
}

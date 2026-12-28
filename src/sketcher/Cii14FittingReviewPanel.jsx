import {verifyCii14NativeReview} from '../core/geometry/adapters/cii14NativeReview.js';
import {recordUiRepair} from './adapters/recordUiRepair.js';
import React,{useState,useEffect,useMemo} from 'react';
import {useSketchStore} from './SketcherStore.js';
import {cii14FittingRows,previewCii14Fitting,commitCii14Fitting} from './adapters/cii14FittingReview.js';
import {previewCii14FittingGroup,commitCii14FittingGroup} from './adapters/cii14FittingGroupReview.js';
const xyz=p=>p?.join(' / ')??'Missing';
function FittingDiagram({receipt:r}){
 // Local bend plane: original two tangent axes plus exact circular arc.
 const scale=100/r.radiusMm;
 return <svg role="img" aria-label="Original corner and proposed circular elbow" viewBox="0 0 160 160" className="w-full max-h-36 bg-slate-950"><path d="M 15 15 H 115 V 115" fill="none" stroke="#94a3b8" strokeDasharray="5 3" strokeWidth="2"/><path d="M 15 15 A 100 100 0 0 1 115 115" fill="none" stroke="#22c55e" strokeWidth="4"/><circle cx="15" cy="15" r="4" fill="#facc15"/><circle cx="115" cy="115" r="4" fill="#facc15"/><text x="22" y="12" fill="white" fontSize="10">EP1</text><text x="118" y="110" fill="white" fontSize="10">EP2</text><text x="118" y="12" fill="#94a3b8" fontSize="10">CP</text><text x="15" y="145" fill="#22c55e" fontSize="10">R {100/scale} mm · local plane</text></svg>;
}
function GroupReview({rows}){
 const source=useSketchStore(s=>s.sourceModel),revision=useSketchStore(s=>s.modelRevision),mode=useSketchStore(s=>s.interactionMode),[selected,setSelected]=useState([]),[far,setFar]=useState(false),[rounding,setRounding]=useState(false),[nativeStations,setNativeStations]=useState(false),[preview,setPreview]=useState(null),[status,setStatus]=useState('');
 const candidates=rows.filter(r=>['ELBOW','BEND'].includes(r.type)&&!r.receipt);
 useEffect(()=>{setSelected([]);setFar(false);setRounding(false);setNativeStations(false);setPreview(null);setStatus('');},[source?.rawText]);
 const current=preview?.baseSource===source&&preview?.revision===revision;
 return <details data-testid="cii14-fitting-group-review" className="border border-slate-700 p-1"><summary>Atomic original elbow group</summary>
 <p>Review shared cutbacks together; exact existing tangent stations are reused, fully consumed straight legs are accounted for. Source mechanics remain HOLD.</p>
 <button className="ws-btn ws-btn-sm" onClick={()=>{setSelected(candidates.map(r=>r.recordId));setPreview(null);}}>Select all original unreviewed elbows</button>
 {candidates.map(r=><label key={r.recordId} className="block"><input type="checkbox" checked={selected.includes(r.recordId)} onChange={e=>{setSelected(v=>e.target.checked?[...v,r.recordId]:v.filter(x=>x!==r.recordId));setPreview(null);}}/> {r.recordId} · {r.angle??'?'}° · R {r.radiusMm??'?'} mm{r.protected?' · protected corner':''}</label>)}
 <label className="block"><input type="checkbox" checked={far} onChange={e=>{setFar(e.target.checked);setPreview(null);}}/> Include only explicitly source-identified far-tangent support relocation</label>
 <label className="block"><input type="checkbox" checked={rounding} onChange={e=>{setRounding(e.target.checked);setPreview(null);}}/> Include explicitly reviewed tangent station roundoff corrections (≤ 0.002 mm; protected stations require native corroboration)</label>
 <label className="block"><input type="checkbox" checked={nativeStations} onChange={e=>{setNativeStations(e.target.checked);setPreview(null);}}/> Retain verified native bend-end force/restraint station evidence at physical far tangent (no load transfer)</label>
 <button className="ws-btn ws-btn-sm" disabled={!selected.length||mode!=='edit'} onClick={async()=>{const state=useSketchStore.getState(),native=await verifyCii14NativeReview(state.sourceModel.rawText);if(useSketchStore.getState().sourceModel!==state.sourceModel)return;const p=previewCii14FittingGroup(state,selected,{relocateFarSupports:far,relocateRoundingStations:rounding,native:nativeStations||rounding||candidates.some(r=>selected.includes(r.recordId)&&r.angle!==90)?native:null,retainNativeStations:nativeStations});setPreview(p.ok?p:null);setStatus(p.ok?'Atomic group geometry preview only.':p.reason);}}>Preview original elbow group</button>
 {current&&<div data-testid="cii14-fitting-group-preview"><p>{preview.receipts.length} circular elbows · {Object.keys(preview.nodes).length} working nodes · {preview.segments.length} members.</p>
 {preview.changes.map(x=><p key={x.id}>{x.id}: {x.oldLengthMm.toFixed(6)} → {x.newLengthMm.toFixed(6)} mm{x.consumed?' · fully consumed straight leg accounted for':''}</p>)}
 {preview.nativeStations?.map(x=><p key={x.recordId}>Native station {x.station} → physical far tangent {xyz(x.farTangent)} · {x.records.length} original force/restraint records · {x.aliasOnly?'coincident station alias only':'station identity retained'} · mechanics HOLD.</p>)}
 {preview.roundingMoves?.map(x=><p key={x.nodeId}>Station {x.station} ({x.nativeStationEvidence?.length?"native protected evidence":"free"}): {xyz(x.before)} → {xyz(x.after)} mm · correction {x.correctionMm.toFixed(6)} mm · adjacent {x.adjacentMemberId}</p>)}
 {preview.receipts.filter(x=>x.angleDegrees).map(x=><p key={x.recordId}>{x.recordId} · {x.angleDegrees}° · exact R {x.radiusMm} mm · source port correction {Math.max(...x.portCorrectionMm).toFixed(6)} mm.</p>)}
 {preview.moved.map(x=><p key={x.nodeId}>Support station {x.station}: corner {xyz(x.originalCorner)} → physical far tangent {xyz(x.farTangent)} mm.</p>)}
 <p>One explicit working-model transaction; original source unchanged. No engineering solve release.</p>
 <button className="ws-btn ws-btn-primary" onClick={()=>{const before=useSketchStore.getState(),tx=commitCii14FittingGroup(before,preview);if(tx){useSketchStore.setState(tx);recordUiRepair(before,'CII14 original elbow group',preview.receipts);setStatus('Applied reviewed elbow group. Undo edit is available.');}else setStatus('Stale group preview; no change.');setPreview(null);}}>Apply reviewed elbow group</button><button className="ws-btn" onClick={()=>{setPreview(null);setStatus('Cancelled group preview.');}}>Cancel elbow group preview</button></div>}
 {status&&<p role="status">{status}</p>}</details>;
}
export function Cii14FittingReviewPanel({issueTarget,onFocus}){
 const source=useSketchStore(s=>s.sourceModel),nodes=useSketchStore(s=>s.nodes),segments=useSketchStore(s=>s.segments),revision=useSketchStore(s=>s.modelRevision),mode=useSketchStore(s=>s.interactionMode);
 const [open,setOpen]=useState(false),[filter,setFilter]=useState(''),[selected,setSelected]=useState(''),[preview,setPreview]=useState(null),[status,setStatus]=useState('');
 const rows=useMemo(()=>open?cii14FittingRows({sourceModel:source,nodes,segments}):[],[source,nodes,segments,open]);
 useEffect(()=>{if(issueTarget?.code==='CII14_FITTING_REVIEW_REQUIRED'){setOpen(true);setFilter(issueTarget.evidence?.sourceRecordId??'');setSelected(issueTarget.evidence?.sourceRecordId??'');}},[issueTarget]);
 if(!source?.cii14GeometryReview)return null;
 const visible=rows.filter(r=>[r.recordId,r.type].join(' ').toLowerCase().includes(filter.toLowerCase())),row=rows.find(r=>r.recordId===selected);
 const current=preview?.ok&&preview.baseNodes===nodes&&preview.baseSegments===segments&&preview.baseSource===source&&preview.revision===revision;
 function focus(){if(!row)return;const s=useSketchStore.getState();s.setSelectedNodeId(null);s.setSelectedSegmentId(null);s.setSelectedItems({nodes:row.nodeId?[row.nodeId]:[],segments:row.liveMembers.filter(id=>segments.some(m=>m.id===id))});onFocus?.();}
 return <details open={open} onToggle={e=>setOpen(e.currentTarget.open)} className="border border-slate-700 rounded shrink-0 p-1" data-testid="cii14-fitting-review"><summary>CII14 source fitting review</summary>{open&&<div className="space-y-1">
 <p>{rows.length} source fitting records · {rows.filter(r=>r.reviewed).length} reviewed geometry only. Original source is BLOCKED.</p>
 <input aria-label="Find source fitting" value={filter} className="ws-input w-full" onChange={e=>setFilter(e.target.value)}/>
 <select aria-label="Source fitting record" className="ws-input w-full" value={selected} onChange={e=>{setSelected(e.target.value);setPreview(null);setStatus('');}}><option value="">Select fitting</option>{visible.map(r=><option key={r.recordId} value={r.recordId}>{r.type} · {r.recordId}</option>)}</select>
 {row&&<div className="break-all"><p>{row.type} · {row.recordId}</p><p>CP: {xyz(row.corner)} mm</p><p>EP1: {xyz(row.ports[0])} mm</p><p>EP2: {xyz(row.ports[1])} mm</p>{row.ports[2]&&<p>BP: {xyz(row.ports[2])} mm</p>}<p>Declared angle: {row.angle??'Missing'}° · R {row.radiusMm??'Missing'} mm</p>{row.tangentLengths&&<p>Tangents: {row.tangentLengths.map(x=>x.toPrecision(8)).join(' / ')} mm</p>}<p>Working members: {row.liveMembers.join(', ')||'None'}</p>{row.receipt&&!row.reviewed&&<p className="text-amber-300">Reviewed geometry changed. Undo or reopen the original source; analysis HOLD.</p>}{row.protected&&<p className="text-amber-300">Protected support/boundary at corner. No cutback.</p>}<button className="ws-btn ws-btn-sm" onClick={focus}>Focus fitting</button><button className="ws-btn ws-btn-sm" disabled={mode!=='edit'||!!row.receipt} onClick={()=>{const p=previewCii14Fitting(useSketchStore.getState(),row.recordId);setPreview(p.ok?p:null);setStatus(p.ok?'Geometry preview only. No edit applied.':p.reason);if(p.ok)focus();}}>Preview selected fitting</button></div>}
 {current&&<div data-testid="cii14-fitting-preview"><FittingDiagram receipt={preview.receipt}/><p>Arc length {preview.receipt.arcLengthMm.toFixed(6)} mm</p>{preview.receipt.members.map(m=><p key={m.id}>{m.id}: {m.oldLengthMm.toFixed(6)} → {m.newLengthMm.toFixed(6)} mm</p>)}<p>Raw source and support positions preserved. Mechanical analysis remains HOLD.</p><button className="ws-btn ws-btn-primary w-full" disabled={mode!=='edit'} onClick={()=>{const before=useSketchStore.getState(),tx=commitCii14Fitting(before,preview);if(tx){useSketchStore.setState(tx);recordUiRepair(before,'CII14 selected fitting',[preview.receipt]);setStatus('Applied reviewed fitting geometry. Recheck or Undo edit.');}else setStatus('Stale or refused preview. No edit applied.');setPreview(null);}}>Apply selected fitting</button><button className="ws-btn w-full" onClick={()=>{setPreview(null);setStatus('Preview cancelled. No edit applied.');}}>Cancel fitting preview</button></div>}
 {status&&<p role="status">{status}</p>}
 <GroupReview rows={rows}/>
 </div>}</details>;
}

import {recordUiRepair} from './adapters/recordUiRepair.js';
import React,{useEffect,useMemo,useState} from 'react';
import {useSketchStore} from './SketcherStore.js';
import {previewCii14MicroSpan,commitCii14MicroSpan} from './adapters/cii14MicroSpanReview.js';
export default function Cii14MicroSpanReviewPanel(){
 const source=useSketchStore(s=>s.sourceModel),nodes=useSketchStore(s=>s.nodes),segments=useSketchStore(s=>s.segments),revision=useSketchStore(s=>s.modelRevision),mode=useSketchStore(s=>s.interactionMode);
 const [selected,setSelected]=useState([]),[preview,setPreview]=useState(null),[message,setMessage]=useState('');
 useEffect(()=>{setSelected([]);setPreview(null);setMessage('');},[source,nodes,segments,revision]);
 const candidates=useMemo(()=>source?.cii14GeometryReview?.fittingReviews?.length?segments.filter(m=>m.properties.type==='PIPE'&&nodes[m.startNode]&&nodes[m.endNode]).map(m=>({m,length:Math.hypot(...nodes[m.startNode].pos.map((x,i)=>x-nodes[m.endNode].pos[i]))})).filter(x=>x.length>1e-6&&x.length<=.002):[],[source,nodes,segments]);
 const saved=source?.cii14GeometryReview?.microSpanReviews??[];
 if(!candidates.length&&!saved.length)return null;
 const current=preview?.baseNodes===nodes&&preview?.baseSegments===segments&&preview?.baseSource===source&&preview?.revision===revision;
 function prepare(){const p=previewCii14MicroSpan(useSketchStore.getState(),selected,true);setPreview(p.ok?p:null);setMessage(p.ok?'Preview only.':p.reason);}
 function apply(){const before=useSketchStore.getState(),p=commitCii14MicroSpan(before,preview);if(p){useSketchStore.setState(p);recordUiRepair(before,'Original shared bend tangent review',preview.receipts);}else setMessage('Stale or refused preview.');setPreview(null);}
 return <details data-testid="cii14-micro-span-review" className="border border-amber-700 p-1"><summary>Review source-rounded shared bend tangents</summary><p>Join only an unnamed, unprotected tangent to an original station. Exact radii and far stations remain. No automatic repair or release.</p>
 {candidates.map(({m,length})=><label className="block" key={m.id}><input type="checkbox" checked={selected.includes(m.id)} onChange={e=>{setSelected(v=>e.target.checked?[...v,m.id]:v.filter(x=>x!==m.id));setPreview(null);}}/> {m.properties.sourceRecordId} · {length.toFixed(9)} mm</label>)}
 {candidates.length>0&&<button className="ws-btn ws-btn-sm" disabled={mode!=='edit'||!selected.length} onClick={prepare}>Preview selected shared tangent repairs</button>}
 {current&&<section data-testid="cii14-micro-span-preview">{preview.receipts.map(r=><Row key={r.pipeId} r={r}/>)}<button className="ws-btn ws-btn-primary" onClick={apply}>Apply reviewed shared tangents</button><button className="ws-btn" onClick={()=>setPreview(null)}>Cancel</button></section>}
 {saved.map(r=><div data-testid="cii14-micro-span-saved" key={r.pipeId}><Row r={r}/></div>)}{message&&<p role="status">{message}</p>}</details>;
}
function Row({r}){return <p>Station {r.station} · native E{r.sourceElement} retained as circular bend · remove source-rounded {r.oldLengthMm.toFixed(9)} mm span · exact R {r.radiusMm} mm · fixed far point {r.farPoint.join(' / ')} · tangent mismatch {r.tangentMismatchRad.toExponential(3)} rad · HOLD.</p>;}

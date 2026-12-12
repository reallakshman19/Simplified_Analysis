import React,{useState} from 'react';
import {useSketchStore} from './SketcherStore';
import {previewOffsetReroute} from './commands/offsetReroute.js';
import {commitTransform} from './commands/transformPreview.js';
export function ReroutePanel({segmentId}){
 const [axis,setAxis]=useState(''),[offset,setOffset]=useState(''),[lead,setLead]=useState(''),[tail,setTail]=useState(''),[status,setStatus]=useState('');
 const preview=useSketchStore(s=>s.transformPreview?.command.kind==='reroute'?s.transformPreview:null);
 const clear=()=>useSketchStore.setState({transformPreview:null});
 const field=setter=>e=>{clear();setter(e.target.value);setStatus('');};
 const build=()=>{
   if(![offset,lead,tail].every(x=>x.trim()&&Number.isFinite(Number(x)))){setStatus('Enter finite offset and both end distances.');return;}
   const p=previewOffsetReroute(useSketchStore.getState(),{segmentId,axis,offset:Number(offset),lead:Number(lead),tail:Number(tail)});
   if(!p){clear();setStatus('Choose a nonparallel offset axis, nonzero offset and positive end distances that fit the straight pipe.');return;}
   useSketchStore.setState({transformPreview:p});setStatus('');
 };
 const apply=()=>{const s=useSketchStore.getState(),next=commitTransform(s,s.transformPreview);if(!next){clear();setStatus('Selection or geometry changed. Preview again.');return;}useSketchStore.setState(next);setStatus('Rerouted as five straight legs; four bend locations require actual fitting dimensions.');};
 return <details className="border border-slate-700 rounded p-2 space-y-1"><summary className="cursor-pointer font-medium">Offset reroute</summary>
   <p className="text-slate-400">Keep both existing ports fixed. Offset perpendicular to the run.</p>
   <select aria-label="Reroute offset axis" className="ws-select w-full" value={axis} onChange={field(setAxis)}><option value="">Choose axis</option>{['X','Y','Z'].map(k=><option key={k}>{k}</option>)}</select>
   {[[offset,setOffset,'Reroute offset mm'],[lead,setLead,'Reroute start distance mm'],[tail,setTail,'Reroute end distance mm']].map(([v,setter,label])=><label key={label} className="grid gap-1">{label}<input className="ws-input w-full" type="number" value={v} onChange={field(setter)} aria-label={label}/></label>)}
   <button className="ws-btn ws-btn-sm w-full" onClick={build}>Preview reroute</button>
   {preview?.command.segmentId===segmentId&&<div data-testid="sketcher-reroute-preview" className="space-y-1 text-xs"><div>Length {preview.originalLength.toFixed(2)} → {preview.newLength.toFixed(2)} mm</div><div>Direction: {preview.direction.map(v=>v.toFixed(4)).join(', ')}</div><div className="text-amber-200">Four bend locations are schematic until catalogue geometry is assigned.</div><div className="flex gap-1"><button className="ws-btn ws-btn-sm ws-btn-primary" onClick={apply}>Apply reroute</button><button className="ws-btn ws-btn-sm" onClick={clear}>Cancel reroute</button></div></div>}
   <div role="status" className="text-amber-200">{status}</div>
 </details>;
}

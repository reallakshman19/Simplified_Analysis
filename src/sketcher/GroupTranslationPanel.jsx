import React,{useState} from 'react';
import {useSketchStore} from './SketcherStore';
export function GroupTranslationPanel(){
  const [delta,setDelta]=useState(['','','']),[message,setMessage]=useState('');
  const [axis,setAxis]=useState(''),[angle,setAngle]=useState(''),[pivot,setPivot]=useState(['','','']);
  const rotate=()=>{
    if(!axis||!angle.trim()||!Number.isFinite(Number(angle))||pivot.some(v=>!v.trim()||!Number.isFinite(Number(v)))){setMessage('Enter axis, angle and all three world pivot coordinates.');return;}
    const r=useSketchStore.getState().rotateSelection(axis,Number(angle),pivot.map(Number));
    setMessage(r?'Rotated '+r.moved+' nodes; '+r.boundaryIds.length+' boundary spans; '+r.restraintIds.length+' support/restraint nodes need orientation review.':'Select entities and enter a nonzero rotation.');
  };
  const count=useSketchStore(s=>s.selectedItems.nodes.length+s.selectedItems.segments.length+(s.selectedNodeId?1:0)+(s.selectedSegmentId?1:0));
  const apply=()=>{
    if(delta.some(v=>!v.trim()||!Number.isFinite(Number(v)))){setMessage('Enter all three offsets in mm (use 0 for unchanged axes).');return;}
    const result=useSketchStore.getState().translateSelection(delta.map(Number));
    if(!result){setMessage('Select nodes or pipes and enter a nonzero translation.');return;}
    setMessage('Moved '+result.moved+' nodes. '+result.boundaryIds.length+' connected boundary spans changed length or direction; review before analysis.');
  };
  return <details className="space-y-1"><summary className="cursor-pointer text-slate-300">Move selection ({count})</summary>
    <div className="grid grid-cols-3 gap-1">{['X','Y','Z'].map((axis,i)=><label key={axis}>{axis} mm<input aria-label={'Move '+axis+' mm'} className="ws-input w-full" type="number" value={delta[i]} onChange={e=>setDelta(old=>old.map((v,j)=>i===j?e.target.value:v))}/></label>)}</div>
    <button className="ws-btn ws-btn-sm w-full" onClick={apply}>Translate selection</button>
    <div className="border-t border-slate-700 mt-2 pt-1">Rotate selection</div>
    <select aria-label="Rotation axis" className="ws-input w-full" value={axis} onChange={e=>setAxis(e.target.value)}><option value="">World axis</option>{['X','Y','Z'].map(x=><option key={x}>{x}</option>)}</select>
    <input aria-label="Rotation angle degrees" type="number" className="ws-input w-full" placeholder="Angle (degrees)" value={angle} onChange={e=>setAngle(e.target.value)}/>
    <div className="grid grid-cols-3 gap-1">{['X','Y','Z'].map((x,i)=><label key={x}>Pivot {x}<input aria-label={'Pivot '+x+' mm'} className="ws-input w-full" type="number" value={pivot[i]} onChange={e=>setPivot(old=>old.map((v,j)=>i===j?e.target.value:v))}/></label>)}</div>
    <button className="ws-btn ws-btn-sm w-full" onClick={rotate}>Rotate selection</button>
    <div role="status" className="text-xs text-amber-200">{message}</div>
  </details>;
}

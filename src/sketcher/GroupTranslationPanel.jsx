import React,{useState} from 'react';
import {useSketchStore} from './SketcherStore';
export function GroupTranslationPanel(){
  const [delta,setDelta]=useState(['','','']),[message,setMessage]=useState('');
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
    <div role="status" className="text-xs text-amber-200">{message}</div>
  </details>;
}

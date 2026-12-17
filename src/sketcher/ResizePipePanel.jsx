import React,{useState} from 'react';
import {useSketchStore} from './SketcherStore';
import {resizeStraightPipe} from './commands/resizeStraightPipe.js';
export function ResizePipePanel({segmentId,length}){
 const [fixed,setFixed]=useState(''),[target,setTarget]=useState(''),[message,setMessage]=useState('');
 const apply=()=>{const s=useSketchStore.getState(),result=target.trim()?resizeStraightPipe(s,segmentId,fixed,Number(target)):null;
 if(!result){setMessage('Choose the fixed endpoint and a positive changed length. A rigid alternate path may prevent this edit.');return;}
 useSketchStore.setState(result.next);setMessage('Changed length; '+result.affected+' connected nodes moved, '+result.supportIds.length+' support locations to review. Restraints unchanged.');};
 return <details className="border border-slate-700 rounded p-2 space-y-1"><summary>Precise pipe length</summary><p>Current: {length.toPrecision(8)} mm. Connected rigid ports follow the moving endpoint.</p><select aria-label="Fixed pipe endpoint" value={fixed} onChange={e=>setFixed(e.target.value)} className="ws-input w-full"><option value="">Hold endpoint</option><option value="start">Start</option><option value="end">End</option></select><input aria-label="Target pipe length mm" type="number" step="any" min="0" className="ws-input w-full" value={target} onChange={e=>setTarget(e.target.value)} placeholder="New length (mm)"/><button className="ws-btn ws-btn-sm" onClick={apply}>Apply connected length change</button><p role="status">{message}</p></details>;
}

import React,{useState} from 'react';
import {useSketchStore} from './SketcherStore';
import {splitStraightPipe} from './commands/splitStraightPipe.js';
export function SplitPipePanel({segmentId,length}){
 const [distance,setDistance]=useState(''),[message,setMessage]=useState('');
 return <details className="rounded border border-slate-700 p-2 space-y-1"><summary>Insert connection point</summary><p>Distance from live start port (mm); existing length {length.toPrecision(8)} mm.</p><input type="number" step="any" min="0" aria-label="Split pipe distance mm" className="ws-input w-full" value={distance} onChange={e=>setDistance(e.target.value)}/><button className="ws-btn ws-btn-sm" onClick={()=>{const s=useSketchStore.getState(),tx=distance.trim()?splitStraightPipe(s,segmentId,Number(distance)):null;if(tx)useSketchStore.setState(tx);else setMessage('Enter a distance strictly inside the live straight pipe.');}}>Insert shared port</button><p role="status">{message}</p></details>;
}

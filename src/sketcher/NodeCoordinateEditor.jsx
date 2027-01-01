import {useAppStore} from '../store/appStore.js';
import {lengthToDisplay,lengthFromDisplay} from '../core/geometry/projectFrame.js';
import React,{useState} from 'react';
import {useSketchStore} from './SketcherStore';
import {moveNodeToPosition} from './commands/moveNodeToPosition.js';
import {parseCoordinateDraft,samePosition} from './commands/coordinateDraft.js';
// All three coordinates commit in one rigid-preserving reversible operation.
export function NodeCoordinateEditor({nodeId,position}){
 const unit=useAppStore(s=>s.projectFrame.lengthUnit);
 const [draft,setDraft]=useState(null),[message,setMessage]=useState('');
 const cancel=()=>{setDraft(null);setMessage('');};
 const apply=e=>{e.preventDefault();if(!draft)return;
  const s=useSketchStore.getState(),current=s.nodes[nodeId]?.pos;
  if(!samePosition(current,draft.base)){setMessage('Node changed while editing; reset to the current position.');return;}
  if(draft.unit!==unit){setMessage('Display units changed; reset the draft.');return;}
  const displayed=parseCoordinateDraft(draft.values);if(!displayed){setMessage('Enter three finite coordinates.');return;}
  const target=displayed.map((v,i)=>v===lengthToDisplay(draft.base[i],unit)?draft.base[i]:lengthFromDisplay(v,unit));
  if(samePosition(current,target)){cancel();return;}
  const result=moveNodeToPosition(s,nodeId,target);if(!result){setMessage('Coordinate edit could not be applied.');return;}
  useSketchStore.setState({...result.next,...(result.supportIds.length?{importWarnings:[...s.importWarnings,'Coordinate edit moved '+result.supportIds.length+' support locations; restraints unchanged.']}: {})});
  setDraft(null);setMessage(result.affected+' node(s) moved in one connected edit.');
 };
 return <form onSubmit={apply} onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();cancel();}}}>
 <div className="grid grid-cols-3 gap-1.5">{['X','Y','Z'].map((label,index)=><label className="grid gap-1" key={label}><span className="ws-label">{label} ({unit})</span><input aria-label={'Node '+label+' coordinate '+unit} type="number" step="any" className="ws-input ws-no-spin w-full font-mono text-[11px] py-1 px-1.5 tabular-nums" value={draft?.values[index]??lengthToDisplay(position[index],unit)} onChange={e=>{const value=e.target.value;setDraft(old=>{const base=old?.base??[...useSketchStore.getState().nodes[nodeId].pos],values=old?.values.slice()??base.map(v=>String(lengthToDisplay(v,unit)));values[index]=value;return {base,values,unit:old?.unit??unit};});}}/></label>)}</div>
 {draft&&<div className="flex gap-1 mt-1"><button type="submit" className="ws-btn ws-btn-sm ws-btn-primary">Apply XYZ</button><button type="button" className="ws-btn ws-btn-sm" onClick={cancel}>Reset</button></div>}<p role="status" className="text-[10px] text-amber-200">{message}</p></form>;
}

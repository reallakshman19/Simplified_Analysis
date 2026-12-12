import React,{useState} from 'react';
import {useSketchStore} from './SketcherStore';
import {moveNodeToPosition} from './commands/moveNodeToPosition.js';
function Coordinate({nodeId,index,label,value}){
 const [draft,setDraft]=useState(null),[message,setMessage]=useState('');
 const commit=()=>{
  if(!draft)return;
  setDraft(null);
  const s=useSketchStore.getState(),current=s.nodes[nodeId]?.pos;
  if(!current)return;
  if(current.some((x,i)=>x!==draft.base[i])){setMessage('Node moved while editing; re-enter coordinate.');return;}
  if(!draft.text.trim()||!Number.isFinite(Number(draft.text))){setMessage('Enter a finite coordinate in mm.');return;}
  const p=[...current];p[index]=Number(draft.text);
  if(p[index]===current[index])return;
  const result=moveNodeToPosition(s,nodeId,p);
  if(!result){setMessage('Coordinate edit could not be applied.');return;}
  useSketchStore.setState({...result.next,...(result.supportIds.length?{importWarnings:[...s.importWarnings,'Coordinate edit moved '+result.supportIds.length+' support locations; restraints unchanged.']}: {})});
  setMessage(result.affected+' node(s) moved in one connected edit.');
 };
 return <label className="grid gap-1"><span className="ws-label">{label} (mm)</span><input aria-label={'Node '+label+' coordinate mm'} type="number" step="any" value={draft?.text??value} onFocus={()=>{const p=useSketchStore.getState().nodes[nodeId]?.pos;if(p)setDraft({base:[...p],text:String(p[index])});setMessage('');}} onChange={e=>{const text=e.target.value;setDraft(old=>({base:old?.base??[...useSketchStore.getState().nodes[nodeId].pos],text}));}} onBlur={commit} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();e.currentTarget.blur();}if(e.key==='Escape'){e.stopPropagation();setDraft(null);setMessage('');}}} className="ws-input w-full font-mono py-1 px-1.5"/>{message&&<span role="status" className="text-[10px] text-amber-200">{message}</span>}</label>;
}
export function NodeCoordinateEditor({nodeId,position}){
 return <div className="grid grid-cols-3 gap-1.5">{['X','Y','Z'].map((label,index)=><Coordinate key={nodeId+label} {...{nodeId,index,label}} value={position[index]}/>)}</div>;
}

import React,{useState} from 'react';
import {useSketchStore} from './SketcherStore';
import {previewTransform,commitTransform} from './commands/transformPreview.js';
export function GroupTranslationPanel(){
  const [delta,setDelta]=useState(['','','']),[message,setMessage]=useState('');
  const [axis,setAxis]=useState(''),[angle,setAngle]=useState(''),[pivot,setPivot]=useState(['','','']);
  const [preserveRigid,setPreserveRigid]=useState(false);
  const preview=useSketchStore(s=>s.transformPreview?.command.kind!=='reroute'&&!['gizmo','node-drag'].includes(s.transformPreview?.command.source)?s.transformPreview:null);
  const count=useSketchStore(s=>s.selectedItems.nodes.length+s.selectedItems.segments.length+(s.selectedNodeId?1:0)+(s.selectedSegmentId?1:0));
  const clear=()=>useSketchStore.setState({transformPreview:null});
  const build=kind=>{
    const valid=v=>v.trim()!==''&&Number.isFinite(Number(v));
    if(kind==='translate'&&!delta.every(valid)||kind==='rotate'&&(!axis||!valid(angle)||!pivot.every(valid))){clear();setMessage('Enter all required coordinates and a finite offset or angle.');return;}
    const s=useSketchStore.getState(),p=previewTransform(s,kind==='translate'?{kind,delta:delta.map(Number),preserveRigid}:{kind,axis,angle:Number(angle),pivot:pivot.map(Number),preserveRigid});
    if(!p){clear();setMessage('Select entities and enter a nonzero transform.');return;}
    useSketchStore.setState({transformPreview:p});setMessage('');
  };
  const apply=()=>{
    const s=useSketchStore.getState(),p=s.transformPreview,next=commitTransform(s,p);
    if(!next){clear();setMessage('Model or selection changed. Preview again.');return;}
    useSketchStore.setState(next);
    setMessage('Applied '+p.result.moved+' nodes; '+p.rigidChanges.length+' rigid boundary length changes and '+p.supportIds.length+' support locations require review.');
  };
  const field=(setter,i)=>e=>{clear();setter(old=>old.map((v,j)=>i===j?e.target.value:v));};
  return <details className="space-y-1"><summary className="cursor-pointer text-slate-300">Move selection ({count})</summary>
    <label className="flex items-center gap-2"><input type="checkbox" checked={preserveRigid} onChange={e=>{clear();setPreserveRigid(e.target.checked);}}/> Include connected rigid component ports</label>
    <div className="grid grid-cols-3 gap-1">{['X','Y','Z'].map((a,i)=><label key={a}>{a} mm<input aria-label={'Move '+a+' mm'} className="ws-input w-full" type="number" value={delta[i]} onChange={field(setDelta,i)}/></label>)}</div>
    <button className="ws-btn ws-btn-sm w-full" onClick={()=>build('translate')}>Preview translation</button>
    <div className="border-t border-slate-700 mt-2 pt-1">Rotate selection</div>
    <select aria-label="Rotation axis" className="ws-input w-full" value={axis} onChange={e=>{clear();setAxis(e.target.value);}}><option value="">World axis</option>{['X','Y','Z'].map(x=><option key={x}>{x}</option>)}</select>
    <input aria-label="Rotation angle degrees" type="number" className="ws-input w-full" placeholder="Angle (degrees)" value={angle} onChange={e=>{clear();setAngle(e.target.value);}}/>
    <div className="grid grid-cols-3 gap-1">{['X','Y','Z'].map((x,i)=><label key={x}>Pivot {x}<input aria-label={'Pivot '+x+' mm'} className="ws-input w-full" type="number" value={pivot[i]} onChange={field(setPivot,i)}/></label>)}</div>
    <button className="ws-btn ws-btn-sm w-full" onClick={()=>build('rotate')}>Preview rotation</button>
    {preview&&<div className="rounded border border-slate-600 p-2 space-y-1" data-testid="sketcher-transform-preview"><div>{preview.result.moved} nodes · {preview.lines.length} affected spans · {preview.result.boundaryIds.length} boundary spans</div>
      {!!preview.expandedNodeCount&&<div className="text-sky-300">{preview.expandedNodeCount} additional connected rigid ports included.</div>}
      <div className="text-sky-300">Blue: moved spans. Amber: connected boundary spans (including hidden branches).</div>
      {!!preview.rigidChanges.length&&<div className="text-amber-200">{preview.rigidChanges.length} rigid or unclassified spans change length; review these before analysis.</div>}
      {!!preview.supportIds.length&&<div className="text-amber-200">{preview.supportIds.length} support locations move; existing restraint definitions are unchanged.</div>}
      <div className="flex gap-1"><button className="ws-btn ws-btn-sm ws-btn-primary" onClick={apply}>Apply preview</button><button className="ws-btn ws-btn-sm" onClick={clear}>Cancel preview</button></div></div>}
    <div role="status" className="text-xs text-amber-200">{message}</div>
  </details>;
}

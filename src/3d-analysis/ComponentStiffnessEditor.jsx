import React,{useState} from 'react';
import {isStiffnessSection,stiffnessChoiceKey} from './model/componentStiffnessChoices.js';
const mm=v=>Number(v.toFixed(6));
function Member({id,d,choice,save}){
  const [editing,setEditing]=useState(false),[od,setOd]=useState(''),[wall,setWall]=useState('');
  const mode=choice?.mode??'SOURCE',valid=isStiffnessSection(Number(od),Number(wall));
  const edit=()=>{setOd(String(choice?.section?.od_mm??d.section.od_mm));setWall(String(choice?.section?.wall_mm??d.section.wall_mm));setEditing(true);};
  return <div data-testid={'3d-stiffness-'+id} className="space-y-1 border-t border-slate-700 py-2">
    <div className="flex flex-wrap items-center gap-2"><strong>{id}</strong>
      <span>Imported section: OD {mm(d.section.od_mm)} mm · wall {mm(d.section.wall_mm)} mm</span>
      <select className="ws-select ml-auto py-1" aria-label={id+' stiffness choice'} value={mode} onChange={e=>{
        if(e.target.value==='OVERRIDE'){edit();return;}
        setEditing(false);save(e.target.value==='SOURCE'?null:{mode:'PIPE'});
      }}>
        <option value="SOURCE">Use imported section</option><option value="OVERRIDE">Project override</option><option value="PIPE">Ordinary pipe stiffness</option>
      </select>
      {mode==='OVERRIDE'&&<button type="button" className="ws-btn" onClick={edit}>Edit override</button>}
    </div>
    <details className="text-slate-400"><summary className="cursor-pointer">Source reference</summary><p className="m-0 break-words">{d.source}</p></details>
    {mode==='OVERRIDE'&&<p className="m-0">Override: OD {choice.section.od_mm} mm · wall {choice.section.wall_mm} mm</p>}
    {editing&&<div className="flex flex-wrap items-center gap-2">
      <label>Equivalent OD (mm) <input className="ws-input w-24" type="number" step="any" value={od} onChange={e=>setOd(e.target.value)}/></label>
      <label>Equivalent wall (mm) <input className="ws-input w-24" type="number" step="any" value={wall} onChange={e=>setWall(e.target.value)}/></label>
      <button type="button" className="ws-btn" disabled={!valid} onClick={()=>{save({mode:'OVERRIDE',section:{od_mm:Number(od),wall_mm:Number(wall)}});setEditing(false);}}>Apply override</button>
      <button type="button" className="ws-btn" onClick={()=>setEditing(false)}>Cancel</button>
      {!valid&&<span className="text-amber-300">OD must exceed twice a positive wall.</span>}
    </div>}
  </div>;
}
export default function ComponentStiffnessEditor({segments,loadCases,onEdit}){
  const members=segments.filter(s=>s.rawProperties?.sourceStiffness?.format==='UXML');
  if(!members.length)return null;
  const choices=loadCases?.componentStiffnessChoices??{};
  return <details className="rounded border border-slate-700 p-2 text-[11px]" data-testid="3d-component-stiffness-params">
    <summary className="cursor-pointer font-semibold">Component stiffness · {members.length} declared</summary>
    <p className="py-1">Used only in Load cases (PCD) with imported member inputs on. Does not change physical pipe size, weight, or allowables.</p>
    {!loadCases?.useMemberProcess&&<p className="text-amber-300">Inactive: turn on imported member inputs above.</p>}
    {members.map(s=>{
      const d=s.rawProperties.sourceStiffness,key=stiffnessChoiceKey(d);
      return <Member key={s.id+key} id={s.id} d={d} choice={choices[key]} save={value=>{
        const next={...choices};
        if(value)next[key]=value;
        else delete next[key];
        onEdit({componentStiffnessChoices:next});
      }}/>;
    })}
  </details>;
}

import React,{useState} from 'react';
import {isStiffnessSection,stiffnessChoiceKey} from './model/componentStiffnessChoices.js';

const mm=v=>Number(v.toFixed(6));
const declaration=s=>s.rawProperties?.sourceStiffness?.format==='UXML'?s.rawProperties.sourceStiffness:null;
const elementType=s=>s.compType||s.type||s.properties?.type||'';
const cell='px-2 py-2 text-left align-top';

function ElementLabel({segment,rigid}){
  return <th scope="row" className={cell}>
    <span className="font-mono whitespace-nowrap text-sky-200">{segment.id}</span>
    {(rigid||elementType(segment))&&<span className="block text-slate-400 font-normal">{rigid?'Generic rigid':elementType(segment)}</span>}
  </th>;
}

function DeclaredElement({segment,d,choice,save}){
  const id=segment.id;
  const [editing,setEditing]=useState(false),[od,setOd]=useState(''),[wall,setWall]=useState('');
  const mode=choice?.mode??'SOURCE',valid=isStiffnessSection(Number(od),Number(wall));
  const edit=()=>{setOd(String(choice?.section?.od_mm??d.section.od_mm));setWall(String(choice?.section?.wall_mm??d.section.wall_mm));setEditing(true);};
  return <tr data-testid={'3d-stiffness-'+id} className="border-t border-slate-700">
    <ElementLabel segment={segment} rigid={d.rigid}/>
    <td className={cell}>
      {d.rigid&&<span className="block whitespace-nowrap">Source body weight {mm(d.rigid.bodyWeightN)} N</span>}
      <span className="block whitespace-nowrap">OD {mm(d.section.od_mm)}</span>
      <span className="block whitespace-nowrap">Wall {mm(d.section.wall_mm)}</span>
      <details className="text-slate-400">
        <summary className="cursor-pointer">Source</summary>
        <p className="m-0 max-w-36 break-all">{d.source}</p>
      </details>
    </td>
    <td className={cell}>
      <select className="ws-select w-full py-1 text-[11px]" aria-label={id+' stiffness choice'} value={mode} onChange={e=>{
        if(e.target.value==='OVERRIDE'){edit();return;}
        setEditing(false);save(e.target.value==='SOURCE'?null:{mode:'PIPE'});
      }}>
        <option value="SOURCE">Imported section</option><option value="OVERRIDE">Project override</option><option value="PIPE">Ordinary pipe stiffness</option>
      </select>
      {mode==='OVERRIDE'&&<div className="mt-1 flex flex-wrap items-center gap-1">
        <span>OD {mm(choice.section.od_mm)} · Wall {mm(choice.section.wall_mm)}</span>
        <button type="button" className="ws-btn" onClick={edit}>Edit override</button>
      </div>}
      {editing&&<div className="mt-1 space-y-1">
        <label className="block">Equivalent OD (mm) <input className="ws-input w-full" type="number" step="any" value={od} onChange={e=>setOd(e.target.value)}/></label>
        <label className="block">Equivalent wall (mm) <input className="ws-input w-full" type="number" step="any" value={wall} onChange={e=>setWall(e.target.value)}/></label>
        <div className="flex flex-wrap gap-1">
          <button type="button" className="ws-btn" disabled={!valid} onClick={()=>{save({mode:'OVERRIDE',section:{od_mm:Number(od),wall_mm:Number(wall)}});setEditing(false);}}>Apply override</button>
          <button type="button" className="ws-btn" onClick={()=>setEditing(false)}>Cancel</button>
        </div>
        {!valid&&<span className="text-amber-300">OD must exceed twice a positive wall.</span>}
      </div>}
    </td>
  </tr>;
}

export default function ComponentStiffnessEditor({segments,loadCases,onEdit}){
  const [declaredOnly,setDeclaredOnly]=useState(false);
  const declaredCount=segments.filter(declaration).length;
  if(!segments.length)return null;
  const choices=loadCases?.componentStiffnessChoices??{};
  const shown=declaredOnly?segments.filter(declaration):segments;
  return <details className="rounded border border-slate-700 p-2 text-[11px]" data-testid="3d-component-stiffness-params">
    <summary className="cursor-pointer font-semibold">Component stiffness · {segments.length} elements · {declaredCount} declared</summary>
    <p className="py-1">Stiffness choices apply only in Load cases (PCD) with imported member inputs on. Physical dimensions, weight and allowables are unchanged.</p>
    {declaredCount>0&&!loadCases?.useMemberProcess&&<p className="text-amber-300">Inactive: turn on imported member inputs above.</p>}
    <label className="flex items-center gap-1.5 pb-1"><input type="checkbox" checked={declaredOnly} onChange={e=>setDeclaredOnly(e.target.checked)}/> Declared only</label>
    <div className="max-h-72 overflow-auto rounded border border-slate-700">
      <table aria-label="Element stiffness" className="w-full min-w-[300px]">
        <thead className="sticky top-0 bg-slate-900 text-slate-300"><tr>
          <th scope="col" className={cell}>Element</th>
          <th scope="col" className={cell}>Imported (mm)</th>
          <th scope="col" className={cell}>Stiffness basis</th>
        </tr></thead>
        <tbody>{shown.map(segment=>{
          const d=declaration(segment);
          if(!d)return <tr key={segment.id} data-testid={'3d-stiffness-'+segment.id} className="border-t border-slate-700">
            <ElementLabel segment={segment}/><td className={cell+' text-slate-400'}>Not declared</td><td className={cell}>Standard model</td>
          </tr>;
          const key=stiffnessChoiceKey(d);
          return <DeclaredElement key={segment.id+key} segment={segment} d={d} choice={choices[key]} save={value=>{
            const next={...choices};
            if(value)next[key]=value;
            else delete next[key];
            onEdit({componentStiffnessChoices:next});
          }}/>;
        })}{!shown.length&&<tr><td colSpan={3} className={cell}>No declared stiffness in this model.</td></tr>}</tbody>
      </table>
    </div>
  </details>;
}

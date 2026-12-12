import {revolvedMaterialVolume,measuredBodyMass} from './commands/revolvedVolume.js';
import React,{useState} from 'react';
import {makeRevolvedProfile} from './commands/authoredRevolvedProfile.js';
export function AuthoredProfilePanel({segment,length,update}){
 const old=segment.properties?.authoredRevolvedProfile;
 const [source,setSource]=useState(old?.source??''),[points,setPoints]=useState(old?.points.map(p=>p.join(', ')).join('\n')??''),[radial,setRadial]=useState(String(old?.radialSegments??32)),[message,setMessage]=useState(''),[density,setDensity]=useState('');
 const volume=old?revolvedMaterialVolume(old):null;
 const mass=old&&density.trim()?measuredBodyMass(old,Number(density)):null;
 const apply=()=>{const p=makeRevolvedProfile(segment,length,source,points,Number(radial));if(!p){setMessage('Use a cited measured, closed non-crossing radius/axial section spanning 0 to live port length.');return;}update({...segment.properties,authoredRevolvedProfile:p});setMessage('Measured profile applied. Solver properties are unchanged.');};
 return <details className="rounded border border-slate-700 p-2"><summary className="font-medium">Measured revolved body</summary><div className="space-y-2 mt-2">
 <p>For axisymmetric measured bodies only. Cite the supplier drawing; enter radius, axial distance (mm) per line, including the closing point. No inferred contour.</p>
 <label className="block">Drawing/source<input className="ws-input w-full" value={source} onChange={e=>setSource(e.target.value)}/></label>
 <label className="block">Measured section<textarea className="ws-input w-full font-mono" rows={5} value={points} onChange={e=>setPoints(e.target.value)}/></label>
 <label className="block">Radial segments<input type="number" min="8" max="256" className="ws-input w-full" value={radial} onChange={e=>setRadial(e.target.value)}/></label>
 <button className="ws-btn ws-btn-sm" onClick={apply}>Apply measured body</button>{old&&<button className="ws-btn ws-btn-sm" onClick={()=>{const p={...segment.properties};delete p.authoredRevolvedProfile;update(p);setMessage('Measured body removed.');}}>Remove measured body</button>}
 {volume!==null&&<div className="border-t border-slate-700 pt-1"><div>Revolved section volume: {(volume/1e6).toPrecision(6)} L</div><label>Material density (kg/m³)<input aria-label="Measured body density" type="number" min="0" step="any" className="ws-input w-full" value={density} onChange={e=>setDensity(e.target.value)}/></label>{mass&&<div>Calculated material mass: {mass.massKg.toPrecision(6)} kg (excludes unmodeled details)</div>}<p>Comparison only; existing catalogue/solver mass is not overwritten.</p></div>}
 <p role="status">{message}</p>{old&&Math.abs(length-old.lengthMm)>1e-6*Math.max(1,old.lengthMm)&&<p className="text-amber-300">Port length mismatch: original measured shape is not stretched.</p>}</div></details>;
}

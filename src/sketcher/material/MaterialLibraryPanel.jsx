import React,{useState,useEffect,useRef} from 'react';
import {useSketchStore} from '../SketcherStore.js';
import {ISO_MATERIAL_CODES,ISO_DEFAULT_MATERIAL_CODE,isoMaterialCode} from './isoMaterialLibrary.js';
import {loadMaterialPack} from './materialPackLoader.js';
import {materialIdentityForMember,evaluateMaterial,previewMaterialAssignment,commitMaterialAssignment} from './materialReview.js';
const temp=s=>s.trim()===''?NaN:Number(s);
const fmt=n=>Number.isFinite(n)?Number(n.toPrecision(7)).toString():'Unavailable';
export function MaterialLibraryPanel({segmentId}){
 const s=useSketchStore(),revision=s.modelRevision,m=s.segments.find(r=>r.id===segmentId);
 const identity=m?materialIdentityForMember(s,m):null;
 const actual=identity?.status==='READY'?identity.segment:null;
 const [code,setCode]=useState(ISO_DEFAULT_MATERIAL_CODE),[pack,setPack]=useState(null),[status,setStatus]=useState(''),[grade,setGrade]=useState(''),[pv,setPv]=useState(null),[temps,setTemps]=useState({install:'',ope1:'',ope2:''});
 const [open,setOpen]=useState(false),request=useRef(0);
 const assigned=actual?isoMaterialCode(actual,code):code;
 useEffect(()=>{if(actual?.meta?.materialCode!=null&&assigned!==code){setCode(assigned);setPack(null);}setPv(null);},[segmentId,revision,actual?.meta?.materialCode]);
 const load=async()=>{const id=++request.current;setPack(null);setGrade('');setStatus('Loading reviewed source material shard…');try{const p=await loadMaterialPack(code);if(id===request.current){setPack(p);setStatus('Exact shard verified.');}}catch(e){if(id===request.current)setStatus(e.message);}};
 useEffect(()=>{if(open)load();return()=>{request.current++;};},[open,code]);
 const result=pack&&actual?evaluateMaterial(pack,actual,temp(temps.install),temp(temps.ope1),temp(temps.ope2),code):null;
 const selected=pack?.materials.find(r=>String(r.ordinal)===grade);
 const proposed=selected?evaluateMaterial(pack,{material:selected.name,meta:{materialNumber:selected.number,materialCode:code}},temp(temps.install),temp(temps.ope1),temp(temps.ope2),code):null;
 const shown=proposed??result;
 return <details data-testid="iso-material-library" className="border border-slate-700 rounded p-2 text-xs" open={open} onToggle={e=>setOpen(e.currentTarget.open)}>
 <summary>Exact material library (provisional)</summary>
 {open&&m&&<div className="space-y-2"><p>Selected {m.id}. {identity?.basis??identity?.message}. Source code editions/product form and expansion basis are unverified; no automatic allowable or solver-default change.</p>
 <label>Material data code <select aria-label="Material data code" className="ws-input" value={code} onChange={e=>{setPv(null);setCode(e.target.value);}}>{!ISO_MATERIAL_CODES.includes(code)&&<option>{code}</option>}{ISO_MATERIAL_CODES.map(c=><option value={c} key={c}>{c}{c==='3'?' · B31.3':''}</option>)}</select></label><button type="button" onClick={load}>Retry library</button><p role="status">{status}</p>
 <label>Grade <select aria-label="Library grade" className="ws-input w-full" value={grade} disabled={!pack} onChange={e=>{setPv(null);setGrade(e.target.value);}}><option value="">Current material auto-match</option>{pack?.materials.map(r=><option key={r.ordinal} value={String(r.ordinal)}>{r.name} · #{r.number} · record {r.ordinal}</option>)}</select></label>
 {['install','ope1','ope2'].map(k=><label key={k}>{k.toUpperCase()} °C <input className="ws-input w-24" aria-label={k.toUpperCase()+' material temperature C'} type="number" step="any" value={temps[k]} onChange={e=>setTemps(v=>({...v,[k]:e.target.value}))}/></label>)}
 {shown&&<section data-testid="iso-material-result"><strong>{shown.status}</strong> {shown.reason??(shown.identity?.name+' · code '+shown.identity?.code+' / #'+shown.identity?.number)}</section>}
 {shown?.identity&&<><div>Density: {fmt(shown.densityKgM3)} kg/m³ · Differential strain OPE1/OPE2: {fmt(shown.expansion.ope1)} / {fmt(shown.expansion.ope2)} (assumed source mean coefficient)</div><table className="w-full"><thead><tr><th>State</th><th>Sc/Sh MPa</th><th>E MPa</th><th>Sy MPa</th><th>UTS MPa</th></tr></thead><tbody>{[['Install',shown.cold],['OPE1',shown.ope1],['OPE2',shown.ope2]].map(([k,r])=><tr key={k}><td>{k}</td><td>{fmt(r.allowableMPa)}</td><td>{fmt(r.elasticModulusMPa)}</td><td>{fmt(r.yieldMPa)}</td><td>{fmt(r.ultimateMPa)}</td></tr>)}</tbody></table></>}
 {s.sourceModel?<p>Source-owned material records are read-only in this review. No guessed source material replacement.</p>:<><button className="ws-btn" disabled={!selected||s.interactionMode!=='edit'||proposed?.status!=='MAPPED_PROVISIONAL'} onClick={()=>{const p=previewMaterialAssignment(useSketchStore.getState(),segmentId,pack,selected.number,code,selected.name);setPv(p);setStatus(p?'Review proposed grade/density; nothing applied.':'Grade or density assignment refused.');}}>Preview material</button>{pv&&<div data-testid="material-preview"><p>{pv.old.material??'unset'} → {pv.identity.name}, density {fmt(pv.old.density)} → {fmt(pv.newDensity)} kg/m³.</p><button className="ws-btn" onClick={()=>{const tx=commitMaterialAssignment(useSketchStore.getState(),pv,pack);if(tx){useSketchStore.setState(tx);setStatus('Applied one reviewed authored material transaction; Undo available.');}else setStatus('Stale preview; no change.');setPv(null);}}>Apply material</button><button onClick={()=>setPv(null)}>Cancel preview</button></div>}</>}
 </div>}
 </details>;
}

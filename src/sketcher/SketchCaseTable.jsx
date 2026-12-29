import React,{useState} from 'react';
import {GroupProcessFillPanel} from './GroupProcessFillPanel.jsx';
import {useSketchStore} from './SketcherStore.js';
import {previewSketchCaseProfile,commitSketchCaseProfile,sketchCaseRows} from './commands/sketchCaseProfile.js';
const empty={install_C:'',operating_C:'',pressure_barg:'',useMemberProcess:false,occasional:false,gx:0,gy:0,gz:0,elbows:'ARCS',includeFriction:true};
export function SketchCaseTable(){
 const profile=useSketchStore(s=>s.sketchCaseProfile),mode=useSketchStore(s=>s.interactionMode),segments=useSketchStore(s=>s.segments);
 const [draft,setDraft]=useState(profile??empty),[preview,setPreview]=useState(null),[message,setMessage]=useState('');
 const change=(key,v)=>{setDraft(d=>({...d,[key]:v}));setPreview(null);};
 const stage=raw=>{const v=previewSketchCaseProfile(useSketchStore.getState(),raw);setPreview(v.ok?v:null);setMessage(v.ok?'Review pending. No edits yet.':v.error);};
 const apply=()=>{const p=commitSketchCaseProfile(useSketchStore.getState(),preview);if(p){useSketchStore.setState(p);setDraft(p.sketchCaseProfile??empty);setMessage('Applied reviewed case settings. One Undo.');}else setMessage('Stale preview; no change.');setPreview(null);};
 const rows=sketchCaseRows(profile);const complete=segments.filter(m=>{const p=m.properties?.sourceProcess;return p?.format==='UXML'&&Number.isFinite(p.temperature_C)&&p.temperature_C>-273.15&&Number.isFinite(p.pressure_MPa)&&p.pressure_MPa>=0;}).length;
 return <div className="overflow-auto flex-1 min-h-0 p-2" data-testid="sketch-case-table">
 <p>Project case inputs: {profile?'Explicit reviewed settings':'Unbound — existing Calc settings remain unchanged'}.</p>
 <table className="w-full text-left"><thead><tr><th>Case</th><th>Loads / basis</th><th>Current input</th></tr></thead><tbody>{rows.map(r=><tr key={r.id}><td>{r.id}</td><td>{r.loads}</td><td>{r.id==='EXP'?(profile.useMemberProcess?'PCD member source ΔT':r.deltaT_F*5/9+' °C'):r.temperature?r.temperature.value+' °'+r.temperature.unit:r.pressure?r.pressure.value+' '+r.pressure.unit:r.g?.join(', ')}</td></tr>)}</tbody></table>
 <p>PCD member basis: {complete}/{segments.length} members have declared valid UXML T/P; incomplete source inputs are HOLD. OPE2, per-case member/node overrides and other advanced source settings are not represented here. Applying explicitly reviewed settings replaces the Calc case inputs on the next send (advanced Calc-only case overrides are not retained for this profile). Solver methods and global defaults are unchanged.</p>
 {mode!=='view'&&<div className="flex flex-wrap gap-2 items-center">
 {Object.entries({install_C:'Installation °C',operating_C:'Operating °C',pressure_barg:'Pressure bar(g)',gx:'GX (g)',gy:'GY (g)',gz:'GZ (g)'}).filter(([k])=>!k.startsWith('g')||draft.occasional).map(([k,l])=><label key={k}>{l}<input aria-label={l} type="number" step="any" className="ws-input w-24" value={draft[k]} onChange={e=>change(k,e.target.value)}/></label>)}
 {Object.entries({useMemberProcess:'Use immutable UXML member T/P (PCD only)',occasional:'Enable OCC',includeFriction:'Include friction'}).map(([k,l])=><label key={k}><input type="checkbox" checked={draft[k]} onChange={e=>change(k,e.target.checked)}/>{l}</label>)}
 <select aria-label="Case elbow representation" value={draft.elbows} className="ws-input" onChange={e=>change('elbows',e.target.value)}><option value="ARCS">Arcs</option><option value="CHORDS">Chords</option></select>
 <button className="ws-btn" onClick={()=>{setDraft(profile??empty);setPreview(null);}}>Reload current</button><button className="ws-btn" onClick={()=>stage(draft)}>Preview case settings</button>{profile&&<button className="ws-btn" onClick={()=>stage(null)}>Preview remove profile</button>}
 {preview&&<><output data-testid="case-profile-preview">{JSON.stringify(preview.from)} → {JSON.stringify(preview.profile)}</output><button className="ws-btn ws-btn-primary" onClick={apply}>Apply reviewed case settings</button></>}
 </div>}{message&&<p role="status">{message}</p>}<GroupProcessFillPanel/></div>;
}

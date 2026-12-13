import React, {useState} from 'react';
import {normalizeMechanicsProfile} from './model/sourceMechanics.js';

export default function SourceMechanicsEditor({value, active, onEdit}) {
  const [error,setError]=useState('');
  const m=value??{};
  const set=(patch)=>onEdit({sourceMechanics:{...m,...patch}});
  const read=async(e)=>{
    const file=e.target.files?.[0];
    e.target.value='';
    if(!file)return;
    try{
      if(file.size>4_000_000)throw Error();
      const profile=normalizeMechanicsProfile(JSON.parse(await file.text()));
      if(!profile)throw Error();
      setError('');
      set({profile,useProfile:false,useTees:false,useFrameBasis:false});
    }catch{setError('Invalid source mechanics file. The previous settings were kept.');}
  };
  const rows=m.profile?[...new Map(m.profile.rows.map(r=>[r.owner,r])).values()]:[];
  return <details data-testid="3d-source-mechanics" className="border border-slate-700 rounded p-2 text-[11px]">
    <summary className="cursor-pointer font-semibold">Source mechanics</summary>
    <div className="mt-2 space-y-2">
    <p>Only affects Load cases (PCD) with imported temperatures and pressures enabled. Existing projects keep their current settings.</p>
    <fieldset disabled={!active} className="space-y-2 disabled:opacity-60">
      <label className="flex items-center gap-2"><span>Pressure response</span>
        <select className="ws-select" data-testid="3d-source-pressure" value={m.pressure??'CLOSED_END_EXTENSION'} onChange={e=>set({pressure:e.target.value})}>
          <option value="CLOSED_END_EXTENSION">Membrane + closed-end extension (existing)</option>
          <option value="MEMBRANE_ONLY">Membrane stress only (no movement)</option>
          <option value="TRANSLATION">Bourdon: translation only</option>
          <option value="TRANSLATION_AND_ROTATION">Bourdon: translation + bend opening</option>
        </select></label>
      <p>Choose the pressure setting used for the reference job. ACCDB import does not infer it. Bend opening uses declared elbow arcs; it is separate from elbow pressure stiffening.</p>
      <label className="flex gap-2"><input data-testid="3d-source-elbow-pressure" type="checkbox" checked={m.bend==='APP_D_PRESSURE'} onChange={e=>set({bend:e.target.checked?'APP_D_PRESSURE':null})}/>Pressure-corrected elbow flexibility (declared arcs only)</label>
      <label className="flex flex-wrap items-center gap-2">Load element strain and stiffness profile <input type="file" accept=".json,application/json" data-testid="3d-source-mechanics-file" onChange={read}/></label>
      {error&&<p role="alert" className="text-amber-300">{error}</p>}
      {m.profile&&<>
        <p>{m.profile.source} · Install {((m.profile.installation_F-32)*5/9).toFixed(2)} °C</p>
        {m.profile.scope&&<p data-testid="3d-source-profile-scope">{m.profile.scope}</p>}
        <label className="flex gap-2"><input type="checkbox" data-testid="3d-use-source-mechanics" checked={m.useProfile===true} onChange={e=>set({useProfile:e.target.checked})}/>Use imported strain and stiffness</label>
        {!!m.profile.tees?.length&&<label className="flex gap-2"><input type="checkbox" data-testid="3d-use-source-tees" disabled={m.useProfile!==true} checked={m.useTees===true} onChange={e=>set({useTees:e.target.checked})}/>Apply {m.profile.tees.length} source tee connections (directional flexibility and offsets)</label>}
        {m.profile.frameBasis&&<>
          <label className="flex gap-2"><input type="checkbox" data-testid="3d-use-source-frame-basis" disabled={m.useProfile!==true} checked={m.useFrameBasis===true} onChange={e=>set({useFrameBasis:e.target.checked})}/>Use source pipe shear and elbow stiffness</label>
          <p>Applies straight-pipe shear and the imported stiffness for {m.profile.frameBasis.arcs.length} elbows together. Requires friction-off restraints, Bourdon translation + bend opening, pressure-corrected elbow flexibility and any listed tee conditions. Reducers and source rigid bodies are unchanged.</p>
        </>}
        <button type="button" className="ws-btn" onClick={()=>set({profile:null,useProfile:false,useTees:false,useFrameBasis:false})}>Remove profile</button>
        <div className="overflow-auto max-h-48"><table aria-label="Imported element mechanical properties" className="w-full text-left">
          <thead className="sticky top-0 bg-slate-900"><tr><th>Element</th><th>Thermal strain (µε)</th><th>E (GPa)</th><th>G (GPa)</th><th>Poisson</th></tr></thead>
          <tbody>{rows.map(r=><tr key={r.owner} className="border-t border-slate-700"><td>{r.owner}</td><td>{(r.strain*1e6).toFixed(2)}</td><td>{(r.E_MPa/1000).toFixed(3)}</td><td>{(r.G_MPa/1000).toFixed(3)}</td><td>{r.poisson}</td></tr>)}</tbody>
        </table></div>
        <p>Review before enabling. A changed model or installation temperature invalidates the profile. The calculated report records whether it applied.</p>
      </>}
    </fieldset>
    </div>
  </details>;
}

import React, {useState} from 'react';
import {APPENDIX_C_THERMAL,SMOOTH_90_FLEX,normalizeMechanicsProfile} from './model/sourceMechanics.js';

export default function SourceMechanicsEditor({value, active, onEdit}) {
  const [error,setError]=useState('');
  const [rangeDraft,setRangeDraft]=useState(null);
  const m=value??{};
  const range=rangeDraft??m.rangeBendSif??{};
  const rangeReady=[range.pressureMPa,range.modulusMPa].every(v=>v!=null&&String(v).trim()!==''&&Number.isFinite(Number(v)))&&
    Number(range.pressureMPa)>=0&&Number(range.modulusMPa)>0&&Boolean(range.source?.trim());
  const changeRange=(key,v)=>setRangeDraft({...range,[key]:v});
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
      <label className="flex items-center gap-2">Thermal expansion curve
        <select className="ws-select" data-testid="3d-source-thermal-curve" value={m.thermalCurve??''} onChange={e=>set({thermalCurve:e.target.value||null})}>
          <option value="">Keep project strain basis</option><option value={APPENDIX_C_THERMAL}>B31.3-2022 C-1M · A106 Gr B</option>
        </select></label>
      {m.thermalCurve&&<p>Uses the 20–150 °C section of Group 1, coefficient A. Overrides profile strain for matching A106 Gr B members only.</p>}
      <label className="flex items-center gap-2">Elbow flexibility (K)
        <select className="ws-select" data-testid="3d-source-elbow-pressure" value={m.bend??''} onChange={e=>set({bend:e.target.value||null})}>
          <option value="">Original (unpressurized)</option>
          <option value="APP_D_PRESSURE">1.65/h · pressure-corrected (Appendix D)</option>
          <option value={SMOOTH_90_FLEX}>1.30/h · pressure-corrected (smooth 90°)</option>
        </select></label>
      {m.bend===SMOOTH_90_FLEX&&<p>Select only when the source specifies smooth 90° welding elbows. Requires imported unflanged-end evidence and no explicit K override. Older ACCDB projects may need reimport. Does not change the SIFs.</p>}
      <label className="flex gap-2"><input data-testid="3d-source-accdb-elastic" type="checkbox" checked={m.useAccdbElastic===true} onChange={e=>set({useAccdbElastic:e.target.checked})}/>Use declared ACCDB modulus and Poisson ratio (cold = T1)</label>
      <details className="border border-slate-700 rounded p-2 space-y-2">
        <summary>Appendix D elbow range SIF</summary>
        <p>For isolated, unflanged source elbows. Applies to displacement-range stress only. Load pressure, elbow flexibility and sustained indices are unchanged. Reimport older ACCDB projects to include source junction checks.</p>
        <label className="flex items-center gap-2">Factor pressure (MPa)<input type="number" min="0" step="any" className="ws-select" data-testid="3d-range-sif-pressure" value={range.pressureMPa??''} onChange={e=>changeRange('pressureMPa',e.target.value)}/></label>
        <label className="flex items-center gap-2">Factor modulus (MPa)<input type="number" min="0" step="any" className="ws-select" data-testid="3d-range-sif-modulus" value={range.modulusMPa??''} onChange={e=>changeRange('modulusMPa',e.target.value)}/></label>
        <label className="flex items-center gap-2">Reference for P and E<input type="text" maxLength={300} className="ws-select" data-testid="3d-range-sif-source" value={range.source??''} onChange={e=>changeRange('source',e.target.value)}/></label>
        <button type="button" className="ws-btn" data-testid="3d-range-sif-apply" disabled={!rangeReady} onClick={()=>{set({rangeBendSif:{method:'APP_D_PRESSURE',pressureMPa:Number(range.pressureMPa),modulusMPa:Number(range.modulusMPa),source:range.source.trim()}});setRangeDraft(null);}}>Apply to range stress</button>
        {m.rangeBendSif&&<button type="button" className="ws-btn" onClick={()=>{set({rangeBendSif:null});setRangeDraft(null);}}>Use original range SIF</button>}
        <p role="status">{m.rangeBendSif?'Applied settings: '+m.rangeBendSif.pressureMPa+' MPa / '+m.rangeBendSif.modulusMPa+' MPa.':'No range SIF correction selected.'}</p>
      </details>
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
        <p>Review imported values in Model &amp; Screening → Geometry table → Pieces before enabling. A changed model or installation temperature invalidates the profile. The calculated report records whether it applied.</p>
      </>}
    </fieldset>
    </div>
  </details>;
}

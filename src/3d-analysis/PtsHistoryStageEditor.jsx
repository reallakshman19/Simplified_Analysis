import React from 'react';
import {newPtsLoadRow,newPtsStage,PTS_STAGE_DOFS} from './PtsHistoryStageFields.js';

export default function PtsHistoryStageEditor({path,stages,onStages,nodeIds,historyFields,onHistoryFields,disabled=false}){
 const update=(i,fn)=>onStages(stages.map((s,j)=>j===i?fn(s):s));
 const reorder=(i,d)=>{const next=[...stages];[next[i],next[i+d]]=[next[i+d],next[i]];onStages(next);};
 const load=(i,j,fn)=>update(i,s=>({...s,loadRows:s.loadRows.map((r,k)=>k===j?fn(r):r)}));
 const control=(k,v)=>onHistoryFields({...historyFields,[k]:v});
 const choose=(k,label,options)=><label className="grid gap-0.5">{label}<select data-testid={'pts-history-'+k} className="ws-select" value={historyFields[k]} onChange={e=>control(k,e.target.value)}><option value="">Choose explicitly</option>{options.map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>;
 const numeric=(k,label)=><label className="grid gap-0.5">{label}<input data-testid={'pts-history-'+k} className="ws-input" type="number" step="any" value={historyFields[k]} onChange={e=>control(k,e.target.value)}/></label>;
 const bool=(k,label)=>choose(k,label,[['YES','Yes'],['NO','No']]);
 const max=path==='INDEPENDENT'?1:path==='ADAPTIVE_HISTORY'?2:32;
 return <fieldset disabled={disabled} className="space-y-2" data-testid="pts-stage-editor">
  <legend className="font-semibold">Ordered signed load stages</legend>
  <p>Every load row uses exact live node identity. Enter all six signed components in N and Nmm (0 for absent). No row means zero loads at that stage.</p>
  {stages.map((s,i)=><section className="border border-slate-600 rounded p-2 space-y-1" data-testid="pts-stage-row" key={i}>
   <div className="flex flex-wrap gap-1 items-center"><strong>Stage {i+1}{path==='ADAPTIVE_HISTORY'?' · '+(i===0?'cold sustained':'hot operating'):''}</strong>
    <button type="button" className="ws-btn ws-btn-sm" aria-label={'Move stage '+(i+1)+' up'} disabled={i===0} onClick={()=>reorder(i,-1)}>↑</button>
    <button type="button" className="ws-btn ws-btn-sm" aria-label={'Move stage '+(i+1)+' down'} disabled={i===stages.length-1} onClick={()=>reorder(i,1)}>↓</button>
    <button type="button" className="ws-btn ws-btn-sm" aria-label={'Remove stage '+(i+1)} onClick={()=>onStages(stages.filter((_,j)=>i!==j))}>Remove</button></div>
   <label className="grid">Stage ID<input className="ws-input" data-testid="pts-stage-id" value={s.id} onChange={e=>update(i,v=>({...v,id:e.target.value}))}/></label>
   <label className="grid">Thermal basis<select className="ws-select" data-testid="pts-stage-thermal-mode" value={s.thermalMode} onChange={e=>update(i,v=>({...v,thermalMode:e.target.value}))}><option value="">Choose explicitly</option><option value="OFF">Off (zero strain)</option><option value="UNIFORM_STRAIN">Uniform strain</option></select></label>
   <label className="grid">Signed strain (mm/mm)<input className="ws-input" data-testid="pts-stage-strain" type="number" step="any" value={s.thermalStrain} onChange={e=>update(i,v=>({...v,thermalStrain:e.target.value}))}/></label>
   {s.loadRows.map((r,j)=><div className="border border-slate-500 rounded p-1 space-y-1" key={j} data-testid="pts-stage-load-row">
    <label className="grid">Load node<select className="ws-select" data-testid="pts-stage-load-node" value={r.nodeId} onChange={e=>load(i,j,v=>({...v,nodeId:e.target.value}))}><option value="">Select live node</option>{nodeIds.map(id=><option key={id} value={id}>{id}</option>)}</select></label>
    <div className="grid grid-cols-2 gap-1">{PTS_STAGE_DOFS.map((k,d)=><label key={k} className="grid">{['Fx','Fy','Fz','Mx','My','Mz'][d]} ({d<3?'N':'Nmm'})<input className="ws-input" data-testid={'pts-stage-load-'+k} type="number" step="any" value={r.components[k]} onChange={e=>load(i,j,v=>({...v,components:{...v.components,[k]:e.target.value}}))}/></label>)}</div>
    <button type="button" className="ws-btn ws-btn-sm" onClick={()=>update(i,v=>({...v,loadRows:v.loadRows.filter((_,k)=>j!==k)}))}>Remove load row</button>
   </div>)}
   <button type="button" className="ws-btn ws-btn-sm" data-testid="pts-stage-add-load" disabled={s.loadRows.length>=nodeIds.length} onClick={()=>update(i,v=>({...v,loadRows:[...v.loadRows,newPtsLoadRow()]}))}>Add nodal load</button>
  </section>)}
  <button type="button" className="ws-btn ws-btn-sm" data-testid="pts-stage-add" disabled={stages.length>=max} onClick={()=>onStages([...stages,newPtsStage()])}>Add stage</button>
  {path==='ADAPTIVE_HISTORY'&&<section className="border border-slate-600 rounded p-2 space-y-1"><h3 className="font-semibold">Explicit adaptive thermal history controls</h3>
   <p>Cold and hot stages must have equal mechanical inputs. Generated increments and cycle checkpoints retain the same load basis. No existing solver defaults are changed.</p>
   <div className="grid grid-cols-2 gap-2">
    {choose('incrementsMode','Operating increments',[['AUTO','Automatic adaptive'],['MANUAL','Manual equal increments']])}
    {historyFields.incrementsMode==='MANUAL'&&numeric('operatingIncrements','Count (1–32)')}
    {bool('rampSustained','Ramp initial sustained loads')}{bool('warmStart','Warm-start predictor')}
    {numeric('maxIterations','Max iterations (1–1000)')}{numeric('forceToleranceN','Force tolerance (N)')}
    {numeric('gapToleranceMm','Gap tolerance (mm)')}{numeric('thermalSubsteps','Thermal substeps (1–128)')}
    {bool('refine','Adaptive recovery refinement')}{bool('sustainedFriction','Physical sustained friction')}
    {choose('cycleMode','Thermal cycle',[['NONE','Single operating leg'],['REVERSE','Cool, reverse and reheat']])}
    {historyFields.cycleMode==='REVERSE'&&numeric('reverseThermalFactor','Reverse factor (−1 to <0)')}
   </div></section>}
 </fieldset>;
}

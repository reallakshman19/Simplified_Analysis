import {ReviewedCaseCoverage} from './ReviewedCaseCoverage.jsx';
import {reviewedCaseCoverage} from './reviewedCaseCoverage.js';
import {Bm3ReducerParams} from './Bm3ReducerParams.jsx';
import {bm3WhatIf,validBm3Multiplier,validBm3BendFactor} from './model/bm3ReviewSettings.js';
import {bm3CaseSif,bm3CaseRole} from './solvers/bm3NativeCase.js';
import {bm3SustainedBendBasis} from './solvers/bm3SustainedReview.js';
import {Bm3TeeParams} from './Bm3TeeParams.jsx';
import {useEffect,useState} from 'react';
import {createLatestRunner} from './run/runInWorker.js';
import {weldoletSifReview} from './weldoletSifReview.js';
import {downloadTextFile} from '../core/pcfx/pcfxFileUtils.js';
import {reviewedCaseExport} from './reviewedCaseExport.js';

const labels={
 '1001-P':[[6,'L6 · SUS · W + P1 + H'],[4,'L4 · OPE · W + T1 + P1 + H'],[5,'L5 · OPE · W + T1 + P2 + H']],
 'RELIEF-FLANGED':[[4,'L4 · SUS label · W + T2 + P1 + H'],[3,'L3 · OPE · W + T1 + P1 + H'],[6,'L6 · OPE · W + T2 + P1 + H'],[7,'L7 · OPE control · W + P1']],
 'INLET-SEPARATOR-SKID-C2':[[2,'L2 · SUS · W + P1'],[4,'L4 · SUS replay · W + P1'],[1,'L1 · OPE · W + T1 + P1'],[3,'L3 · OPE replay · W + T1 + P1']],
};

export const editionLabels={
 B31_3_2018_APPENDIX_D:'ASME B31.3-2018 · Appendix D',
 B31_3_2022_B31J_2017:'ASME B31.3-2022 · B31J-2017',
};
const hasCaseStiffness=job=>job.project.edition==='B31_3_2018_APPENDIX_D'&&job.project.mechanicalInputs?.bends?.some(b=>b.recordedElbowStiffness&&b.flangedEnds?.count===0&&b.declaredK==null);
const needsOriginalAccdb=receipt=>['MISSING_FLANGE_CLASSIFICATION','MISSING_RECORDED_BASIS','INCOMPLETE_PRESSURE_SLOTS'].includes(receipt.reasonCode);
const pressureLabel=basis=>({PMAX:'Pmax',OFF:'Off',HYDRO:'Hydrostatic'})[basis]??basis;
function AppliedElbowBasis({receipt,factor}){
 if(!receipt)return 'Recorded stiffness';
 if(receipt.source==='Explicit bend K')return <>Manual K {factor(receipt.requestedK)}<br/>Recorded K {factor(receipt.recordedK)}</>;
 if(receipt.retained)return <>
  <strong>{pressureLabel(receipt.pressureBasis)}{receipt.pressureBasis!=='OFF'&&receipt.modulusBasis?' / '+receipt.modulusBasis:''} requested · recorded K retained</strong>
  <br/>{receipt.reason}
  {needsOriginalAccdb(receipt)&&<><br/>Reimport the original ACCDB to check the missing source data.</>}
 </>;
 return <>
  {pressureLabel(receipt.pressureBasis)}{receipt.pressureBasis==='PMAX'?' (P'+receipt.slot+')':''} · {factor(receipt.pressureMPa)} MPa<br/>
  {receipt.modulusBasis} · {format(receipt.modulusMPa,1)} MPa
 </>;
}
const format=(value,digits=3)=>Number.isFinite(value)?value.toFixed(digits):'Unavailable';
function BendNode({node,onLocate}){
 return onLocate?<button type="button" className="ws-btn ws-btn-sm" title={'Locate source bend node '+node} onClick={()=>onLocate(node)}>{node}</button>:node;
}
const casesFor=project=>project.sustainedReplay
 ? [[project.sustainedReplay.caseNumber,'L'+project.sustainedReplay.caseNumber+' · SUS · '+project.sustainedReplay.expression]]
 : labels[project.name]??[];
const bourdonLabel=v=>({NONE:'Off',TRANSLATION:'Translation only',TRANSLATION_AND_ROTATION:'Translation + rotation'})[v]??'Not available';

export function Bm3BendParams({job,onLocate,elbowConfig,onElbowConfig,reviewOverrides,onReviewOverrides,caseReceipt}){
 const project=job.project,review=project.sustainedReplay;
 const changeOverride=(key,value)=>{const next={...reviewOverrides};if(value==null)delete next[key];else next[key]=value;onReviewOverrides(Object.keys(next).length?next:null);};
 const changeFriction=(id,value)=>{const next={...reviewOverrides?.frictionMultipliers};if(value==null)delete next[id];else next[id]=value;changeOverride('frictionMultipliers',Object.keys(next).length?next:null);};
 const changeFactor=(caseId,owner,field,value)=>{
  const all={...reviewOverrides?.bendFactors}, perCase={...all[caseId]}, fields={...perCase[owner]};
  if(value==null)delete fields[field];else fields[field]=value;
  if(Object.keys(fields).length)perCase[owner]=fields;else delete perCase[owner];
  if(Object.keys(perCase).length)all[caseId]=perCase;else delete all[caseId];
  changeOverride('bendFactors',Object.keys(all).length?all:null);
 };
 const pressures=[...new Set(project.mechanicalInputs?.members?.map(m=>m.pressuresMPa?.[0]).filter(Number.isFinite)??[])];
 const kt=reviewOverrides?.tangentialStiffnessNPerMm;
 const matchingReceipt=caseReceipt?.importToken===job.importToken&&caseReceipt?.settingsKey===JSON.stringify([elbowConfig?.mode==='CUSTOM'?elbowConfig.overrides?.[caseReceipt?.caseNumber]??null:null,reviewOverrides??null,project.projectionOverride??null])?caseReceipt:null;
 return <><details open={review?true:undefined} className="mt-3 space-y-2 text-sm" data-testid="sa-reviewed-case-params">
  <summary>{review?'Source mechanics: reviewed case':'Source mechanics: BM3 cases'}</summary>
  {review&&<><p>{job.sourceFiles?.model??project.name} · {job.sourceFiles?.report??'Verified CAESAR report'}</p>
  <p>{editionLabels[project.edition]} · L{review.caseNumber} (SUS) {review.expression} · Ambient {format(review.ambientC)} °C</p>
  <p>Applied P1: {pressures.length===1?format(pressures[0])+' MPa':pressures.length?'Varies by member':'Unavailable'}. Source Bourdon: {bourdonLabel(project.bourdon)}.</p></>}
  <label>Bourdon override <select data-testid="sa-reviewed-bourdon" value={reviewOverrides?.bourdon??''}
    onChange={e=>changeOverride('bourdon',e.target.value||null)}>
    <option value="">Use source setting</option><option value="NONE">Off (what-if)</option><option value="TRANSLATION">Translation only (what-if)</option>
    <option value="TRANSLATION_AND_ROTATION">Translation + rotation (what-if)</option>
  </select></label>
  <AmbientOverride key={job.importToken+':'+(reviewOverrides?.ambientC??'source')} value={reviewOverrides?.ambientC}
   onApply={value=>changeOverride('ambientC',value)} />
  <NumericOverride key={'kt:'+kt} label="Tangential friction stiffness (N/mm)" id="sa-reviewed-kt" value={kt}
   valid={v=>Number.isFinite(v)&&v>0&&Number.isFinite(1/v)} onApply={v=>changeOverride('tangentialStiffnessNPerMm',v)}/>
  <p>Blank stiffness keeps the original solver behavior. A multiplier of 0 disables tangential friction only. Supports that already have zero friction stay at zero.</p>
  {casesFor(project).map(([id])=>{
   const value=reviewOverrides?.frictionMultipliers?.[id];
   return <NumericOverride key={id+':'+value} label={'L'+id+' friction multiplier'} value={value} id={'sa-reviewed-friction-L'+id}
    valid={validBm3Multiplier} onApply={v=>changeFriction(id,v)}/>;
  })}
  <p>Overrides leave the source intact. Save the 3D Calc project to keep them; reopen and reimport the matching original ACCDB to reuse them. A what-if run is not compared to CAESAR.</p>
  </details><EffectiveSettings {...{job,reviewOverrides,elbowConfig,caseReceipt}}/><Bm3ReducerParams {...{job,reviewOverrides,changeOverride}} caseReceipt={matchingReceipt}/><Bm3BendSourceParams {...{job,onLocate,elbowConfig,onElbowConfig}}/><ExplicitBendParams {...{job,onLocate,reviewOverrides,changeFactor}}/><Bm3TeeParams {...{job,reviewOverrides,onReviewOverrides}} caseReceipt={matchingReceipt}/></>;
}
function ExplicitBendParams({job,onLocate,reviewOverrides,changeFactor}){
 const project=job.project,cases=casesFor(project);
 const [caseId,setCaseId]=useState(cases[0]?.[0]??null);
 const bends=project.mechanicalInputs?.bends??[];
 const [owner,setOwner]=useState(bends[0]?.owner??'');
 const bend=bends.find(b=>b.owner===owner);
 if(!bend||caseId==null)return null;
 const isSustained=bm3CaseRole(project,caseId)==='SUS';
 const member=project.mechanicalInputs.members.find(m=>m.id===owner.replace(/^BEND-/u,'E'));
 const caseSif=bm3CaseSif(project.edition,'SUS',bend.caseSifBasis);
 const indices=isSustained?bm3SustainedBendBasis(project.edition,{...bend,caseSif},member?.pressuresMPa?.[0])?.indices:null;
 const fields=reviewOverrides?.bendFactors?.[caseId]?.[owner];
 const control=(key,label)=><NumericOverride key={caseId+':'+owner+':'+key+':'+fields?.[key]}
  id={'sa-bm3-manual-'+key} label={label} value={fields?.[key]} valid={validBm3BendFactor}
  onApply={value=>changeFactor(caseId,owner,key,value)}/>;
 return <details className="mt-3 space-y-2 text-sm" data-testid="sa-bm3-explicit-bend-params">
  <summary>Explicit bend overrides (what-if)</summary>
  <p>Apply to one source bend in one load case. Values must be at least 1. Restore returns to the recorded or configured case basis.</p>
  <label>Load case <select value={caseId} onChange={e=>setCaseId(Number(e.target.value))}>
   {cases.map(([id,label])=><option key={id} value={id}>{label}</option>)}
  </select></label>
  <label>Source bend <select value={owner} onChange={e=>setOwner(e.target.value)}>
   {bends.map(b=><option key={b.owner} value={b.owner}>{b.sourceNode??b.owner} · {b.owner}{reviewOverrides?.bendFactors?.[caseId]?.[b.owner]?' (edited)':''}</option>)}
  </select></label>
  <BendNode node={bend.sourceNode} onLocate={bend.sourceNode?onLocate:undefined}/>
  <p>Recorded K: {format(bend.k)}. Manual K takes precedence over the case pressure setting for this bend.</p>
  {[bend.k,bend.rigidity?.EIy_Nmm2,bend.rigidity?.EIz_Nmm2].every(v=>Number.isFinite(v)&&v>0)?control('k','Manual K'):<p>Manual K is unavailable without recorded bending rigidity.</p>}
  {indices?<><p>Source sustained indices: {format(indices[0])} in-plane / {format(indices[1])} out-of-plane. These edits affect sustained stress only, not the solved loads.</p>
   {control('sustainedInPlane','Sustained in-plane index')}
   {control('sustainedOutOfPlane','Sustained out-of-plane index')}</>:<p>No supported sustained bend stress calculation for this bend and case.</p>}
 </details>;
}

function NumericOverride({label,id,value,valid,onApply}){
 const [draft,setDraft]=useState(value??'');
 const number=Number(draft), accepted=draft!==''&&valid(number);
 return <div className="flex flex-wrap gap-2 items-center">
  <label>{label} <input data-testid={id} type="number" step="any" className="ws-input w-28" value={draft} onChange={e=>setDraft(e.target.value)}/></label>
  <button type="button" className="ws-btn ws-btn-sm" aria-label={'Apply '+label} disabled={!accepted||number===value} onClick={()=>onApply(number)}>Apply</button>
  {value!=null&&<button type="button" className="ws-btn ws-btn-sm" aria-label={'Restore '+label} onClick={()=>onApply(null)}>Restore</button>}
 </div>;
}
function AmbientOverride({value,onApply}){
 const [draft,setDraft]=useState(value??'');
 const number=Number(draft);
 const valid=draft!==''&&Number.isFinite(number)&&number>-273.15;
 return <div className="space-y-1">
  <label className="block">Ambient override (°C) <input data-testid="sa-reviewed-ambient" type="number" step="any" className="ws-input w-24"
   value={draft} onChange={e=>setDraft(e.target.value)} /></label>
  <div className="flex flex-wrap gap-2">
   <button type="button" className="ws-btn ws-btn-sm" disabled={!valid||number===value} onClick={()=>onApply(number)}>Apply ambient override</button>
   {value!=null&&<button type="button" className="ws-btn ws-btn-sm" onClick={()=>onApply(null)}>Restore source ambient</button>}
  </div>
  {draft!==''&&!valid&&<p role="alert">Enter a temperature above −273.15 °C.</p>}
 </div>;
}
function EffectiveSettings({job,reviewOverrides,elbowConfig,caseReceipt}){
 const {project}=job;
 const kelvin=project.thermalBasis?.installationTemperature;
 const sourceAmbient=project.sustainedReplay?.ambientC??(Number.isFinite(kelvin)?kelvin-273.15:null);
 const elbow=elbowConfig?.mode==='CUSTOM'?elbowConfig.overrides?.[caseReceipt?.caseNumber]:null;
 const current=caseReceipt!=null&&caseReceipt.importToken===job.importToken&&
  caseReceipt.settingsKey===JSON.stringify([elbow??null,reviewOverrides??null,project.projectionOverride??null]);
 const a=current?caseReceipt.effectiveSettings:null;
 const temp=v=>Number.isFinite(v)?format(v)+' °C':'Not available';
 const friction=reviewOverrides?.frictionMultipliers?.[caseReceipt?.caseNumber];
 const pending=current?'Not reported':'Run a case';
 const rows=[
  ['Ambient / installation temperature',temp(sourceAmbient),reviewOverrides?.ambientC!=null?temp(reviewOverrides.ambientC):'No override',a?temp(a.ambientC):pending],
  ['Bourdon',bourdonLabel(project.bourdon),reviewOverrides?.bourdon?bourdonLabel(reviewOverrides.bourdon):'No override',a?bourdonLabel(a.bourdon):pending],
  ['Tangential friction stiffness','Original stick behavior',reviewOverrides?.tangentialStiffnessNPerMm==null?'No override':reviewOverrides.tangentialStiffnessNPerMm+' N/mm',
    a?a.tangentialStiffnessNPerMm==null?'Not active':a.tangentialStiffnessNPerMm+' N/mm · '+a.activeFrictionStiffnessContacts+' active contacts':pending],
  ['Case friction multiplier','Source support values',friction??'No override',a?a.frictionMultiplier==null?'Source coefficients unchanged':a.sourceFrictionalContacts?a.frictionMultiplier+' × source coefficients':'Not active: no source friction':pending],
  ['Contacts with friction enabled','Per-support source coefficients','No override',a?a.frictionalContacts+' of '+a.contacts+' modeled contacts':pending],
 ];
 return <details className="mt-3 space-y-2 text-sm" data-testid="sa-effective-settings">
  <summary>Effective settings</summary>
  <p>{a?'Last verified run: '+caseReceipt.caseId:caseReceipt&&caseReceipt.importToken===job.importToken?'Settings changed. Run the case again.':'Run a source case to see its applied settings.'}</p>
  <div className="ws-table-wrap overflow-x-auto"><table className="ws-table"><thead><tr>
   {['Setting','Source','Override','Applied'].map(h=><th scope="col" key={h}>{h}</th>)}
  </tr></thead><tbody>{rows.map(([name,...cells])=><tr key={name}><th scope="row">{name}</th>
   {cells.map((cell,i)=><td key={i}>{cell}</td>)}</tr>)}</tbody></table></div>
  <p>Contact counts describe the solver inputs, not whether a support stuck, slid, or lifted off. Comparison tolerances are not solver settings.</p>
 </details>;
}
function Bm3BendSourceParams({job,onLocate,elbowConfig,onElbowConfig}){
 const bends=job.project.mechanicalInputs?.bends??[];
 const configurable=hasCaseStiffness(job);
 const missingEvidence=job.project.edition==='B31_3_2018_APPENDIX_D'&&!configurable&&bends.some(b=>
  b.declaredK==null&&(b.flangedEnds?.count==null||(b.flangedEnds.count===0&&!b.recordedElbowStiffness)));
 return <details data-testid="sa-bm3-bend-params" className="mt-3 space-y-2 text-sm">
  <summary>Bend factors · BM3 source</summary>
  <p><strong>Code edition:</strong> {editionLabels[job.project.edition]??'Not specified'}</p>
  <p>The source table is read-only. Edit the load-case stiffness basis below where supported; SIF pressure and multiplier are reported in BM3 Results.</p>
  {missingEvidence&&<p>Recorded elbow stiffness is in use. To choose a different stiffness basis, reimport the original ACCDB so the app can read the missing bend data.</p>}
  {configurable&&<fieldset className="space-y-2" data-testid="sa-bm3-elbow-settings">
   <legend>Elbow stiffening by load case</legend>
   <label>Stiffening profile <select aria-label="Stiffening profile" value={elbowConfig?.mode??'RECORDED'} onChange={e=>onElbowConfig({digest:job.expectedDigest,mode:e.target.value,overrides:elbowConfig?.overrides??{}})}>
    <option value="RECORDED">Keep recorded stiffness</option><option value="CUSTOM">Set by load case</option>
   </select></label>
   <p>Choose the stiffness basis from the source case settings. This does not change the applied load pressure or frame elastic modulus.</p>
   {elbowConfig?.mode==='CUSTOM'&&casesFor(job.project).map(([id])=>{
    const overrides=elbowConfig.overrides??{}, current=overrides[id]??{pressure:'RECORDED',modulus:'EC'};
    const update=patch=>onElbowConfig({...elbowConfig,overrides:{...overrides,[id]:{...current,...patch}}});
    return <div key={id} className="flex flex-wrap items-center gap-2">
     <span>L{id}</span>
     <label>Stiffening pressure <select aria-label={'L'+id+' stiffening pressure'} value={current.pressure} onChange={e=>update({pressure:e.target.value})}>
      <option value="RECORDED">Keep recorded</option><option value="PMAX">PMax (P1–P9)</option><option value="OFF">Off</option>
      {Array.from({length:9},(_,i)=><option key={i} value={'P'+(i+1)}>{'P'+(i+1)}</option>)}
      <option value="HYDRO">Hydrostatic</option>
     </select></label>
     <label>Stiffening modulus <select aria-label={'L'+id+' stiffening modulus'} value={current.modulus} disabled={current.pressure==='RECORDED'||current.pressure==='OFF'} onChange={e=>update({modulus:e.target.value})}>
      <option value="EC">Cold (EC)</option>
      {Array.from({length:9},(_,i)=><option key={i} value={'EH'+(i+1)} disabled={!job.project.mechanicalInputs?.bends?.every(b=>Number.isFinite(b.elbowHotModuliMPa?.[i])&&b.elbowHotModuliMPa[i]>0)}>{'EH'+(i+1)+' (hot)'}</option>)}
     </select></label>
    </div>;
   })}
   {elbowConfig?.mode==='CUSTOM'&&<p>Unavailable source inputs are not assumed. Missing pressure data leaves the recorded stiffness in use, with a reason shown in Results.</p>}
  </fieldset>}
  <div className="overflow-x-auto"><table><thead><tr><th>Bend node</th><th>Flanged ends</th><th>Source K override</th></tr></thead>
   <tbody>{job.project.mechanicalInputs?.bends?.map(b=><tr key={b.owner}>
    <td><BendNode node={b.sourceNode} onLocate={b.sourceNode?onLocate:undefined}/></td>
    <td>{b.flangedEnds?.count??'Unknown'}</td><td>{b.declaredK==null?'None':format(b.declaredK)}</td>
   </tr>)}</tbody></table></div>
 </details>;
}


function WeldoletSifPanel({surfaces,evidence,compare,setCompare}){

 const solved=new Map(surfaces.map(s=>[s.member,s]));
 const data=(evidence??[]).filter(e=>solved.has(e.branchId));
 if(!data.length)return null;
 const formatFactors=v=>v?.map(x=>format(x,6)).join(' / ')??'Unavailable';
 return <details data-testid="sa-bm3-weldolet-sif" className="space-y-2">
  <summary>Weldolet SIF and sustained indices (read-only)</summary>
  <p>Run factors are at the header centerline; reducing branch factors are at the physical surface. These are review values only. They do not change loads or stiffness. The Sustained Stress view uses these indices for supported sections.</p>
  <label><input type="checkbox" checked={compare} onChange={e=>setCompare(e.target.checked)}/> Use CAESAR comparison assumptions</label>
  {compare&&<p>Uses r/rp = 0.85 only when the fitting radius was not declared. Allows matching nominal section through non-adjacent rigid spans for comparison only. A declared radius always takes precedence.</p>}
  {data.map(item=>{
    const s=solved.get(item.branchId), review=weldoletSifReview(item,compare);
    return <div key={item.branchId} data-testid="sa-bm3-weldolet-sif-row">
     <strong>Junction {s.node} · ACCDB pointer {item.sourcePointer}</strong>
     <p>Fitting radius rp: {review.rpMm==null?'Unavailable':format(review.rpMm)+' mm'}{review.radiusSource?' · '+review.radiusSource:''}{review.ratioLimited?' · r/rp limited to 0.60':''}</p>
     {review.headerBasis&&<p>Header basis: {review.headerBasis}</p>}
     <div className="overflow-x-auto"><table><thead><tr><th>Station</th><th>Displacement SIF (in / out / torsion)</th><th>Sustained index (in / out / torsion)</th></tr></thead><tbody>
      <tr><td>Run centerline ({item.runIds.join(' / ')})</td><td>{formatFactors(review.run?.sif)}</td><td>{formatFactors(review.run?.ssi)}</td></tr>
      <tr><td>Branch surface ({s.member}, {format(s.offsetMm)} mm)</td><td>{formatFactors(review.branch?.sif)}</td><td>{formatFactors(review.branch?.ssi)}</td></tr>
     </tbody></table></div>
     {review.warning&&<p>{review.warning}</p>}
    </div>;
  })}
 </details>;
}

function ReviewedComparison({rows,reference,whatIf,onLocate}){
 const [show,setShow]=useState(true);
 const byId=new Map(rows.map(r=>[r.id,r]));
 if(whatIf)return <p>CAESAR comparison hidden for this what-if run.</p>;
 if(!reference?.length)return <p>No compatible CAESAR component stress rows were found in this ACCDB.</p>;
 return <details open data-testid="sa-reviewed-comparison" className="space-y-2">
  <summary>Reviewed bend comparison</summary>
  <label><input type="checkbox" checked={show} onChange={e=>setShow(e.target.checked)}/> Show CAESAR values and difference</label>
  <div className="overflow-x-auto"><table><thead><tr><th>Bend / report node</th><th>Physical section</th><th>SA (MPa)</th>{show&&<><th>CAESAR (MPa)</th><th>Δ SA−CAESAR (MPa)</th></>}</tr></thead>
  <tbody>{reference.filter(x=>!x.straight).map(ref=>{
   const row=byId.get(ref.id), sa=row?.stressMPa;
   return <tr key={ref.id} data-testid="sa-reviewed-comparison-row"><td>{row?<BendNode node={row.node} onLocate={onLocate}/>:ref.owner} / {ref.node}</td><td>{ref.station}</td><td>{Number.isFinite(sa)?format(sa):row?.reason??'Not scored'}</td>{show&&<><td>{format(ref.stressMPa)}</td><td>{format(Number.isFinite(sa)?sa-ref.stressMPa:null)}</td></>}</tr>;
  })}</tbody></table></div>
  {show&&reference.some(x=>x.straight)&&<details data-testid="sa-reviewed-straight-controls"><summary>Adjacent straight-pipe controls (CAESAR reference)</summary>
   <p>These are not bend sections and are not included in the bend comparison.</p>
   <ul>{reference.filter(x=>x.straight).map(ref=><li key={ref.id}>{ref.station} · node {ref.node} · {format(ref.stressMPa)} MPa</li>)}</ul>
  </details>}
 </details>;
}
function SectionStressPanel({rows,onLocate,operating}){
 const type=operating?'operating':'sustained';
 if(!rows?.length&&!operating)return null;
 const available=rows?.filter(r=>!r.reason).length??0, fmt=v=>format(v,4);
 return <details open={operating?true:undefined} data-testid={'sa-bm3-'+type+'-stress'} className="space-y-2">
  <summary>{operating?'Operating Stress':'Sustained Stress'} ({available} of {rows?.length??0} sections calculated)</summary>
  <p>{operating?operating.basis:'Read-only recovery from solved loads and source geometry. Not a code compliance check.'}</p>
  {operating&&<p>{operating.reason??'Bend outlet tangents only. Other sections are not verified. No allowable or pass/fail is assigned.'}</p>}
  {!!rows?.length&&<div className="overflow-x-auto"><table><thead><tr><th>Source node</th><th>Physical section</th><th>Stress (MPa)</th><th>Calculation details</th></tr></thead>
  <tbody>{rows.map(r=><tr key={r.id} data-testid={'sa-bm3-'+type+'-row'}>
   <td><BendNode node={r.node} onLocate={onLocate}/></td><td>{r.station}</td><td>{r.reason?'Not scored':fmt(r.stressMPa)}</td>
   <td>{r.reason??<details><summary>Section, indices and loads</summary>
    <p>{operating?<>Source nominal wall used; corrosion allowance not deducted. Source allowance: {Number.isFinite(r.sourceCorrosionMm)?fmt(r.sourceCorrosionMm)+' mm':'not recorded'}</>:<>Source corrosion allowance {fmt(r.corrosion)} mm</>} · OD {fmt(r.section.od)} mm · nominal wall {fmt(r.section.nominalWall)} mm · remaining wall {fmt(r.section.effectiveWall)} mm</p>
    <p>Area {fmt(r.section.area)} mm² · section modulus {fmt(r.section.sectionModulus)} mm³</p>
    <p>Indices (in / out / torsion / axial): {r.indices.map(fmt).join(' / ')} · {r.factorBasis}</p>
    <p>Applied pressure {fmt(r.appliedPressureMPa)} MPa · pressure / axial / bending / torsion stress (MPa): {[r.pressureMPa,r.axialMPa,r.bendingMPa,r.torsionMPa].map(fmt).join(' / ')}</p>
    <p>Axial {fmt(r.axialN)} N · moments in / out / torsion (N·m): {[r.inPlaneNmm,r.outOfPlaneNmm,r.torsionNmm].map(v=>fmt(v/1000)).join(' / ')}</p>
    <p>Physical tangent (X/Y/Z): {r.tangent.map(fmt).join(' / ')}</p>
   </details>}</td></tr>)}</tbody></table></div>}
 </details>;
}

export function Bm3SourceCasePanel({job,onLocate,elbowConfig,reviewOverrides,embedded=false,onCaseReceipt}){
 const review=job.project.sustainedReplay;
 const cases=casesFor(job.project);
 const [runner]=useState(()=>createLatestRunner());
 const [selection,setSelection]=useState(cases[0]?.[0]??null);
 const [compare,setCompare]=useState(false);
 const [view,setView]=useState("supports");
 const [busy,setBusy]=useState(false),[display,setDisplay]=useState(null);
 useEffect(()=>()=>runner.cancel(),[runner]);
 const settings=elbowConfig?.mode==='CUSTOM'?elbowConfig.overrides?.[selection]:undefined;
 const settingsKey=JSON.stringify([settings??null,reviewOverrides??null,job.project.projectionOverride??null]);
 const run=async()=>{
  setDisplay(null);onCaseReceipt?.(null);setBusy(true);
  try {
   const {payload,project,expectedDigest}=job;
   const data=await runner.start('bm3-accdb-source-case',{payload,project,expectedDigest,caseNumber:selection,elbowSettings:settings,reviewOverrides});
   setDisplay({...data,settingsKey});
   if(data.effectiveSettings)onCaseReceipt?.({effectiveSettings:data.effectiveSettings,caseId:data.caseId,caseNumber:selection,importToken:job.importToken,settingsKey});
  }
  catch(e){if(e.name!=='AbortError')setDisplay({error:e.message,settingsKey});}
  finally {setBusy(false);}
 };
 const factor=v=>Number.isFinite(v)?v.toFixed(3):'Unavailable';
 const cell=v=>Array.isArray(v)?v.map(n=>Number(n).toFixed(2)).join(' / '):'Unavailable';
 const exportResults=()=>{
  if(busy||display?.settingsKey!==settingsKey)return;
  const report=reviewedCaseExport(job,display,reviewOverrides,settings);
  if(report)downloadTextFile('reviewed-case-'+report.case.id+'-'+report.mode+'.json',
   JSON.stringify(report,null,2)+'\n','application/json');
 };
 const retainedBends=display?.bendFactors?.filter(b=>b.elbowStiffness?.retained).length??0;
 const Container=embedded?'div':'details';
 return <Container data-testid="sa-bm3-case-panel" className="space-y-2 text-sm">
  {embedded?<p className="font-semibold">{job.project.name}</p>:<summary>{review?'Reviewed source case':'BM3 source cases'} · {job.project.name}</summary>}
  <p>Run a source case on the original ACCDB geometry. Results are SA native reactions, not the stored CAESAR benchmark.</p>
  <label>Load expression <select value={selection??''} disabled={busy} data-testid="sa-bm3-case-select" onChange={e=>{setSelection(Number(e.target.value));setDisplay(null);onCaseReceipt?.(null);}}>
   {cases.map(([id,text])=><option key={id} value={id}>{text}</option>)}
  </select></label>
  <button type="button" className="ws-btn ws-btn-sm" data-testid="sa-bm3-case-run" disabled={busy||!selection} onClick={run}>{busy?'Solving…':'Run source case'}</button>
  {display&&display.settingsKey!==settingsKey&&<p>Case settings changed. Run the case again to see updated results.</p>}
  {display&&display.settingsKey===settingsKey&&<div role="status" data-testid="sa-bm3-case-result">
   {display.error?<p>{display.error}</p>:<>
    <p>{display.caseId} · {display.rows.length} support stations · equilibrium residual {display.residual.toExponential(3)} N</p>
    {embedded&&review&&<button type="button" className="ws-btn ws-btn-sm" onClick={exportResults}>Download reviewed results (JSON)</button>}
    {embedded&&<div className="flex flex-wrap gap-1 py-2" role="group" aria-label="Reviewed case views">
     {[['supports','Support loads'],['stress','Stress & comparison'],['factors','K & SIF'],...(review?[['coverage','Coverage']]:[])].map(([id,label])=>
      <button type="button" key={id} aria-pressed={view===id}
       className={'ws-btn ws-btn-sm '+(view===id?'ws-btn-primary':'')} onClick={()=>setView(id)}>{label}</button>)}
    </div>}
    {embedded&&review&&view==='coverage'&&<ReviewedCaseCoverage coverage={reviewedCaseCoverage(job,display,reviewOverrides,settings)}/>}
    <div hidden={embedded&&view!=='supports'} className="overflow-x-auto">
    <table><thead><tr><th>Source node</th><th>Force X/Y/Z (N)</th><th>Moment X/Y/Z (N·m)</th></tr></thead><tbody>
    {display.rows.map(r=><tr key={r.station}><td>{r.station}</td><td>{cell(r.force)}</td><td>{cell(r.moment)}</td></tr>)}
    </tbody></table></div>
    <div hidden={embedded&&view!=='stress'} className="space-y-2">
    {!!(display.weldoletSurfaces?.length||display.unmodeledWeldolets?.length)&&<details data-testid="sa-bm3-weldolet-surfaces">
     <summary>Weldolet branch surfaces</summary>
     <p>Geometry and branch-side forces. Directional flexibility is shown where its inputs are supported. Weldolet SIF is not applied.</p>
     {display.weldoletSurfaces.some(r=>r.flexibility?.headerBasis.startsWith("CAESAR comparison"))&&<p>CAESAR comparison basis enabled: nominal section through non-adjacent rigid members. This is not a code compliance check.</p>}
     {!!display.weldoletSurfaces?.length&&<div className="overflow-x-auto"><table><thead><tr><th>Junction</th><th>Branch</th><th>Surface offset (mm)</th><th>Elastic length (mm)</th><th>Branch k (in / out / torsion)</th><th>Spring (N·m/°)</th><th>Force X/Y/Z (N)</th><th>Moment X/Y/Z (N·m)</th></tr></thead><tbody>
      {display.weldoletSurfaces.map(r=><tr key={r.member}><td title={"ACCDB SIF pointer "+r.sourcePointer}>{r.node}</td><td>{r.member}</td><td>{format(r.offsetMm)}</td><td>{format(r.elasticLengthMm)}</td><td title={r.flexibility?.headerBasis??r.flexibilityNote??undefined}>{r.flexibility?[r.flexibility.branch.inPlane,r.flexibility.branch.outOfPlane,r.flexibility.branch.torsional].map(factor).join(" / "):"Geometry only"}</td><td title={r.flexibility?"Source elastic modulus "+format(r.flexibility.modulusMPa,1)+" MPa":undefined}>{r.flexibility?(Object.entries(r.springNmPerDeg).map(([axis,v])=>axis+" "+format(v,1)).join(", ")||"None (unity)"):"Not applied"}</td><td>{cell(r.force)}</td><td>{cell(r.moment)}</td></tr>)}
     </tbody></table></div>}
     {display.unmodeledWeldolets?.map(r=><p key={r.nodeId}>{r.nodeId}: {r.reason}</p>)}
    </details>}
    <WeldoletSifPanel surfaces={display.weldoletSurfaces??[]} evidence={job.project.mechanicalInputs?.weldoletSifEvidence} compare={compare} setCompare={setCompare}/>
    {review&&<ReviewedComparison rows={display.sustainedStress?.declared??[]} reference={job.reference} whatIf={!!job.project.projectionOverride||bm3WhatIf(settings,reviewOverrides,selection)} onLocate={onLocate}/>}
    <SectionStressPanel rows={(compare?display.sustainedStress?.comparison:null)??display.sustainedStress?.declared} onLocate={onLocate}/>
    {display.operatingStress&&<SectionStressPanel operating={display.operatingStress} rows={display.operatingStress.rows} onLocate={onLocate}/>}
    </div>
    <div hidden={embedded&&view!=='factors'}>
    <details open={embedded||undefined} data-testid="sa-bm3-bend-factors">
     <summary>Bend factors from this solved case</summary>
     <p><strong>{editionLabels[job.project.edition]??'Code edition not specified'}</strong></p>
     <p>Applied K comes from the solved frame. Case SIF is a separate calculation for the selected BM3 load case and does not change stiffness or certify code stress. {review?'Verified single-flange corrections are shown in Flanged ends.':'No flange-end correction is applied.'}</p>
     {!!retainedBends&&<p>{retainedBends} of {display.bendFactors.length} bends retained recorded K. See the elbow stiffness basis for each reason.</p>}
     <div className="overflow-x-auto"><table><thead><tr><th>Source bend</th><th>Source node</th><th>Load pressure (MPa)</th><th>Elbow stiffness basis</th><th>Applied K in / out</th><th>Geometry estimate K</th><th>Uncorrected mesh SIF in / out</th><th>Flanged ends</th><th>Case SIF in / out</th><th>SIF pressure and basis</th></tr></thead><tbody>
      {display.bendFactors?.map(b=><tr key={b.owner}><td>{b.owner}</td><td><BendNode node={b.node} onLocate={onLocate}/></td><td>{factor(b.pressureMPa)}</td><td data-testid="sa-bm3-elbow-basis"><AppliedElbowBasis receipt={b.elbowStiffness} factor={factor}/></td><td>{factor(b.flexibilityInPlane)} / {factor(b.flexibilityOutOfPlane)}</td><td>{factor(b.geometryK)}</td><td>{factor(b.sifInPlane)} / {factor(b.sifOutOfPlane)}</td><td title={b.flangedEnds?`ACCDB bend pointer ${b.flangedEnds.pointer}; raw TYPE ${b.flangedEnds.type??"not available"}`:undefined}>{b.flangedEnds?.count??'Unknown'}{b.flangedEnds?.correction&&<> · corrected (×{factor(b.flangedEnds.correction.coefficient)})</>}</td>
      <td data-testid="sa-bm3-case-sifs">{b.caseSif?format(b.caseSif.inPlane,6)+' / '+format(b.caseSif.outOfPlane,6):'Unavailable'}</td>
      <td>{b.caseSif?<>{format(b.caseSif.pressureMPa)} MPa · {b.caseSif.pressureBasis==='P1'?'P1':'Highest declared (P'+b.caseSif.slot+')'}<br/>{b.caseSif.category} · ×{b.caseSif.multiplier}{b.requestedSustainedIndices&&<><br/>Explicit stress index requested. See sustained stress rows for applied indices.</>}</>:'Unavailable'}</td></tr>)}
     </tbody></table></div>
    </details>
    </div>
   </>}
  </div>}
 </Container>;
}

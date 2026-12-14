import {useEffect,useState} from 'react';
import {createLatestRunner} from './run/runInWorker.js';

const labels={
 '1001-P':[[6,'L6 · SUS · W + P1 + H'],[4,'L4 · OPE · W + T1 + P1 + H'],[5,'L5 · OPE · W + T1 + P2 + H']],
 'RELIEF-FLANGED':[[4,'L4 · SUS label · W + T2 + P1 + H'],[3,'L3 · OPE · W + T1 + P1 + H'],[6,'L6 · OPE · W + T2 + P1 + H'],[7,'L7 · nonthermal · W + P1']],
 'INLET-SEPARATOR-SKID-C2':[[2,'L2 · SUS · W + P1'],[4,'L4 · SUS replay · W + P1'],[1,'L1 · OPE · W + T1 + P1'],[3,'L3 · OPE replay · W + T1 + P1']],
};

const editionLabels={
 B31_3_2018_APPENDIX_D:'ASME B31.3-2018 · Appendix D',
 B31_3_2022_B31J_2017:'ASME B31.3-2022 · B31J-2017',
};
const format=(value,digits=3)=>Number.isFinite(value)?value.toFixed(digits):'Unavailable';
function BendNode({node,onLocate}){
 return onLocate?<button type="button" className="ws-btn ws-btn-sm" title={'Locate source bend node '+node} onClick={()=>onLocate(node)}>{node}</button>:node;
}
export function Bm3BendParams({job,onLocate}){
 return <details data-testid="sa-bm3-bend-params" className="mt-3 space-y-2 text-sm">
  <summary>Bend factors · BM3 source</summary>
  <p><strong>Code edition:</strong> {editionLabels[job.project.edition]??'Not specified'}</p>
  <p>Read-only. Load-case SIF pressure and multiplier are shown in BM3 Results. These settings do not alter the stiffness used by the solver.</p>
  <div className="overflow-x-auto"><table><thead><tr><th>Bend node</th><th>Flanged ends</th><th>Source K override</th></tr></thead>
   <tbody>{job.project.mechanicalInputs?.bends?.map(b=><tr key={b.owner}>
    <td><BendNode node={b.sourceNode} onLocate={b.sourceNode?onLocate:undefined}/></td>
    <td>{b.flangedEnds?.count??'Unknown'}</td><td>{b.declaredK==null?'None':format(b.declaredK)}</td>
   </tr>)}</tbody></table></div>
 </details>;
}

export function Bm3SourceCasePanel({job,onLocate}){
 const [runner]=useState(()=>createLatestRunner()), cases=labels[job.project.name]??[];
 const [selection,setSelection]=useState(cases[0]?.[0]??null);
 const [busy,setBusy]=useState(false),[display,setDisplay]=useState(null);
 useEffect(()=>()=>runner.cancel(),[runner]);
 const run=async()=>{
  setDisplay(null);setBusy(true);
  try {setDisplay(await runner.start('bm3-accdb-source-case',{...job,caseNumber:selection}));}
  catch(e){if(e.name!=='AbortError')setDisplay({error:e.message});}
  finally {setBusy(false);}
 };
 const factor=v=>Number.isFinite(v)?v.toFixed(3):'Unavailable';
 const cell=v=>Array.isArray(v)?v.map(n=>Number(n).toFixed(2)).join(' / '):'Unavailable';
 return <details data-testid="sa-bm3-case-panel" className="space-y-2 text-sm">
  <summary>BM3 source cases · {job.project.name}</summary>
  <p>Run a source case on the original ACCDB geometry. Results are SA native reactions, not the stored CAESAR benchmark.</p>
  <label>Load expression <select value={selection??''} disabled={busy} data-testid="sa-bm3-case-select" onChange={e=>{setSelection(Number(e.target.value));setDisplay(null);}}>
   {cases.map(([id,text])=><option key={id} value={id}>{text}</option>)}
  </select></label>
  <button type="button" className="ws-btn ws-btn-sm" data-testid="sa-bm3-case-run" disabled={busy||!selection} onClick={run}>{busy?'Solving…':'Run BM3 source case'}</button>
  {display&&<div role="status" data-testid="sa-bm3-case-result">
   {display.error?<p>{display.error}</p>:<>
    <p>{display.caseId} · {display.rows.length} support stations · equilibrium residual {display.residual.toExponential(3)} N</p>
    <table><thead><tr><th>Source node</th><th>Force X/Y/Z (N)</th><th>Moment X/Y/Z (N·m)</th></tr></thead><tbody>
    {display.rows.map(r=><tr key={r.station}><td>{r.station}</td><td>{cell(r.force)}</td><td>{cell(r.moment)}</td></tr>)}
    </tbody></table>
    <details data-testid="sa-bm3-bend-factors">
     <summary>Bend factors from this solved case</summary>
     <p><strong>{editionLabels[job.project.edition]??'Code edition not specified'}</strong></p>
     <p>Applied K comes from the solved frame. Case SIF is a separate calculation for the selected BM3 load case and does not change stiffness or certify code stress. No flange-end correction is applied.</p>
     <div className="overflow-x-auto"><table><thead><tr><th>Source bend</th><th>Source node</th><th>Load pressure (MPa)</th><th>Applied K in / out</th><th>Geometry K</th><th>Base model SIF in / out</th><th>Flanged ends</th><th>Case SIF in / out</th><th>SIF pressure and basis</th></tr></thead><tbody>
      {display.bendFactors?.map(b=><tr key={b.owner}><td>{b.owner}</td><td><BendNode node={b.node} onLocate={onLocate}/></td><td>{factor(b.pressureMPa)}</td><td>{factor(b.flexibilityInPlane)} / {factor(b.flexibilityOutOfPlane)}</td><td>{factor(b.geometryK)}</td><td>{factor(b.sifInPlane)} / {factor(b.sifOutOfPlane)}</td><td title={b.flangedEnds?`ACCDB bend pointer ${b.flangedEnds.pointer}; raw TYPE ${b.flangedEnds.type??"not available"}`:undefined}>{b.flangedEnds?.count??'Unknown'}</td>
      <td data-testid="sa-bm3-case-sifs">{b.caseSif?format(b.caseSif.inPlane,6)+' / '+format(b.caseSif.outOfPlane,6):'Unavailable'}</td>
      <td>{b.caseSif?<>{format(b.caseSif.pressureMPa)} MPa · {b.caseSif.pressureBasis==='P1'?'P1':'Highest declared (P'+b.caseSif.slot+')'}<br/>{b.caseSif.category} · ×{b.caseSif.multiplier}</>:'Unavailable'}</td></tr>)}
     </tbody></table></div>
    </details>
   </>}
  </div>}
 </details>;
}

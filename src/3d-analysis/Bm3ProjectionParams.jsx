import {useState} from 'react';
import {editionLabels} from './Bm3SourceCasePanel.jsx';

export function Bm3ProjectionParams({source,applied,initial,busy,error,onApply,onRestore}){
 const [edition,setEdition]=useState(initial?.edition??'');
 const [owner,setOwner]=useState(initial?.unflanged?.owner??'');
 const bends=source.project.mechanicalInputs.bends;
 const eligible=bends.filter(b=>b.flangedEnds?.count===1&&b.flangedEnds.correction&&b.declaredK==null);
 const target=eligible.find(b=>b.owner===owner);
 const editionAvailable=bends.every(b=>b.flangedEnds?.count===0||b.owner===target?.owner);
 const request={...(edition?{edition}:{}),...(target?{unflanged:{owner:target.owner,pointer:target.flangedEnds.pointer}}:{})};
 const allowed=Object.keys(request).length&&(!edition||editionAvailable);
 const reset=()=>{setEdition('');setOwner('');onRestore();};
 return <details className="mt-3 space-y-2 text-sm" data-testid="sa-reviewed-reprojection">
  <summary>Recalculate code edition or flange correction (what-if)</summary>
  <p>Source edition: {editionLabels[source.project.edition]}. Recalculation uses the original ACCDB, OUT and profile. It does not change flange hardware, load pressure, or the imported geometry.</p>
  <label className="block">End correction <select data-testid="sa-reprojection-bend" value={owner} disabled={busy} onChange={e=>setOwner(e.target.value)}>
   <option value="">Keep recorded flange ends</option>
   {eligible.map(b=><option key={b.owner} value={b.owner}>Remove the one-end correction at node {b.sourceNode}</option>)}
  </select></label>
  <label className="block">Recalculation edition <select data-testid="sa-reprojection-edition" value={edition} disabled={busy} onChange={e=>setEdition(e.target.value)}>
   <option value="">Keep source edition</option>
   <option value="B31_3_2018_APPENDIX_D" disabled={!editionAvailable}>B31.3-2018 Appendix D (unflanged only)</option>
  </select></label>
  {!editionAvailable&&<p>Appendix D what-if requires all bends to be unflanged. Two-end correction is not editable.</p>}
  <p>Clear manual bend K and sustained indices when comparing this change by itself.</p>
  <button type="button" className="ws-btn ws-btn-sm" data-testid="sa-reprojection-apply" disabled={busy||!allowed} onClick={()=>onApply(request)}>{busy?'Recalculating…':'Recalculate from original files'}</button>
  <button type="button" className="ws-btn ws-btn-sm" data-testid="sa-reprojection-restore" disabled={busy||!(applied||edition||owner)} onClick={reset}>Restore source mechanics</button>
  <p role="status" data-testid="sa-reprojection-status">{applied?
    'Applied to next reviewed solve: '+editionLabels[applied.edition]+(applied.projectionOverride?.unflanged?' · unflanged '+applied.projectionOverride.unflanged.owner:''):
    'Source mechanics in use. Saved selections need recalculation before taking effect.'}</p>
  {error&&<p role="alert">{error}</p>}
 </details>;
}

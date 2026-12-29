import React,{useEffect,useRef,useState} from 'react';
import {useAnalysisStore} from './AnalysisStore.js';
import {useAppStore} from '../store/appStore.js';
import {downloadTextFile} from '../core/pcfx/pcfxFileUtils.js';
import {buildNativeOpe2Variant,restoreNativeOpe2VariantDraft} from './run/ptsNativeOpe2VariantDraft.js';
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export function PtsOpe2GroupDraftControls({groupKey,groupValues,preview,onApply}){
 const rev=useAnalysisStore(s=>s.analysisRevision),archive=useAnalysisStore(s=>s.archivedSourceSketch),[stage,setStage]=useState(null),[undo,setUndo]=useState(null),[message,setMessage]=useState(''),[busy,setBusy]=useState(false),generation=useRef(0);
 const read=useAnalysisStore.getState,settings=()=>useAppStore.getState().getResolvedEngineeringSettings();
 useEffect(()=>{generation.current++;setStage(null);setUndo(null);setMessage('');setBusy(false);return()=>{generation.current++;};},[rev,archive]);
 useEffect(()=>{generation.current++;setBusy(false);},[groupKey,groupValues]);
 const current={key:groupKey,values:groupValues};
 const valid=(g,p)=>generation.current===g&&p.status==='READY'&&p.snapshot.matches(read(),settings());
 async function save(format){
  const g=++generation.current;setBusy(true);setMessage('');
  const p=await buildNativeOpe2Variant(read(),current,settings());if(g!==generation.current)return;setBusy(false);
  if(!valid(g,p)){setMessage(p.message??'Current source changed; review again.');return;}
  if(format==='uxml')downloadTextFile('Reviewed_OPE2_Variant.uxml',p.xml,'application/xml');else downloadTextFile('Reviewed_OPE2_Group_Draft.json',JSON.stringify(p.draft,null,2)+'\n','application/json');
  setMessage('Separate '+format.toUpperCase()+' saved · original source unchanged.');
 }
 async function stageFile(file){
  const g=++generation.current;setStage(null);setMessage('');if(!file)return;
  try{if(file.size>250000)throw Error('Draft exceeds 250 kB');const draft=JSON.parse(await file.text());if(g!==generation.current)return;setBusy(true);const p=await restoreNativeOpe2VariantDraft(read(),draft,settings());if(g!==generation.current)return;setBusy(false);
   if(!valid(g,p))throw Error(p.message??'Current source changed.');setStage({draft:p.draft,group:p.groupReview.group,rows:p.groupReview.rows,skipped:p.groupReview.skipped});setMessage('Draft source and reviewed ledger verified; apply to working selection explicitly.');
  }catch(e){if(g===generation.current){setBusy(false);setMessage(e.message);}}
 }
 async function applyDraft(){
  if(!stage)return;const g=++generation.current;setBusy(true);const p=await restoreNativeOpe2VariantDraft(read(),stage.draft,settings());if(g!==generation.current)return;setBusy(false);
  if(!valid(g,p)){setMessage(p.message??'Current source changed.');setStage(null);return;}
  const next=p.draft.groupRequest;setUndo({before:structuredClone(current),after:structuredClone(next)});onApply(next);setStage(null);setMessage('Restored working group selection. Review before running.');
 }
 return <section data-testid="native-ope2-draft-controls" className="border border-slate-600 p-1.5 grid gap-1">
  <p>Separate case variant files, bound to the original source and exact reviewed case inputs. The original UXML and model stay unchanged.</p>
  <button className="ws-btn" disabled={busy||!preview?.groupReview} onClick={()=>save('uxml')}>Export separate OPE2 UXML variant</button><button className="ws-btn" disabled={busy||!preview?.groupReview} onClick={()=>save('json')}>Save OPE2 review draft</button>
  <label>Restore OPE2 review draft<input aria-label="Restore OPE2 review draft JSON" type="file" accept=".json,application/json" onChange={e=>stageFile(e.target.files?.[0])}/></label>
  {stage&&<div data-testid="native-ope2-draft-preview"><p>{stage.group.label} · {stage.rows.length} reviewed member override(s)</p>{stage.rows.map(r=><p key={r.id}>{r.id}: {JSON.stringify(r.fields)}</p>)}{stage.skipped.map((r,i)=><p key={i}>{r.id} · {r.reason}</p>)}<button className="ws-btn" disabled={busy} onClick={applyDraft}>Apply restored OPE2 draft</button></div>}
  {undo&&<button className="ws-btn" disabled={busy||!same(current,undo.after)} onClick={()=>{onApply(undo.before);setUndo(null);setMessage('Previous working group selection restored. Review before running.');}}>Undo restored OPE2 draft</button>}
  {message&&<p role="status" data-testid="native-ope2-draft-status">{message}</p>}
 </section>;
}

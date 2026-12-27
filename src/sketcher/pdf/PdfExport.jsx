import React,{useState,useEffect,useRef} from 'react';
import {useSketchStore} from '../SketcherStore.js';
import {useAppStore} from '../../store/appStore.js';
import {pdfFields,pdfFieldGroups,pdfPaperSizes,pdfQuickFields,pdfSettingsOverrides} from './pdfSettings.js';
import {createPdfDrawing,pdfInputSha256,pdfDrawingWitness,pdfDrawingCurrent,validDrawingPdf} from './drawingUxml.js';
const defaults=()=>({paper:'A3',width:16.5,height:11.7,...Object.fromEntries(Object.entries(pdfFields).map(([key,f])=>[key,f.value]))});
const makeWorker=()=>new Worker(new URL('iso-pdf/pdf-worker.js',new URL(import.meta.env.BASE_URL,window.location.origin)));
export function PdfExport(){
 const nodes=useSketchStore(s=>s.nodes),segments=useSketchStore(s=>s.segments),source=useSketchStore(s=>s.sourceModel),revision=useSketchStore(s=>s.modelRevision),caseProfile=useSketchStore(s=>s.sketchCaseProfile),frame=useAppStore(s=>s.projectFrame);
 const [values,setValues]=useState(defaults),[job,setJob]=useState(null);
 const dialog=useRef(null),worker=useRef(null),url=useRef(null),sequence=useRef(0),witness=useRef(null);
 const dispose=()=>{sequence.current++;worker.current?.terminate();worker.current=null;if(url.current)URL.revokeObjectURL(url.current);url.current=null;witness.current=null;};
 const current=()=>pdfDrawingCurrent(witness.current,useSketchStore.getState(),useAppStore.getState().projectFrame);
 useEffect(()=>{if(witness.current&&!current()){dispose();setJob({status:'STALE',message:'Sketch changed; re-export the current drawing.'});}},[nodes,segments,source,revision,caseProfile,frame]);
 useEffect(()=>()=>dispose(),[]);
 function styleChange(){if(job?.status==='READY'||job?.status==='RUNNING'){dispose();setJob({status:'STALE',message:'Style settings changed; render again.'});}}
 function setField(k,v){styleChange();setValues(old=>({...old,[k]:v}));}
 function paper(v){styleChange();setValues(old=>({...old,paper:v,...(pdfPaperSizes[v]?{width:pdfPaperSizes[v][0],height:pdfPaperSizes[v][1]}:{})}));}
 function cancel(){dispose();setJob({status:'IDLE',message:'Isometric PDF export cancelled.'});}
 const clickDownload=u=>{const a=document.createElement('a');a.href=u;a.download='sketcher-isometric.pdf';a.click();};
 async function render(e){
  e.preventDefault();dispose();const id=sequence.current;
  witness.current=pdfDrawingWitness(useSketchStore.getState(),useAppStore.getState().projectFrame);
  setJob({status:'RUNNING',message:'Preparing current drawing…'});
  const failure=msg=>{if(sequence.current===id){worker.current?.terminate();worker.current=null;setJob({status:'ERROR',message:msg});}};
  try{
   const options=Object.fromEntries(Object.entries(values).map(([k,v])=>[k,k==='width'||k==='height'||typeof pdfFields[k]?.value==='number'?(String(v).trim()===''?NaN:Number(v)):v]));
   const settings=pdfSettingsOverrides(options),drawing=createPdfDrawing(useSketchStore.getState(),useAppStore.getState().projectFrame),inputSha256=await pdfInputSha256(drawing.text);
   if(sequence.current!==id||!current())return;
   const w=makeWorker();worker.current=w;
   w.onmessage=({data})=>{
    if(sequence.current!==id||data.id!==id||!current())return;
    if(data.phase){setJob({status:'RUNNING',message:data.phase});return;}
    if(data.error||!validDrawingPdf(data.bytes,data.receipt,inputSha256)){failure(data.error||'Renderer PDF/receipt did not bind the current drawing.');return;}
    worker.current?.terminate();worker.current=null;url.current=URL.createObjectURL(new Blob([data.bytes],{type:'application/pdf'}));
    setJob({status:'READY',message:data.receipt.pages+' sheets · '+data.receipt.layoutClashes+' layout clashes · '+data.receipt.qaFindings+' QA findings',warning:drawing.warning,receipt:data.receipt,url:url.current});
    clickDownload(url.current);
   };
   w.onerror=e=>failure(e.message||'PDF renderer failed to start.');
   w.postMessage({id,xml:drawing.text,settings,inputSha256});
  }catch(e){failure(String(e?.message??e));}
 }
 const renderField=k=>{const f=pdfFields[k],v=values[k],id='iso-pdf-'+k;
  return <label key={k} className="grid gap-1">{typeof f.value==='boolean'?<span><input data-testid={id} type="checkbox" checked={v} onChange={e=>setField(k,e.target.checked)}/> {f.label}</span>:<>{f.label}{f.options?<select data-testid={id} className="ws-input" value={v} onChange={e=>setField(k,e.target.value)}>{Object.entries(f.options).map(([a,b])=><option key={a} value={a}>{b}</option>)}</select>:<input data-testid={id} className="ws-input" type="number" min={f.min} max={f.max} step={f.step} required value={v} onChange={e=>setField(k,e.target.value)}/>}</>}</label>;
 };
 return <><button data-testid="sketcher-iso-pdf-open" className="ws-btn ws-btn-sm w-full" disabled={!segments.length} onClick={()=>dialog.current.showModal()}>Export isometric PDF</button>
 <dialog ref={dialog} className="bg-slate-900 text-slate-100 border border-slate-600 rounded p-4 max-w-[750px] w-[95vw] max-h-[90vh] overflow-auto" aria-label="Export isometric PDF" onCancel={()=>{if(job?.status==='RUNNING')cancel();}}>
 <h2 className="text-lg font-bold">Export isometric PDF</h2>
 <p className="text-sm text-slate-300">Vector drawing via the pinned source renderer. First run downloads Pyodide/NumPy/Matplotlib from its CDN; your UXML is processed in the browser worker, not uploaded. Drawing layout/QA is not engineering approval.</p>
 <form onSubmit={render}>
 <label>Landscape sheet <select data-testid="iso-pdf-paper" value={values.paper} onChange={e=>paper(e.target.value)}>{[...Object.keys(pdfPaperSizes),'Custom'].map(x=><option key={x}>{x}</option>)}</select></label>
 {values.paper==='Custom'&&<div className="flex gap-2">{['width','height'].map(k=><label key={k}>{k} (in) <input type="number" min={k==='width'?16:10} max={k==='width'?48:36} step="any" required value={values[k]} onChange={e=>setField(k,e.target.value)}/></label>)}</div>}
 <div className="grid grid-cols-2 gap-2">{pdfQuickFields.map(renderField)}</div>
 {Object.entries(pdfFieldGroups).map(([k,v])=><details key={k}><summary>{k}</summary><div className="grid grid-cols-2 gap-2">{Object.keys(v).map(renderField)}</div></details>)}
 <div className="flex gap-2 mt-2"><button type="button" className="ws-btn" disabled={job?.status==='RUNNING'} onClick={()=>{styleChange();setValues(defaults());}}>Restore defaults</button><button className="ws-btn" type="submit" disabled={job?.status==='RUNNING'}>Render PDF</button>{job?.status==='RUNNING'&&<button className="ws-btn" type="button" onClick={cancel}>Cancel export</button>}<button className="ws-btn" type="button" onClick={()=>{if(job?.status==='RUNNING')cancel();dialog.current.close();}}>Close</button></div>
 </form>
 {job&&<div data-testid="sketcher-iso-pdf-status" role="status">{job.status} · {job.message}{job.warning&&<p>{job.warning}</p>}</div>}
 {job?.status==='READY'&&current()&&<button className="ws-btn" data-testid="sketcher-iso-pdf-download" onClick={()=>{if(current()&&url.current)clickDownload(url.current);}}>Download again</button>}
 </dialog></>;
}

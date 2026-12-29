import {VectorModelExport} from './svg/VectorModelExport.jsx';
import {browserReplacement,replacementWitness,matchesReplacement} from './adapters/replacementProtection.js';
import {useAppStore} from '../store/appStore.js';
import React,{useEffect,useMemo,useRef,useState} from 'react';
import {formatStagedSupportCounts} from './adapters/stagedSupportRecognition.js';
import {useSketchStore} from './SketcherStore';
import {downloadTextFile} from '../core/pcfx/pcfxFileUtils.js';
import {fileProcessSummary} from './commands/fileProcessFill.js';
import {accdbNotes} from '../core/geometry/adapters/readEngineeringSourceFile.js';
import {reconciliationNote} from '../core/geometry/adapters/accdbNodeCoordinates.js';
import {AccdbToUxmlButton} from '../components/AccdbToUxmlButton.jsx';
import {PdfExport} from './pdf/PdfExport.jsx';
export function SourceImport({readOnly=false}){
  const sourceModel=useSketchStore(s=>s.sourceModel),nodes=useSketchStore(s=>s.nodes),segments=useSketchStore(s=>s.segments);
  const sourceFormat=sourceModel?.format,uxmlLoaded=sourceModel?.schema==='uxml-source/v1';
  const [audit,setAudit]=useState(null);
  const caseProfile=useSketchStore(s=>s.sketchCaseProfile),frame=useAppStore(s=>s.projectFrame);
  const auditCurrent=audit&&audit.sourceModel===sourceModel&&audit.nodes===nodes&&audit.segments===segments&&audit.caseProfile===caseProfile&&audit.frame===frame;
  const [message,setMessage]=useState(''),[busy,setBusy]=useState(false),worker=useRef(null),ticket=useRef(0);
  const stop=()=>{ticket.current++;worker.current?.terminate();worker.current=null;};
  useEffect(()=>()=>stop(),[]);
  const cancel=()=>{stop();setBusy(false);setMessage('Import cancelled; existing model unchanged.');};
  const load=async e=>{
    const file=e.target.files?.[0];e.target.value='';if(!file)return;
    stop();const token=ticket.current,initial=useSketchStore.getState();
    const {projectFrame,nextSourceOrientation}=useAppStore.getState();
    setBusy(true);setMessage('Reading source...');
    const current=()=>token===ticket.current;
    const witness=replacementWitness(initial,projectFrame,nextSourceOrientation);
    const unchanged=()=>{const app=useAppStore.getState();return matchesReplacement(witness,useSketchStore.getState(),app.projectFrame,app.nextSourceOrientation);};
    const finish=msg=>{if(!current())return;worker.current?.terminate();worker.current=null;setBusy(false);setMessage(msg);};
    try{
      const w=new Worker(new URL('./adapters/stagedImport.worker.js',import.meta.url),{type:'module'});worker.current=w;
      w.onmessage=({data})=>{
        if(!current())return;
        if(data.stage){setMessage(data.stage);return;}
        if(data.error){finish('Import error: '+data.error);return;}
        if(!unchanged()){finish('Model changed during import; source not applied. Reopen source to replace current model.');return;}
        try{const review=browserReplacement(useSketchStore.getState(),projectFrame,'Importing '+file.name);if(!review.ok){finish(review.message);return;}const r=useSketchStore.getState().applySourceImport(data.result);if(!r){finish('Enter Edit to import; saved model unchanged.');return;}useAppStore.getState().consumeSourceOrientation(nextSourceOrientation);
          if(data.conversion){finish('Converted ACCDB to UXML: '+r.segments.length+' spans, '+Object.keys(r.nodes).length+' nodes, '+data.conversion.restraintRows+' source restraint rows. Review in Support Mapper before solving.'+accdbNotes(data.conversion));return;}
          if(r.summary.sourceFormat==='cii14-reviewed-uxml'){finish('Reopened verified CII14 review exchange: '+r.segments.length+' physical members; original native bytes and review evidence retained. Production analysis HOLD.');return;}
          if(r.summary.sourceFormat==='authored-uxml'){finish('Reopened authored UXML: '+r.segments.length+' spans; '+r.diagnostics.length+' review notes. Source-independent editable graph.');return;}
          if(r.summary.sourceFormat==='uxml'){finish('Imported '+r.segments.length+' UXML pieces; '+r.diagnostics.length+' notes'+(r.sourceModel.axes?.warning?'. '+r.sourceModel.axes.warning:'')+(r.sourceModel.coordinateReconciliation?'. '+reconciliationNote(r.sourceModel.coordinateReconciliation):''));return;}
          if(r.summary.sourceFormat==='pcf'){finish('Imported '+r.segments.length+' PCF pieces; '+r.summary.unrepresented+' source records without a segment or support attachment');return;}
          finish(r.summary.records+' source records / '+r.summary.branches+' branches; '+r.summary.represented+' represented; '+r.summary.unrepresented+' retained without geometry; '+r.summary.unresolvedLinks+' unresolved links; '+r.summary.supportRecords+' supports; '+r.summary.supportTopology.attachedInterior+' exact interior attachments; '+formatStagedSupportCounts(r.summary.supportRecognition));}
        catch(error){finish('Import error: '+error.message);}
      };
      w.onerror=e=>finish('Import worker error: '+e.message);w.onmessageerror=()=>finish('Import worker response could not be decoded.');w.postMessage({file,verticalAxis:projectFrame.upAxis,orientation:nextSourceOrientation});
    }catch(err){finish('Import error: '+err.message);}
  };
  const exportAuthored=async()=>{try{const {exportAuthoredUxml}=await import('./adapters/exportAuthoredUxml.js');const s=useSketchStore.getState(),f=useAppStore.getState().projectFrame,r=exportAuthoredUxml(s,f);downloadTextFile('authored-sketch.uxml',r.text,'application/xml');setAudit({sourceModel:s.sourceModel,nodes:s.nodes,segments:s.segments,caseProfile:s.sketchCaseProfile,frame:f,report:{format:'authored UXML',status:'ready',componentChanges:[],anchorChanges:[],components:r.components,members:r.segments,supports:r.supports,loss:r.loss,peerHostReview:r.graph.supports.filter(s=>s.hostCandidates?.length!==1).map(s=>({supportId:s.id,hostCandidates:s.hostCandidates?.length??0,status:'REVIEW_REQUIRED',message:'Peer may refuse restraint without a unique explicit host.'})),notWritten:['Drafting preferences and history','Recovery checkpoints','Calc results'],peerScope:'Geometry and topology only; peer interpretation of authored support/contact/case and extension data is unqualified.'}});setMessage('Authored UXML: '+r.components+' physical component records, '+r.segments+' members, '+r.supports+' supports; '+r.loss.length+' review entries in file. Download UXML audit for the format loss manifest.');}catch(e){setMessage('Authored UXML refused: '+e.message);}};
  const exportReviewedExchange=async()=>{try{const {exportUnchangedCii14ReviewedExchange}=await import('./adapters/cii14ReviewedExchange.js');const text=exportUnchangedCii14ReviewedExchange(useSketchStore.getState());downloadTextFile('cii14-reviewed-roundtrip.uxml',text,'application/xml');setMessage('Exported unchanged reviewed UXML, including original CII source and review receipts. Production analysis HOLD.');}catch(e){setMessage(e.message);}};
  const exportUxml=async(createFile)=>{
    const {exportEditedUxml}=await import('./adapters/exportEditedUxml.js');
    const {sourceModel,nodes,segments}=useSketchStore.getState();
    const decisions=Object.entries(sourceModel?.supportMapping?.decisions??{})
      .map(([sourceId,d])=>({sourceId,action:d.action}));
    const context={format:'UXML',coordinateBasis:'uxml-axes/1: X and Y level, Z up, mm',
      notWritten:['Support Mapper rules and decisions','3D Calc inputs and results','Project settings','Drafting preferences and history','Recovery checkpoints'],
      supportDecisionsNotWritten:decisions};
    let report;
    try{
      if(useSketchStore.getState().sketchCaseProfile)throw Error('Reviewed case settings cannot be encoded in edited-source UXML. Use Sketcher Save.');
      const {text, ...changes}=exportEditedUxml({sourceModel,nodes,segments});
      report={...context,status:'ready',...changes};
      if(createFile)downloadTextFile('sketcher-edited.uxml',text,'application/xml');
      setMessage((createFile?'Exported UXML: ':'UXML check: ')+(changes.changedComponents-(changes.bendComponents??0))+' pipe section edits, '+(changes.bendNodeIds?.length??0)+' corner(s) converted to bends'+(changes.bendNodeIds?.length?' ('+changes.bendNodeIds.join(', ')+')':'')+' and '+changes.changedNodes+' node position edits. Support Mapper decisions remain in the native project.');
    }catch(err){
      report={...context,status:'not-exportable',reason:err.message};
      setMessage('UXML export not saved: '+err.message);
    }
    setAudit({sourceModel,nodes,segments,caseProfile:useSketchStore.getState().sketchCaseProfile,frame:useAppStore.getState().projectFrame,report});
  };
  return <div className="space-y-1">{!readOnly&&<><label className="ws-btn ws-btn-sm h-auto w-full cursor-pointer whitespace-normal text-center">Import PCF / staged JSON / UXML / ACCDB<input data-testid="sketcher-source-import" type="file" accept=".pcf,.uxml,.xml,.json,.accdb" className="hidden" onChange={load}/></label><AccdbToUxmlButton className="w-full" onMessage={({text})=>setMessage(text)}/>{segments.some(s=>s.properties?.sourceProcess)&&<FileProcessFill segments={segments}/>}</>}{!sourceModel&&segments.length>0&&<button data-testid="sketcher-export-authored-uxml" className="ws-btn ws-btn-sm w-full" onClick={exportAuthored}>Export authored UXML</button>}{uxmlLoaded&&<><UxmlSupportLocator/>{sourceModel?.cii14ReviewedExchange&&<button type="button" className="ws-btn ws-btn-sm w-full" onClick={exportReviewedExchange}>Export reviewed UXML (unchanged)</button>}<button type="button" className="ws-btn ws-btn-sm w-full" onClick={()=>exportUxml(true)} disabled={busy} title="Export pipe OD, wall and supported straight-run position edits">Export UXML</button>
    <button type="button" className="ws-btn ws-btn-sm w-full" disabled={busy} onClick={()=>exportUxml(false)}>Check UXML export</button></>}
    {segments.length>0&&<><PdfExport/><VectorModelExport/></>}{sourceFormat&&<details className="text-xs text-slate-300"><summary className="cursor-pointer">What gets saved?</summary>
      <p>Sketcher Save preserves the editable drawing, source evidence, review decisions and project settings.</p>
      {uxmlLoaded?<p>UXML writes pipe OD/wall and supported straight-run moves only. It keeps the original restraint records and always states its axes (Z up); it does not apply Support Mapper decisions, bend/tee moves or topology edits.</p>
        :<p>There is no edited {sourceFormat==='pcf'?'PCF':'staged JSON'} export here. Use Sketcher Save to keep the editable drawing and source records.</p>}
    </details>}
    {auditCurrent&&<div className="space-y-1 text-xs text-slate-300">
      {audit.report.status==='ready'&&<p>{audit.report.componentChanges.map(c=>c.sourceId).concat(audit.report.anchorChanges.map(a=>a.sourceId)).join(', ')|| (audit.report.format==='authored UXML'?'Authored UXML: peer scope and loss manifest available.':'No source records changed.')}</p>}
      <button type="button" className="ws-btn ws-btn-sm w-full" onClick={()=>downloadTextFile('uxml-export-audit.json',JSON.stringify(audit.report,null,2),'application/json')}>Download UXML audit</button>
    </div>}{busy&&<button className="ws-btn ws-btn-sm" onClick={cancel}>Cancel import</button>}<div data-testid="sketcher-import-summary" role="status" className="text-xs text-slate-300">{message}</div></div>;
}

function UxmlSupportLocator(){
  const nodes=useSketchStore(s=>s.nodes),selected=useSketchStore(s=>s.selectedNodeId);
  const stations=useMemo(()=>Object.entries(nodes).flatMap(([id,n])=>{
    const rows=n.meta?.uxmlSupportRecords;
    return rows?.length?[{id,label:rows.map(r=>r.name||r.componentId).join(' / ')+' ('+id+')'}]:[];
  }),[nodes]);
  if(!stations.length)return null;
  return <label className="grid gap-1 text-xs">
    <span>Find UXML support</span>
    <select className="ws-input w-full" value={stations.some(s=>s.id===selected)?selected:''} onChange={e=>{
      const id=e.target.value||null;
      useSketchStore.setState({activeTool:'select',selectedNodeId:id,selectedSegmentId:null,selectedItems:{nodes:[],segments:[]},snapNodeId:null});
    }}>
      <option value="">Select support station</option>
      {stations.map(({id,label})=><option key={id} value={id}>{label}</option>)}
    </select>
  </label>;
}
// WT-01 S-09 option A: fill the Sketcher Temp/Press fields from the file's own
// line values. Opt-in: the file values stay stored separately either way.
function FileProcessFill({segments}){
  const [overwrite,setOverwrite]=useState(false),[note,setNote]=useState('');
  const {available,fillable}=useMemo(()=>fileProcessSummary(segments,{overwrite}),[segments,overwrite]);
  const fill=()=>{const n=useSketchStore.getState().fillProcessFromFile({overwrite});setNote(n?`Filled Temp/Press on ${n} line(s) from the file (one undo step).`:'Nothing to fill.');};
  return <div className="space-y-1 text-xs text-slate-300" data-testid="sketcher-file-process">
    <p>{available} line(s) carry their own design temperature and pressure from the file.</p>
    <label className="flex items-center gap-1"><input type="checkbox" data-testid="sketcher-file-process-overwrite" checked={overwrite} onChange={e=>setOverwrite(e.target.checked)}/>Replace values already typed</label>
    <button type="button" data-testid="sketcher-file-process-fill" className="ws-btn ws-btn-sm w-full" disabled={!fillable} onClick={fill}>Fill Temp/Press from file ({fillable})</button>
    {note&&<p role="status">{note}</p>}
  </div>;
}

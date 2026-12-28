import {reviewBenchmarkVectors} from './benchmarkComparison.js';
import React,{useState,useRef,useEffect} from 'react';
import {useSketchStore} from '../SketcherStore.js';
import {useAnalysisStore} from '../../3d-analysis/AnalysisStore.js';
import {useAppStore} from '../../store/appStore.js';
import {createNativePeakFocus} from './nativePeakFocus.js';
import {makeRigidEnvelopeReview,currentRigidEnvelopeReview} from './rigidEnvelopeReview.js';
import {reviewNodeLimits,reviewElbowPeaks,reviewGaps,reviewLiftOff,clashRequest,reviewCsv} from './sketchReview.js';
const tabs=[['limits','Node limits'],['elbows','Elbow movement'],['lift','Lift-off'],['gaps','Support gaps'],['clashes','3D clearance'],['benchmark','Signed benchmark']];
const axes=['X','Y','Z'],cases=['SUS','OPE','OCC'];
const blank=()=>Object.fromEntries(axes.map(a=>[a,{threshold:'',mode:'magnitude'}]));
const finiteNumber=s=>s.trim()!==''&&Number.isFinite(Number(s))?Number(s):NaN;
function snapshot(s,c,up=useAppStore.getState().projectFrame.upAxis){return {up,nodes:s.nodes,segments:s.segments,modelRevision:s.modelRevision,analysisRevision:c.analysisRevision,receipt:c.inputReceipt,upstream:c.sketcherInput,sourceStale:c.sketcherOutOfDate,witness:c.sketcherResultWitness,loads:c.supportLoads,code:c.codeStress,calcNodes:c.nodes,calcSegments:c.segments};}
const matches=(a,b)=>a&&Object.keys(a).every(k=>a[k]===b[k]);
export function ResultsReviewPanel({up,onFocus,onPeakFocus,peakFocused}){
 const revision=useSketchStore(s=>s.modelRevision),nodes=useSketchStore(s=>s.nodes),segments=useSketchStore(s=>s.segments);
 const calc=useAnalysisStore(),selectedMember=useSketchStore(s=>s.selectedSegmentId);
 const [bodyOD,setBodyOD]=useState(''),[bodyReference,setBodyReference]=useState(''),[bodyReviews,setBodyReviews]=useState([]),[bodyMessage,setBodyMessage]=useState('');
 const [mode,setMode]=useState('limits'),[caseId,setCaseId]=useState('OPE'),[reference,setReference]=useState('SUS'),[plane,setPlane]=useState('elbow'),[limits,setLimits]=useState(blank),[clearance,setClearance]=useState(''),[bare,setBare]=useState(false);
 const [benchmark,setBenchmark]=useState(''),[pointTol,setPointTol]=useState(''),[relTol,setRelTol]=useState(''),[absTol,setAbsTol]=useState('');
 const [result,setResult]=useState(null),[running,setRunning]=useState(false),[page,setPage]=useState(0),[query,setQuery]=useState('');
 const run=useRef(null),seq=useRef(0),bound=useRef(null);
 const reset=()=>{onPeakFocus?.(null);seq.current++;run.current?.terminate();run.current=null;bound.current=null;setResult(null);setRunning(false);setPage(0);};
 const snap=snapshot({nodes,segments,modelRevision:revision},calc,up);
 const live=bound.current&&matches(bound.current,snap);
 useEffect(()=>{if(bound.current&&!matches(bound.current,snap))reset();},[revision,nodes,segments,up,calc.analysisRevision,calc.inputReceipt,calc.sketcherInput,calc.sketcherOutOfDate,calc.sketcherResultWitness,calc.supportLoads,calc.codeStress,calc.nodes,calc.segments]);
 useEffect(()=>()=>{run.current?.terminate();onPeakFocus?.(null);},[]);
 const change=(setter,value)=>{reset();setter(value);};
 const publish=(value,expected,id)=>{
  if(id!==seq.current||!matches(expected,snapshot(useSketchStore.getState(),useAnalysisStore.getState())))return;
  setResult(value);setRunning(false);setPage(0);run.current?.terminate();run.current=null;
 };
 const apply=()=>{
  reset();const s=useSketchStore.getState(),c=useAnalysisStore.getState(),expected=snapshot(s,c),id=++seq.current;bound.current=expected;
  try{
   if(mode==='clashes'){
    const request=clashRequest(s,c,{caseId,allowBare:bare,clearanceMm:finiteNumber(clearance),rigidEnvelopeReviews:bodyReviews});
    const worker=new Worker(new URL('./clashReview.worker.js',import.meta.url),{type:'module'});run.current=worker;setRunning(true);
    worker.onmessage=({data})=>{if(data.id!==id)return;publish(data.result??{status:'NOT_ASSESSED',rows:[],reason:data.error},expected,id);};
    worker.onerror=e=>publish({status:'NOT_ASSESSED',rows:[],reason:e.message||'Clearance worker error.'},expected,id);
    worker.postMessage({id,request});return;
   }
   const r=mode==='benchmark'?reviewBenchmarkVectors(s,c,caseId,JSON.parse(benchmark),finiteNumber(pointTol),finiteNumber(relTol),finiteNumber(absTol)):mode==='limits'?reviewNodeLimits(s,c,caseId,limits):mode==='elbows'?reviewElbowPeaks(s,c,caseId,plane):mode==='lift'?reviewLiftOff(s,c,caseId,reference):reviewGaps(s,up);
   publish(r,expected,id);
  }catch(e){publish({status:'NOT_ASSESSED',rows:[],reason:String(e.message??e)},expected,id);}
 };
 const addBodyReview=()=>{reset();const r=makeRigidEnvelopeReview(useSketchStore.getState(),selectedMember,finiteNumber(bodyOD),bodyReference);if(!r){setBodyMessage('Choose an exact reviewed source rigid member, explicit maximum body OD no smaller than its source pipe OD, and documented dimension reference.');return;}setBodyReviews(old=>[...old.filter(x=>x.memberId!==r.memberId),r]);setBodyMessage('Explicit envelope staged for clearance only; actual native rigid motion is still required for deformed review.');};
 const focus=row=>{
  if(!matches(bound.current,snapshot(useSketchStore.getState(),useAnalysisStore.getState())))return;
  onPeakFocus?.(null);const s=useSketchStore.getState();
  if(row.kind==='node'){const id=row.nodeId??row.id;if(!s.nodes[id])return;s.setSelectedItems({nodes:[],segments:[]});s.setSelectedNodeId(id);}
  else if(row.kind==='member'){if(s.segments.filter(m=>m.id===row.id).length!==1)return;s.setSelectedItems({nodes:[],segments:[]});s.setSelectedSegmentId(row.id);}
  else if(row.kind==='member pair'&&row.ids.every(id=>s.segments.filter(m=>m.id===id).length===1)){s.setSelectedSegmentId(null);s.setSelectedItems({nodes:[],segments:row.ids});}
  else return;
  onFocus?.('selection');
 };
 const focusPeak=(r,which)=>{const s=useSketchStore.getState(),c=useAnalysisStore.getState();if(!matches(bound.current,snapshot(s,c)))return;const peak=createNativePeakFocus(s,c,{caseId,plane,rowId:r.id,which,up});if(peak)onPeakFocus?.(peak);};
 const download=()=>{
  if(!result||!matches(bound.current,snapshot(useSketchStore.getState(),useAnalysisStore.getState())))return;
  const url=URL.createObjectURL(new Blob([reviewCsv(result)],{type:'text/csv;charset=utf-8'}));
  const a=document.createElement('a');a.href=url;a.download='sketch-review-'+mode+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 };
 const benchmarkDownload=()=>{if(!result?.comparison||!matches(bound.current,snapshot(useSketchStore.getState(),useAnalysisStore.getState())))return;const url=URL.createObjectURL(new Blob([JSON.stringify(result,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='signed-benchmark-receipt.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
 const view=live?result:null,rows=(view?.rows??[]).filter(r=>[r.id,r.nodeId,r.state,r.detail].join(' ').toLowerCase().includes(query.toLowerCase())),pages=Math.max(1,Math.ceil(rows.length/20)),at=Math.min(page,pages-1);
 const coverage=(name,c)=>c&&<details><summary>{name}: {c.checked}/{c.total} pieces covered · {c.insulationAssumed.length} bare OD assumptions</summary>{c.uncovered.map((r,i)=><div key={i}>{r.id} · {r.reason}</div>)}</details>;
 const caseChoices=mode==='clashes'?['DRAWN',...cases]:cases;
 return <section data-testid="sketch-results-review" className="flex-1 min-h-0 flex flex-col overflow-hidden">
 <div role="group" className="flex flex-wrap gap-1 items-center" aria-label="Results review modules">{tabs.map(([id,name])=><button key={id} aria-pressed={mode===id} className="ws-btn ws-btn-sm" onClick={()=>{change(setMode,id);if(id==='clashes')setCaseId('DRAWN');else if(caseId==='DRAWN')setCaseId('OPE');}}>{name}</button>)}</div>
 <div className="flex flex-wrap gap-1 items-center">
 {mode!=='gaps'&&<label>Review case <select aria-label="Review case" value={caseId} onChange={e=>change(setCaseId,e.target.value)}>{caseChoices.map(c=><option key={c}>{c}</option>)}</select></label>}
 {mode==='limits'&&axes.map(a=><label key={a}>{a} limit mm <input aria-label={a+' limit mm'} type="number" min="0" step="any" className="ws-input w-20" value={limits[a].threshold} onChange={e=>change(setLimits,{...limits,[a]:{...limits[a],threshold:e.target.value}})}/><select aria-label={a+' limit direction'} value={limits[a].mode} onChange={e=>change(setLimits,{...limits,[a]:{...limits[a],mode:e.target.value}})}>{['magnitude','positive','negative'].map(x=><option key={x}>{x}</option>)}</select></label>)}
 {mode==='elbows'&&<label>Plane <select aria-label="Review elbow plane" value={plane} onChange={e=>change(setPlane,e.target.value)}>{['elbow','XY','XZ','YZ'].map(x=><option key={x}>{x}</option>)}</select></label>}
 {mode==='lift'&&<label>Reference case <select aria-label="Review reference case" value={reference} onChange={e=>change(setReference,e.target.value)}>{cases.map(x=><option key={x}>{x}</option>)}</select></label>}
 {mode==='benchmark'&&<div className="w-full grid gap-1"><p>Independent reference JSON: source, caseId, metric movement/force/moment, unit mm/N/N m, frame GLOBAL_XYZ, upAxis, convention translation/reaction/action, rows [{'{id, pointMm:[x,y,z], value:[x,y,z]}'}]. All reference locations are critical. Set comparison tolerances before running.</p><textarea className="ws-input w-full" aria-label="Benchmark reference JSON" value={benchmark} onChange={e=>change(setBenchmark,e.target.value)}/>{[['Point tolerance mm',pointTol,setPointTol],['Relative tolerance fraction',relTol,setRelTol],['Absolute tolerance in reference unit',absTol,setAbsTol]].map(([label,value,setter])=><label key={label}>{label}<input aria-label={label} className="ws-input w-24" type="number" min="0" step="any" value={value} onChange={e=>change(setter,e.target.value)}/></label>)}</div>}
 {mode==='clashes'&&<><label>Required clearance mm <input aria-label="Required clearance mm" type="number" min="0" step="any" value={clearance} onChange={e=>change(setClearance,e.target.value)}/></label><label><input type="checkbox" checked={bare} onChange={e=>change(setBare,e.target.checked)}/> Explicit bare OD screen if insulation missing</label><details><summary>Explicit source rigid body maximum OD review</summary><div>Selected member {selectedMember??'none'}. No inferred flange/valve diameter. Provide documented conservative circular body envelope only.</div><label>Maximum body OD mm <input aria-label="Maximum body OD mm" type="number" min="0" value={bodyOD} onChange={e=>change(setBodyOD,e.target.value)}/></label><label>Envelope dimension reference <input aria-label="Envelope dimension reference" value={bodyReference} onChange={e=>change(setBodyReference,e.target.value)}/></label><button className="ws-btn ws-btn-sm" disabled={!selectedMember} onClick={addBodyReview}>Review selected body envelope</button>{bodyMessage&&<div role="status">{bodyMessage}</div>}{bodyReviews.map(r=><div key={r.memberId}>{r.memberId}: OD {r.odMm} mm · {currentRigidEnvelopeReview(useSketchStore.getState(),r)?'Reviewed screen only':'STALE'} · {r.reference}<button className="ws-btn ws-btn-sm" onClick={()=>{reset();setBodyReviews(v=>v.filter(x=>x.memberId!==r.memberId));}}>Remove envelope</button></div>)}</details></>}
 {peakFocused&&<span className="text-amber-200">Read-only solved peak review <button className="ws-btn ws-btn-sm" onClick={()=>onPeakFocus?.(null)}>Clear peak focus</button></span>}<button className="ws-btn ws-btn-sm" disabled={running} onClick={apply}>Apply review</button>{running&&<button className="ws-btn ws-btn-sm" onClick={reset}>Cancel review</button>}
 <button className="ws-btn ws-btn-sm" disabled={!view?.rows?.length} onClick={download}>Review CSV</button>{mode==='benchmark'&&<button className="ws-btn ws-btn-sm" disabled={!view?.comparison} onClick={benchmarkDownload}>Benchmark JSON</button>}<input aria-label="Filter review rows" className="ws-input" value={query} onChange={e=>{setQuery(e.target.value);setPage(0);}}/>
 </div>
 {running&&<div role="status">Checking current model envelope…</div>}
 {!running&&!view&&<div>Apply review to current inputs. Previous or changed results are withheld.</div>}
 {view&&<div data-testid="review-status" role="status">{view.status} · {view.reason??view.basis} {view.total!=null?' · '+view.evaluated+'/'+view.total+' evaluated; '+view.missing+' unavailable':''}</div>}
 <div className="flex-1 min-h-0 overflow-auto">{view&&<>{view.comparison&&<div>RMS {view.comparison.rmsError??'unknown'} · normalized RMS {view.comparison.normalizedRmsError??'unknown'} · peak {view.comparison.peak?.passed?'within tolerance':'not verified'}{view.comparison.issues.map((x,i)=><p key={i}>{x.type} · {x.referenceId??x.side??''}</p>)}</div>}{coverage('As drawn',view.drawn)}{coverage('Deformed 1×',view.deformed)}{rows.slice(at*20,(at+1)*20).map(r=><div key={r.id} data-testid="review-row" data-review-id={r.nodeId??r.id}><button className="ws-btn ws-btn-sm" onClick={()=>focus(r)}>{r.nodeId??r.name??r.id}</button> {r.detail}{mode==='elbows'&&['planar','normal'].map(which=>r.nativePeakMarkers?.[which]&&<button key={which} className="ws-btn ws-btn-sm" onClick={()=>focusPeak(r,which)}>Focus {which} peak</button>)}</div>)}</>}</div>
 {pages>1&&<div><button disabled={at===0} onClick={()=>setPage(at-1)}>Previous review page</button> {at+1}/{pages} <button disabled={at+1>=pages} onClick={()=>setPage(at+1)}>Next review page</button></div>}
 </section>;
}

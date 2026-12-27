import React,{useEffect,useMemo,useRef,useState} from 'react';
import {useAnalysisStore} from '../AnalysisStore';
import {sharedElbowPlan as planElbows} from '../view/elbowGeometry.js';
import {caseList} from '../model/loadCases.js';
import {browserTree} from './browserTree.js';
import {navigationFor} from '../workspace/navigation.js';
import {pageRows} from './pageRows.js';
import {Cable,CircleGauge} from 'lucide-react';
const OPEN_KEY='calc3d.browser.open';
function openState(){try{return JSON.parse(localStorage.getItem(OPEN_KEY))??{};}catch{return {};}}
export function ModelBrowser({onNavigate,onResultNavigate,onEquipment,supportLoads,findings=[],dock}){
  const [query,setQuery]=useState(''),[open,setOpen]=useState(openState),[pages,setPages]=useState({}),[pageSize,setPageSize]=useState(100);
  const {collapsed,width,setCollapsed,setWidth}=dock;
  const resizing=useRef(null);
  const nodes=useAnalysisStore(s=>s.nodes),
    segments=useAnalysisStore(s=>s.segments),
    verticalAxis=useAnalysisStore(s=>s.verticalAxis),
    loadCases=useAnalysisStore(s=>s.loadCases),
    params=useAnalysisStore(s=>s.params),
    codeStress=useAnalysisStore(s=>s.codeStress),
    legResults=useAnalysisStore(s=>s.legResults),
    flangeChecks=useAnalysisStore(s=>s.flangeChecks),
    nozzleChecks=useAnalysisStore(s=>s.nozzleChecks),
    modesResult=useAnalysisStore(s=>s.modesResult),
    analysisRevision=useAnalysisStore(s=>s.analysisRevision),
    unitSystem=useAnalysisStore(s=>s.unitSystem),
    connections=useAnalysisStore(s=>s.equipmentConfig.connections),
    selectedNodeId=useAnalysisStore(s=>s.selectedNodeId),
    selectedSegmentIds=useAnalysisStore(s=>s.selectedSegmentIds);
  const plan=useMemo(()=>planElbows({nodes,segments,loadCases,verticalAxis}),[nodes,segments,loadCases,verticalAxis]);
  const cases=useMemo(()=>caseList(params,loadCases),[params,loadCases]);
  const tree=useMemo(()=>browserTree({nodes,segments,elbowPlan:plan,verticalAxis,unitSystem,query,findings,connections,caseRows:cases,results:{supportLoads,codeStress,legResults,Sa_psi:params.Sa_psi,flangeChecks,nozzleChecks,modesResult:modesResult?.revision===analysisRevision?modesResult:null}}),[nodes,segments,plan,verticalAxis,unitSystem,query,cases,findings,connections,supportLoads,codeStress,legResults,params.Sa_psi,flangeChecks,nozzleChecks,modesResult,analysisRevision]);
  useEffect(()=>{try{localStorage.setItem(OPEN_KEY,JSON.stringify(open));}catch{/* storage unavailable */}},[open]);
  const activate=(r,e,zoom=false)=>{const s=useAnalysisStore.getState();if(r.kind==='equipment'){onEquipment?.(r.id,r.nodeId);if(zoom)s.requestCamera('selected');return;}if(r.nodeId&&s.nodes[r.nodeId])s.setSelectedNode(r.nodeId);else if(r.segmentId&&s.segments.some(x=>x.id===r.segmentId)){
    if(!zoom)s.toggleSegmentSelection(r.segmentId,e.shiftKey||e.ctrlKey||e.metaKey);else s.selectSegments([r.segmentId],false);
  }if(r.color)s.setColorMode(r.color);const nav=navigationFor(r);if(nav.tab)onResultNavigate?.(nav.tab,nav.caseId,nav.category);else onNavigate(nav.section??'properties');if((zoom||r.kind==='check')&&(r.nodeId||r.segmentId))s.requestCamera('selected');};
  return <><aside aria-label="Model Browser" data-testid="3d-simplified-model-browser" className="shrink-0 flex flex-col bg-slate-900 border-r border-slate-700 min-h-0" style={{width:collapsed?40:width}}>
    <div className="flex justify-between items-center p-2 gap-1"><button type="button" data-testid="3d-simplified-browser-toggle" aria-expanded={!collapsed} className="ws-btn ws-btn-sm" onClick={()=>setCollapsed(!collapsed)}>{collapsed?'›':'‹'}</button>{!collapsed&&<strong className="text-xs">Model Browser</strong>}</div>
    {!collapsed&&<><input type="search" aria-label="Search model" data-testid="3d-simplified-browser-search" className="ws-input mx-2 mb-2" placeholder="Search" value={query} onChange={e=>{setQuery(e.target.value);setPages({});}}/><label className="px-2 pb-1 text-xs">Rows per group <select aria-label="Model browser page size" className="ws-select" value={pageSize} onChange={e=>{setPageSize(Number(e.target.value));setPages({});}}>{[50,100,250].map(n=><option key={n}>{n}</option>)}</select></label><div className="overflow-y-auto flex-1 min-h-0">
      {tree.map(s=>{const p=pageRows(s.rows,pages[s.key]??0,pageSize);return <section key={s.key} data-testid={`3d-simplified-browser-section-${s.key}`}>
        <button type="button" aria-expanded={!!query||open[s.key]!==false} className="w-full text-left px-2 py-1.5 bg-slate-800 text-xs" onClick={()=>setOpen(o=>({...o,[s.key]:o[s.key]===false}))}>{open[s.key]===false&&!query?'▸':'▾'} {s.title} ({query?s.rows.length:s.count})</button>
        {(query||open[s.key]!==false)&&p.rows.map(r=><button type="button" key={`${r.kind}-${r.id}`} data-testid={`3d-simplified-browser-row-${r.kind}-${r.id}`} aria-pressed={Boolean((r.nodeId&&r.nodeId===selectedNodeId)||(r.segmentId&&selectedSegmentIds.has(r.segmentId)))} className={`w-full block text-left text-[11px] px-3 py-1 truncate hover:bg-slate-700 ${((r.nodeId&&r.nodeId===selectedNodeId)||(r.segmentId&&selectedSegmentIds.has(r.segmentId)))?'bg-sky-900/40':''}`} title={r.text} onClick={e=>activate(r,e)} onDoubleClick={e=>activate(r,e,true)} onMouseEnter={()=>useAnalysisStore.getState().setHoverId(r.nodeId??r.segmentId??null)} onMouseLeave={()=>useAnalysisStore.getState().setHoverId(null)}>{r.icon==='hanger'?<Cable size={13} className="inline mr-1 text-amber-300" aria-hidden="true"/>:r.icon==='pump'?<CircleGauge size={13} className="inline mr-1 text-sky-300" aria-hidden="true"/>:null}{r.text}</button>)}
        {(query||open[s.key]!==false)&&p.count>1&&<div className="flex items-center justify-between px-2 py-1 text-xs"><button type="button" className="ws-btn ws-btn-sm" aria-label={`Previous ${s.title} page`} disabled={!p.page} onClick={()=>setPages(o=>({...o,[s.key]:p.page-1}))}>‹</button><span>{p.page+1}/{p.count}</span><button type="button" className="ws-btn ws-btn-sm" aria-label={`Next ${s.title} page`} disabled={p.page+1===p.count} onClick={()=>setPages(o=>({...o,[s.key]:p.page+1}))}>›</button></div>}
      </section>;})}
    </div></>}
  </aside>{!collapsed&&<div role="separator" aria-label="Resize model browser" aria-orientation="vertical" tabIndex={0} className="w-1 cursor-col-resize touch-none bg-slate-800 hover:bg-sky-600" onKeyDown={e=>{if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();setWidth(w=>Math.max(180,Math.min(420,w+(e.key==='ArrowRight'?10:-10))));}}} onPointerDown={e=>{resizing.current={x:e.clientX,width};e.currentTarget.setPointerCapture(e.pointerId);}} onPointerMove={e=>{if(resizing.current)setWidth(Math.max(180,Math.min(420,resizing.current.width+e.clientX-resizing.current.x)));}} onPointerUp={()=>{resizing.current=null;}} onPointerCancel={()=>{resizing.current=null;}} onLostPointerCapture={()=>{resizing.current=null;}}/>}</>;
}

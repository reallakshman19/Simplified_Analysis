import React, {useEffect,useId,useMemo,useRef,useState} from 'react';
import { compareSupportLoadMethods } from './solvers/supportLoadCompare.js';
import {ComparisonRows} from './browser/ComparisonRows.jsx';

/** Weight-only comparison of three legacy methods, not the selected PCD load case. */
export default function SupportLoadCompareTable({model,verticalAxis,weightDefaults}) {
 const [open,setOpen]=useState(false),[expanded,setExpanded]=useState(false),[width,setWidth]=useState(null);
 const region=useRef(null),dialog=useRef(null),expandButton=useRef(null),id=useId();
 const compare=useMemo(()=>open?compareSupportLoadMethods(model,{verticalAxis,weightDefaults}):null,[open,model,verticalAxis,weightDefaults]);
 useEffect(()=>{const el=region.current;if(!el)return;const measure=()=>setWidth(el.clientWidth);measure();const ro=new ResizeObserver(measure);ro.observe(el);return()=>ro.disconnect();},[open]);
 useEffect(()=>{const el=dialog.current;if(expanded&&el&&!el.open)el.showModal();},[expanded]);
 const close=()=>{setExpanded(false);requestAnimationFrame(()=>expandButton.current?.focus());};
 return <section className="mt-2 min-w-0 text-xs" data-testid="3d-simplified-support-load-compare">
  <button type="button" className="ws-btn ws-btn-sm min-h-7" aria-expanded={open} aria-controls={id} onClick={()=>setOpen(v=>!v)} data-testid="3d-simplified-support-load-compare-toggle">{open?'Hide':'Compare'} the three methods</button>
  {compare&&<div id={id} ref={region} aria-label="Support load comparison" className="min-w-0 mt-2 space-y-2">
   <div className="flex flex-wrap items-center justify-between gap-1"><strong className="text-sm">Support load comparison</strong><button ref={expandButton} type="button" className="ws-btn ws-btn-sm min-h-7" onClick={()=>setExpanded(true)}>Expand table</button></div>
   <p className="text-xs text-slate-300">Weight case · {compare.verticalAxis} up · N. Equal share, three-moment and linear frame reference. Not PCD SUS/OPE/OCC results.</p>
   <p className="text-xs text-slate-400">⚠ Disagreement against frame exceeds {compare.tolerancePct}% × max(|frame|, {compare.smallLoadFloor_N} N). Not code compliance. Equal share: {compare.outside.equalShare}; three-moment: {compare.outside.threeMoment}.</p>
   {!expanded&&<ComparisonRows compare={compare} compact={width===null||width<620}/>}
   {expanded&&<dialog ref={dialog} aria-label="Expanded support load comparison" onClose={close} className="m-auto w-[min(94vw,1000px)] max-w-[94vw] max-h-[88vh] overflow-auto rounded-lg border border-slate-600 bg-slate-900 text-slate-100 p-4 backdrop:bg-black/60">
    <header className="flex items-center justify-between gap-2 mb-2"><strong>Support load comparison · weight · {compare.verticalAxis} up · N</strong><button autoFocus type="button" className="ws-btn min-h-7" onClick={()=>dialog.current.close()}>Close</button></header><ComparisonRows compare={compare} compact={false}/>
   </dialog>}
  </div>}
 </section>;
}

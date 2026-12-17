import React,{Suspense,lazy,useState} from 'react';
import {FlaskConical} from 'lucide-react';

// The panel holds every benchmark sample (about 1.5 MB), so it loads on the first press, not with the app.
// Once loaded it stays mounted, so the chosen sample and its comparison survive closing the panel.
const SamplePanel=lazy(()=>import('./SamplePanel.jsx'));
export function SampleTool(){
 const [open,setOpen]=useState(false),[used,setUsed]=useState(false);
 const toggle=()=>{setUsed(true);setOpen(v=>!v);};
 return <div className="shrink-0"><button type="button" title="Load engineering sample / benchmark" aria-label="Load engineering sample" data-testid="load-engineering-sample" onClick={toggle} className="ws-btn ws-btn-sm"><FlaskConical size={15}/><span className="hidden sm:inline">Sample</span></button>
 {used&&<Suspense fallback={open?<span className="text-xs text-slate-400" data-testid="sample-panel-loading">Loading…</span>:null}><SamplePanel open={open} onClose={()=>setOpen(false)}/></Suspense>}</div>;
}

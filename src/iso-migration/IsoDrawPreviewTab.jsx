import React, {useEffect,useRef,useState} from 'react';
import {RACK_HANDOFF_PROTOCOL} from './rackHandoff.js';

// The donor's imperative DOM, popup handlers and global styles are isolated
// inside this same-origin document. It cannot overwrite the parent app layout.
export default function IsoDrawPreviewTab({rackProject,clearRackProject}) {
  const frame=useRef(null);
  const pending=useRef(rackProject);
  pending.current=rackProject;
  const [receipt,setReceipt]=useState('');
  useEffect(()=>{
    const receive=event=>{
      if(event.origin!==window.location.origin||event.source!==frame.current?.contentWindow||
        event.data?.protocol!==RACK_HANDOFF_PROTOCOL||event.data?.kind!=='receipt' ||
        event.data?.sourceRevision!==pending.current?.doc?.rackHandoff?.sourceRevision)return;
      setReceipt(event.data.message);clearRackProject();
    };
    window.addEventListener('message',receive);return()=>window.removeEventListener('message',receive);
  },[clearRackProject]);
  const send=()=>{
    if(pending.current)frame.current?.contentWindow?.postMessage({protocol:RACK_HANDOFF_PROTOCOL,kind:'project',project:pending.current},window.location.origin);
  };
  return <section className="flex flex-1 min-h-0 flex-col" data-testid="iso-draw-preview">
    <div role="status" className="shrink-0 bg-amber-950/70 px-3 py-1 text-xs text-amber-100">
      Migration preview · Engineering qualification pending · Do not use for design approval
      {receipt&&<span data-testid="rack-iso-receipt" className="ml-2">{receipt}</span>}
    </div>
    <iframe ref={frame} onLoad={send}
      title="3D Iso Draw engineering migration preview"
      className="flex-1 min-h-0 w-full border-0"
      src={`${import.meta.env.BASE_URL}iso-draw-runtime/pipetools/index.html`}
    />
  </section>;
}

import React,{useState} from 'react';
import {placeCatalogueInline} from './commands/placeCatalogueInline.js';
import {useSketchStore} from './SketcherStore';
import {resolveComponentDimensionFromPackage} from '../core/component-data/pipeDataComponentDimensions.js';
import {resolvePipeSectionFromPackage} from '../core/engineering-data/pipeDataComponentSource.js';
export function CataloguePanel(){
  const id=useSketchStore(s=>s.selectedSegmentId);
  const [type,setType]=useState('PIPE'),[nps,setNps]=useState(''),[rating,setRating]=useState(''),[schedule,setSchedule]=useState(''),[result,setResult]=useState(null),[message,setMessage]=useState('');
  const [position,setPosition]=useState(''),[facing,setFacing]=useState('RF');
  const reset=fn=>e=>{fn(e.target.value);setResult(null);setMessage('');};
  const lookup=()=>{if(!nps.trim()||!(Number(nps)>0)){setMessage('Enter NPS.');return;}
    if(type==='PIPE'&&!schedule.trim()){setMessage('Enter schedule.');return;}
    if(/^(VALVE|FLANGE)_/.test(type)&&!rating.trim()){setMessage('Enter rating.');return;}
    const q={componentType:type,nps:Number(nps),...(rating.trim()?{rating:Number(rating)}:{}),...(/^(VALVE|FLANGE)_/.test(type)?{facing}:{}),...(schedule.trim()?{schedule}:{})};
    const r=type==='PIPE'?resolvePipeSectionFromPackage(q):resolveComponentDimensionFromPackage(q);
    setResult(r.isQualified?{query:q,row:r.row??r.value,source:r.source}:null);setMessage(r.isQualified?'Catalogue match: '+r.source:'No exact catalogue match. Existing model unchanged.');};
  const apply=()=>{if(!id||!result)return;const s=useSketchStore.getState(),seg=s.segments.find(x=>x.id===id);if(!seg)return;
    const row=result.row,q=result.query,props={...(seg.properties||{}),catalogueRecord:row,propertySource:result.source,catalogueQuery:q};
    // Do not silently retype geometry: apply dimensional metadata, not a physical insertion.
    if(q.componentType==='PIPE'){props.od_mm=row.od_mm;props.wall_mm=row.wall_mm??row.wt_mm;props.schedule=q.schedule;props.nps=q.nps;}
    s.updateSegment(id,{properties:props});setMessage('Catalogue record attached to '+id+'; geometry unchanged.');};
  const place=()=>{const s=useSketchStore.getState(),next=placeCatalogueInline(s,id,result,Number(position)/100);
    if(!next){setMessage('Placement needs a matching pipe size, catalogue length and two valid in-pipe ports. No geometry changed.');return;}
    s.saveSnapshot();useSketchStore.setState(next);setMessage('Inserted exact catalogue length; review physical envelope.');};
  return <section className="ws-card p-2 space-y-1 text-xs"><div className="font-bold">PipeComponentData lookup</div>
    <select aria-label="Catalogue type" value={type} onChange={reset(setType)} className="ws-input w-full">{['PIPE','VALVE_GATE','FLANGE_WN','ELBOW_90_LR','TEE_EQUAL','OLET_WELD'].map(t=><option key={t}>{t}</option>)}</select>
    <input aria-label="Catalogue NPS" value={nps} onChange={reset(setNps)} placeholder="NPS (in)" className="ws-input w-full"/>
    {/^(VALVE|FLANGE)_/.test(type)&&<select aria-label="Catalogue facing" value={facing} onChange={reset(setFacing)} className="ws-input w-full">{['RF','RTJ','FF','BW'].map(x=><option key={x}>{x}</option>)}</select>}
    <input aria-label="Catalogue rating" value={rating} onChange={reset(setRating)} placeholder="Rating class" className="ws-input w-full"/>
    <input aria-label="Catalogue schedule" value={schedule} onChange={reset(setSchedule)} placeholder="Schedule" className="ws-input w-full"/>
    <button className="ws-btn ws-btn-sm" onClick={lookup}>Find exact record</button>
    {result&&<pre className="whitespace-pre-wrap break-words max-h-40 overflow-auto">{JSON.stringify(result.row,null,2)}</pre>}
    {result&&id&&<button className="ws-btn ws-btn-sm" onClick={apply}>Attach to selected segment</button>}
    {result&&id&&/^(VALVE|FLANGE)_/.test(result.query.componentType)&&<div><input aria-label="Component position percent" className="ws-input w-full" placeholder="Position along pipe (%)" value={position} onChange={e=>setPosition(e.target.value)}/><button className="ws-btn ws-btn-sm" onClick={place}>Insert inline at exact length</button></div>}
    <div role="status">{message}</div>
  </section>;
}

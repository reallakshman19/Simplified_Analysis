import {fitBlindFlange} from './commands/fitBlindFlange.js';
import {fitCatalogueCap,fitCatalogueTee} from './commands/fitCatalogueTerminalAndTee.js';
import {fitCatalogueElbow} from './commands/fitCatalogueElbow.js';
import {lookupNormalizedComponent} from './masterDb/normalizedComponentLookup.js';
import {inlineInsertionTransaction} from './commands/segmentTransactions.js';
import React,{useRef,useState} from 'react';
import {loadPcdFlangeCatalog} from '../core/pcd/pcdApi.js';
import {numericNps,resolveNormalizedFlange} from './masterDb/normalizedFlangeLookup.js';
import {placeCatalogueInline} from './commands/placeCatalogueInline.js';
import {useSketchStore} from './SketcherStore';
import {resolveComponentDimensionFromPackage} from '../core/component-data/pipeDataComponentDimensions.js';
import {resolvePipeSectionFromPackage} from '../core/engineering-data/pipeDataComponentSource.js';
export function CataloguePanel(){
  const id=useSketchStore(s=>s.selectedSegmentId),nodeId=useSketchStore(s=>s.selectedNodeId);
  const [type,setType]=useState('PIPE'),[nps,setNps]=useState(''),[rating,setRating]=useState(''),[schedule,setSchedule]=useState(''),[result,setResult]=useState(null),[message,setMessage]=useState('');
  const [position,setPosition]=useState(''),[facing,setFacing]=useState('RF'),[facePort,setFacePort]=useState('');
  const [capVariant,setCapVariant]=useState('');
  const [valveDirection,setValveDirection]=useState(''),[valveDatum,setValveDatum]=useState('');
  const generation=useRef(0);
  const reset=fn=>e=>{generation.current++;fn(e.target.value);setCapVariant('');setValveDirection('');setValveDatum('');setResult(null);setMessage('');};
  const lookup=async()=>{const token=++generation.current;setResult(null);
    if(!(numericNps(nps)>0)){setMessage('Enter NPS.');return;}
    if(['PIPE','ELBOW_90','TEE_STRAIGHT','CAP','ELBOW_90_LR','TEE_EQUAL','OLET_WELD'].includes(type)&&!schedule.trim()){setMessage('Enter schedule.');return;}
    if(/^(VALVE|FLANGE)_/.test(type)&&!rating.trim()){setMessage('Enter rating.');return;}
    const q={componentType:type,nps:numericNps(nps),...(rating.trim()?{rating:Number(rating)}:{}),...(/^(VALVE|FLANGE)_/.test(type)?{facing}:{}),...(schedule.trim()?{schedule}:{})};
    if(type.startsWith('FLANGE_')){
      setMessage('Loading source-backed flange catalogue...');
      try{const hit=resolveNormalizedFlange(q,await loadPcdFlangeCatalog());if(token!==generation.current)return;
        setResult(hit);setMessage(hit?'Catalogue match: '+hit.source:'No unique source-backed flange match. Existing model unchanged.');}
      catch(error){if(token===generation.current)setMessage('Catalogue load error: '+error.message);}
      return;
    }
    try{const hit=await lookupNormalizedComponent(q);if(token!==generation.current)return;if(hit){setResult(hit);setMessage('Catalogue match: '+hit.source+' · '+hit.row.dataStatus);return;}}catch(error){if(token===generation.current)setMessage('Catalogue load error: '+error.message);return;}
    const r=type==='PIPE'?resolvePipeSectionFromPackage(q):resolveComponentDimensionFromPackage(q);
    setResult(r.isQualified?{query:q,row:r.row??r.value,source:r.source}:null);setMessage(r.isQualified?'Catalogue match: '+r.source:'No exact catalogue match. Existing model unchanged.');};
  const apply=()=>{if(!id||!result)return;const s=useSketchStore.getState(),seg=s.segments.find(x=>x.id===id);if(!seg)return;
    const row=result.row,q=result.query,existing=seg.properties||{};
    const actualType=String(existing.componentType??existing.type??seg.type??'').toUpperCase();
    if(actualType!==q.componentType){setMessage('Catalogue family does not match selected component. Select matching geometry or insert an actual component.');return;}
    const props={...existing,catalogueRecord:row,propertySource:result.source,catalogueQuery:q};
    // Do not silently retype geometry: apply dimensional metadata, not a physical insertion.
    if(q.componentType==='PIPE'){
      if(Number.isFinite(row.od_mm))props.od_mm=row.od_mm;
      if(Number.isFinite(row.wall_mm??row.wt_mm))props.wall_mm=row.wall_mm??row.wt_mm;
      if(Number.isFinite(Number(row.dn))&&Number(row.dn)>0){props.dn_mm=Number(row.dn);props.bore=Number(row.dn);}
      props.schedule=q.schedule;props.nps=q.nps;
      // All readers prefer structured pipe fields; keep both dimensional representations consistent.
      props.pipe={...(existing.pipe||{}),...(Number.isFinite(props.od_mm)?{od_mm:props.od_mm}:{}),...(Number.isFinite(props.wall_mm)?{wall_mm:props.wall_mm}:{}),...(Number.isFinite(props.dn_mm)?{dn_mm:props.dn_mm}:{}),schedule:q.schedule,nps:q.nps};
    }
    s.updateSegment(id,{properties:props});setMessage('Catalogue record attached to '+id+'; geometry unchanged.');};
  const place=()=>{const s=useSketchStore.getState(),next=placeCatalogueInline(s,id,result,Number(position)/100,facePort,{direction:valveDirection,heightDatum:valveDatum});
    if(!next){setMessage('Placement needs matching pipe size, catalogue length, explicit weld-neck face direction (when available) and valid in-pipe ports. No geometry changed.');return;}
    const transaction=inlineInsertionTransaction(s,id,next);if(!transaction){setMessage('Insertion could not be reconciled with the current model.');return;}useSketchStore.setState(transaction);setMessage(result.row.weldNeckEnvelope?'Inserted source-backed weld-neck length and external envelope; bolt holes and bore not modeled.':result.query.componentType.startsWith('FLANGE_')?'Inserted disk thickness only; complete weld-neck length unavailable. Review before analysis.':(valveDirection&&valveDatum&&!next.segments.find(s=>s.id===next.selectedSegmentId)?.properties?.valveDisplayEnvelope?'Inserted face-to-face length; chosen stem reference was parallel or source dimensions unavailable.':'Inserted catalogue face-to-face length; dimension witness is not a complete body.'));};
  const fitBend=()=>{const next=fitCatalogueElbow(useSketchStore.getState(),nodeId,result);if(!next){setMessage('Select a two-pipe 90° corner with matching nominal sizes, sufficient tangent lengths and no assigned support. Geometry unchanged.');return;}useSketchStore.setState(next);setMessage('Fitted catalogue bend at exact tangent ports; one undo reverses the operation.');};
  const fitTerminal=()=>{const s=useSketchStore.getState(),next=result?.query.componentType==='CAP'?fitCatalogueCap(s,nodeId,result,capVariant):fitCatalogueTee(s,nodeId,result);if(!next){setMessage('Select an unsupported-free terminal pipe or orthogonal three-pipe tee, with matching source size/schedule and sufficient port lengths. For caps choose E or E1. Geometry unchanged.');return;}useSketchStore.setState(next);setMessage('Exact source-sized ports placed in one undoable transaction. Display is the dimensional envelope; curved body profile is unavailable. Tee total weight remains on the group, not distributed to solver legs.');};
  return <section data-testid="sketcher-catalogue-panel" className="ws-card p-2 space-y-1 text-xs"><div className="font-bold">PipeComponentData lookup</div>
    <select aria-label="Catalogue type" value={type} onChange={reset(setType)} className="ws-input w-full">{['PIPE','VALVE_GATE','FLANGE_WN','FLANGE_BLIND','ELBOW_90','TEE_STRAIGHT','CAP','ELBOW_90_LR','TEE_EQUAL','OLET_WELD'].map(t=><option key={t}>{t}</option>)}</select>
    <input aria-label="Catalogue NPS" value={nps} onChange={reset(setNps)} placeholder="NPS (in)" className="ws-input w-full"/>
    {/^(VALVE|FLANGE)_/.test(type)&&<select aria-label="Catalogue facing" value={facing} onChange={reset(setFacing)} className="ws-input w-full">{['RF','RTJ','FF','BW'].map(x=><option key={x}>{x}</option>)}</select>}
    <input aria-label="Catalogue rating" value={rating} onChange={reset(setRating)} placeholder="Rating class" className="ws-input w-full"/>
    <input aria-label="Catalogue schedule" value={schedule} onChange={reset(setSchedule)} placeholder="Schedule" className="ws-input w-full"/>
    <button className="ws-btn ws-btn-sm" onClick={lookup}>Find exact record</button>
    {result&&<div className="space-y-1"><div className="font-medium">Source dimensions</div>{[['Outside diameter (mm)',result.row.od_mm],['Wall thickness (mm)',result.row.wall_mm],['Face-to-face (mm)',result.row.faceToFace_mm],['Centreline / centre-to-end (mm)',result.row.c2e_mm],['Branch centre-to-end (mm)',result.row.branchC2e_mm],['Cap overall length E (mm)',result.row.overCap_mm],['Cap overall length E1 (mm)',result.row.overCapE1_mm],['Developed length (mm)',result.row.developedLength_mm],['Height (mm)',result.row.height_mm],['Handwheel diameter (mm)',result.row.handwheelDiameter_mm],['Weight (kg)',result.row.componentWeight_kg]].filter(([,v])=>Number.isFinite(v)&&v>0).map(([name,v])=><div key={name} className="flex justify-between gap-2"><span>{name}</span><span>{v}</span></div>)}<details><summary className="cursor-pointer">Raw source record and provenance</summary><pre className="whitespace-pre-wrap break-words max-h-40 overflow-auto">{JSON.stringify(result.row,null,2)}</pre></details></div>}
    {result&&nodeId&&result.query.componentType==='ELBOW_90'&&<button className="ws-btn ws-btn-sm" onClick={fitBend}>Fit physical elbow at selected corner</button>}
    {result&&nodeId&&result.query.componentType==='CAP'&&<div><select aria-label="Cap source length variant" className="ws-input w-full" value={capVariant} onChange={e=>setCapVariant(e.target.value)}><option value="">Choose source length</option>{result.row.overCap_mm>0&&<option value="E">E — {result.row.overCap_mm} mm</option>}{result.row.overCapE1_mm>0&&<option value="E1">E1 — {result.row.overCapE1_mm} mm</option>}</select><button className="ws-btn ws-btn-sm" onClick={fitTerminal}>Fit source cap at selected terminal</button></div>}
    {result&&nodeId&&result.query.componentType==='TEE_STRAIGHT'&&<button className="ws-btn ws-btn-sm" onClick={fitTerminal}>Fit source tee at selected junction</button>}
    {result&&nodeId&&result.query.componentType==='FLANGE_BLIND'&&<button className="ws-btn ws-btn-sm" onClick={()=>{const next=fitBlindFlange(useSketchStore.getState(),nodeId,result);if(next){useSketchStore.setState(next);setMessage('Source blind disk fitted at terminal; raised face and bolt holes are not modeled. Review terminal boundary condition.');}else setMessage('Select a matching free terminal on a straight pipe with sufficient length and source disk dimensions.');}}>Fit source blind flange at terminal</button>}
    {result&&id&&<button className="ws-btn ws-btn-sm" onClick={apply}>Attach to selected segment</button>}
    {result&&id&&(/^(VALVE|FLANGE)_/.test(result.query.componentType)&&result.query.componentType!=='FLANGE_BLIND')&&<div><input aria-label="Component position percent" className="ws-input w-full" placeholder="Position along pipe (%)" value={position} onChange={e=>setPosition(e.target.value)}/>{result.row.weldNeckEnvelope&&<select aria-label="Weld neck face direction" className="ws-input w-full" value={facePort} onChange={e=>setFacePort(e.target.value)}><option value="">Select flange face port</option><option value="start">Face at start / hub at end</option><option value="end">Face at end / hub at start</option></select>}{result.query.componentType.startsWith('VALVE_')&&result.row.height_mm>0&&result.row.handwheelDiameter_mm>0&&<div className="space-y-1"><div>Optional source dimension witness (not body shape); reference axis projected perpendicular to pipe</div><select aria-label="Valve stem direction" className="ws-input w-full" value={valveDirection} onChange={e=>setValveDirection(e.target.value)}><option value="">Choose stem reference axis</option>{['X','Y','Z','-X','-Y','-Z'].map(v=><option key={v}>{v}</option>)}</select><select aria-label="Valve height datum" className="ws-input w-full" value={valveDatum} onChange={e=>setValveDatum(e.target.value)}><option value="">Choose interpretation of source height</option><option value="AXIS_TO_WHEEL_CENTER">Pipe axis to handwheel plane</option></select></div>}<button className="ws-btn ws-btn-sm" onClick={place}>Insert inline at catalogue length</button></div>}
    <div role="status">{message}</div>
  </section>;
}

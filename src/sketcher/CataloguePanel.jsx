import {SK13_FAMILIES,sk13CatalogueManifest,lookupSk13Catalogue,sk13Conflict} from './masterDb/sk13Catalogue.js';
import {fitReducingTee,fitConcentricReducer,fitEccentricReducer,fitReviewedOlet} from './commands/fitCatalogueBranch.js';
import {APPROVED_FAMILIES,approvedCatalogueManifest} from './masterDb/approvedCatalogue.js';
import {fitBlindFlange} from './commands/fitBlindFlange.js';
import {fitCatalogueCap,fitCatalogueTee} from './commands/fitCatalogueTerminalAndTee.js';
import {previewCatalogueElbow,commitCatalogueElbow} from './commands/fitCatalogueElbow.js';
import {lookupNormalizedComponent} from './masterDb/normalizedComponentLookup.js';
import {inlineInsertionTransaction} from './commands/segmentTransactions.js';
import React,{useEffect,useRef,useState} from 'react';
import {loadPcdFlangeCatalog} from '../core/pcd/pcdApi.js';
import {numericNps,resolveNormalizedFlange} from './masterDb/normalizedFlangeLookup.js';
import {placeCatalogueInline,placeCustomRigidInline} from './commands/placeCatalogueInline.js';
import {useSketchStore} from './SketcherStore';
import {resolveComponentDimensionFromPackage} from '../core/component-data/pipeDataComponentDimensions.js';
import {resolvePipeSectionFromPackage} from '../core/engineering-data/pipeDataComponentSource.js';
const noop=()=>{};
const sk13Fields=family=>family.startsWith('OLET_')?['height_mm','od_mm','hole_mm','socket_bore_mm','socket_depth_mm','socket_od_mm','thread_length_mm','thread_pitch_mm','inner_bore_mm','componentWeight_kg']:family.startsWith('FLANGE_')?(family==='FLANGE_WN'?['thickness_mm','flange_od_mm','wn_length_mm','hub_mm','weld_dia_mm','componentWeight_kg']:family==='FLANGE_BLIND'?['blind_thickness_mm','flange_od_mm','componentWeight_kg']:['thickness_mm','flange_od_mm','componentWeight_kg']):['faceToFace_mm','height_mm','handwheelDiameter_mm','componentWeight_kg'];
const sk13Counts=Object.values(sk13CatalogueManifest.families).reduce((acc,f)=>({all:acc.all+f.addedExactKeys,geometry:acc.geometry+f.geometryEligible,reference:acc.reference+f.referenceOnly}),{all:0,geometry:0,reference:0});
export function CataloguePanel({onGhost=noop}){
  const id=useSketchStore(s=>s.selectedSegmentId),nodeId=useSketchStore(s=>s.selectedNodeId);
  const [type,setType]=useState('PIPE'),[nps,setNps]=useState(''),[rating,setRating]=useState(''),[schedule,setSchedule]=useState(''),[result,setResult]=useState(null),[message,setMessage]=useState('');
  const [branchNps,setBranchNps]=useState(''),[branchSchedule,setBranchSchedule]=useState('');
  const [position,setPosition]=useState(''),[facing,setFacing]=useState('RF'),[facePort,setFacePort]=useState('');
  const [capVariant,setCapVariant]=useState('');
  const [valveDirection,setValveDirection]=useState(''),[valveDatum,setValveDatum]=useState('');
  const [datum,setDatum]=useState('percent'),[station,setStation]=useState('');
  const [oletDatum,setOletDatum]=useState(''),[smallPort,setSmallPort]=useState(''),[flatAxis,setFlatAxis]=useState('');
  const [customLabel,setCustomLabel]=useState(''),[customLength,setCustomLength]=useState(''),[customMass,setCustomMass]=useState('');
  const [pendingFit,setPendingFit]=useState(null);
  const generation=useRef(0);
  const rev=useSketchStore(s=>s.modelRevision),epoch=useSketchStore(s=>s.interactionEpoch);
  useEffect(()=>setPendingFit(null),[id,nodeId,rev,epoch,result,position,datum,station,facePort,valveDirection,valveDatum,capVariant,oletDatum,smallPort,flatAxis,customLabel,customLength,customMass]);
  const stationInput=()=>datum==='percent'?(position.trim()?Number(position)/100:NaN):{datum,station_mm:station.trim()?Number(station):NaN};
  const previewFit=(name,build,details=null)=>{
    const s=useSketchStore.getState(),tx=build(s);if(!tx){setPendingFit(null);setMessage('No compatible physical placement. Verify dimensions, port role, source custody and remaining length. Geometry unchanged.');return;}
    const changed=tx.segments.filter(x=>!s.segments.includes(x)).map(x=>({id:x.id,type:x.properties?.type??x.type,length:x.length??x.properties?.componentLength_mm}));
    // Inline valves/flanges and circular bends have explicit physical length
    // evidence, not the catalogueEnvelopeOnly rendering/qualification flag.
    // Do not mutate that flag or reuse it as a preview classifier.
    const physical=x=>Boolean(x.properties?.componentLengthBasis&&(x.properties?.catalogueQuery||x.properties?.componentType==='CUSTOM_RIGID'));
    const changedSpans=tx.segments.filter(x=>!s.segments.includes(x)&&tx.nodes[x.startNode]&&tx.nodes[x.endNode]);
    const lines=changedSpans.map(x=>({id:x.id,points:[...tx.nodes[x.startNode].pos,...tx.nodes[x.endNode].pos],fitting:physical(x)}));
    const ports=changedSpans.filter(physical).flatMap(x=>{
      const explicit=x.properties.cataloguePorts;
      const candidates=Array.isArray(explicit)&&explicit.length?explicit:[{nodeId:x.startNode,role:'start'},{nodeId:x.endNode,role:'end'}];
      return candidates.filter(p=>tx.nodes[p.nodeId]).map(p=>({id:p.nodeId,role:p.role,xyz:tx.nodes[p.nodeId].pos}));
    });
    setPendingFit({kind:'catalogue',name,build,details,changed,lines,ports,selectedNodeId:s.selectedNodeId,selectedSegmentId:s.selectedSegmentId,count:tx.segments.length-s.segments.length,baseNodes:s.nodes,baseSegments:s.segments,revision:s.modelRevision,epoch:s.interactionEpoch});
    setMessage('Review physical placement. No model change yet.');
  };
  useEffect(()=>{onGhost(pendingFit);return()=>onGhost(null);},[pendingFit,onGhost]);
  const applyFit=()=>{const s=useSketchStore.getState(),p=pendingFit;if(!p||s.nodes!==p.baseNodes||s.segments!==p.baseSegments||s.modelRevision!==p.revision||s.interactionEpoch!==p.epoch||s.selectedNodeId!==p.selectedNodeId||s.selectedSegmentId!==p.selectedSegmentId||s.interactionMode!=='edit'||s.activeTool!=='select'){setPendingFit(null);setMessage('Placement preview stale. Preview again.');return;}
    const tx=p.build(s);if(!tx){setPendingFit(null);setMessage('Placement no longer valid.');return;}useSketchStore.setState(tx);setPendingFit(null);setMessage('Verified dimensional placement committed in one undoable edit; mechanical coverage may still require review.');};

  const reset=fn=>e=>{generation.current++;fn(e.target.value);setCapVariant('');setValveDirection('');setValveDatum('');setResult(null);setMessage('');};
  const needsBranch=type==='TEE_REDUCING'||type.startsWith('REDUCER_');
  const lookup=async()=>{const token=++generation.current;setResult(null);
    if(!(numericNps(nps)>0)){setMessage('Enter NPS.');return;}
    if((['PIPE','ELBOW_90','TEE_STRAIGHT','CAP','ELBOW_90_LR','TEE_EQUAL','OLET_WELD'].includes(type)||(APPROVED_FAMILIES.includes(type)||type.startsWith('OLET_'))&&!type.startsWith('VALVE_'))&&!schedule.trim()){setMessage('Enter schedule.');return;}
    if(/^(VALVE|FLANGE)_/.test(type)&&!rating.trim()){setMessage('Enter rating.');return;}
    if(needsBranch&&!(numericNps(branchNps)>0)){setMessage('Enter exact branch/small NPS.');return;}
    if(type.startsWith('REDUCER_')&&!branchSchedule.trim()){setMessage('Enter exact small-end schedule.');return;}
    const q={componentType:type,nps:numericNps(nps),...(needsBranch?{branchNps:numericNps(branchNps)}:{}),...(type.startsWith('REDUCER_')?{branchSchedule}:{}),...(rating.trim()?{rating:Number(rating)}:{}),...(/^(VALVE|FLANGE)_/.test(type)?{facing}:{}),...(schedule.trim()?{schedule}:{})};
    const conflict=sk13Conflict(q);
    if(conflict){setMessage('Source conflict — physical placement withheld: '+conflict.alternatives.map(a=>a.wnLength_mm+' mm').join(' vs ')+'. Reconcile source authority.');return;}
    if(type.startsWith('FLANGE_')){
      setMessage('Loading source-backed flange catalogue...');
      try{const catalogue=type==='FLANGE_SO'?null:await loadPcdFlangeCatalog();
        const legacy=catalogue?resolveNormalizedFlange(q,catalogue):null;
        const hit=legacy??await lookupSk13Catalogue(q);if(token!==generation.current)return;
        setResult(hit);setMessage(hit?'Catalogue match: '+hit.source:'No unique source-backed flange match. Existing model unchanged.');}
      catch(error){if(token===generation.current)setMessage('Catalogue load error: '+error.message);}
      return;
    }
    try{const hit=await lookupNormalizedComponent(q);if(token!==generation.current)return;if(hit){setResult(hit);setMessage('Catalogue match: '+hit.source+' · '+hit.row.dataStatus);return;}}catch(error){if(token===generation.current)setMessage('Catalogue load error: '+error.message);return;}
    if(APPROVED_FAMILIES.includes(type)||SK13_FAMILIES.includes(type)){setMessage('No unique exact approved normalized catalogue record. No fallback or guessed engineering values.');return;}
    const r=type==='PIPE'?resolvePipeSectionFromPackage(q):resolveComponentDimensionFromPackage(q);
    setResult(r.isQualified?{query:q,row:r.row??r.value,source:r.source}:null);setMessage(r.isQualified?'Catalogue match: '+r.source:'No exact catalogue match. Existing model unchanged.');};
  const useSelectedSpec=()=>{
    const s=useSketchStore.getState(),seg=s.segments.find(x=>x.id===id);
    if(!seg){setMessage('Select a pipe member with explicit nominal size and schedule.');return;}
    const p=seg.properties??{},pipe=p.pipe??{},size=pipe.nps??p.nps,sch=pipe.schedule??p.schedule,rat=p.ratingClass??p.rating;
    if(!(numericNps(size)>0)){setMessage('Selected pipe has no explicit NPS. Enter verified size.');return;}
    generation.current++;setNps(String(size));if(sch!=null)setSchedule(String(sch));if(rat!=null)setRating(String(rat));setResult(null);setMessage('Copied explicit selected member fields; review and find exact record.');
  };
  const apply=()=>{if(!id||!result||result.row.referenceOnly||result.row.sk13GeometryOnly)return;const s=useSketchStore.getState(),seg=s.segments.find(x=>x.id===id);if(!seg)return;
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
  const place=()=>previewFit('Inline catalogue placement',s=>{const next=placeCatalogueInline(s,id,result,stationInput(),facePort,{direction:valveDirection,heightDatum:valveDatum});return next?inlineInsertionTransaction(s,id,next):null;});
  const custom=()=>previewFit('Custom rigid dimensional placement',s=>{const next=placeCustomRigidInline(s,id,{length_mm:customLength.trim()?Number(customLength):NaN,mass_kg:customMass.trim()?Number(customMass):NaN,label:customLabel},stationInput());return next?inlineInsertionTransaction(s,id,next):null;});
  const fitBend=()=>{const s=useSketchStore.getState(),plan=previewCatalogueElbow(s,nodeId,result);if(!plan){setMessage('Select two compatible pipe legs with verified angle and adequate tangent lengths; no geometry changed.');return;}
    previewFit('Physical elbow',live=>commitCatalogueElbow(live,plan),{radiusMm:plan.radiusMm,angleDeg:plan.angleDeg,cutbackMm:plan.cutbackMm,arcLengthMm:plan.arcLengthMm});};
  const fitTerminal=()=>previewFit('Terminal / tee placement',s=>result?.query.componentType==='CAP'?fitCatalogueCap(s,nodeId,result,capVariant):result?.query.componentType==='TEE_REDUCING'?fitReducingTee(s,nodeId,result):fitCatalogueTee(s,nodeId,result));
  const fitBranch=()=>previewFit('Reviewed branch / reducer placement',s=>{
    const family=result.query.componentType;
    if(family==='REDUCER_CONCENTRIC')return fitConcentricReducer(s,nodeId,result);
    if(family==='OLET_WELDOLET')return fitReviewedOlet(s,nodeId,result,oletDatum);
    if(family==='REDUCER_ECCENTRIC'){
      const direction=flatAxis?['X','Y','Z'].map(a=>a===flatAxis.replace('-','')?(flatAxis.startsWith('-')?-1:1):0):null;
      return fitEccentricReducer(s,nodeId,smallPort,result,direction);
    }return null;
  });
  return <section data-testid="sketcher-catalogue-panel" className="ws-card p-2 space-y-1 text-xs"><div className="font-bold">PipeComponentData lookup</div>
    <select aria-label="Catalogue type" value={type} onChange={reset(setType)} className="ws-input w-full">{[...new Set(['PIPE','VALVE_GATE','FLANGE_WN','FLANGE_BLIND','ELBOW_90','TEE_STRAIGHT','CAP','ELBOW_90_LR','TEE_EQUAL','OLET_WELD',...APPROVED_FAMILIES,...SK13_FAMILIES])].map(t=><option key={t}>{t}</option>)}</select>
    <button className="ws-btn ws-btn-sm" onClick={useSelectedSpec} disabled={!id}>Use selected pipe size</button>
    <input aria-label="Catalogue NPS" value={nps} onChange={reset(setNps)} placeholder="NPS (in)" className="ws-input w-full"/>
    {/^(VALVE|FLANGE)_/.test(type)&&<select aria-label="Catalogue facing" value={facing} onChange={reset(setFacing)} className="ws-input w-full">{['RF','RTJ','FF','BW','NA'].map(x=><option key={x}>{x}</option>)}</select>}
    <input aria-label="Catalogue rating" value={rating} onChange={reset(setRating)} placeholder="Rating class" className="ws-input w-full"/>
    <input aria-label="Catalogue schedule" value={schedule} onChange={reset(setSchedule)} placeholder="Schedule" className="ws-input w-full"/>
    {needsBranch&&<input aria-label="Catalogue branch NPS" value={branchNps} onChange={reset(setBranchNps)} placeholder="Branch / small NPS" className="ws-input w-full"/>}
    {type.startsWith('REDUCER_')&&<input aria-label="Catalogue small-end schedule" value={branchSchedule} onChange={reset(setBranchSchedule)} placeholder="Small-end schedule" className="ws-input w-full"/>}
    <details><summary className="cursor-pointer text-slate-400">Approved source inventory</summary><p data-testid="sk13-catalogue-coverage">Public manifest: {sk13CatalogueManifest.publicNormalizedRows} normalized rows; {sk13CatalogueManifest.nonlistedNormalizedRows} non-listed rows held. {sk13Counts.all} new exact keys: {sk13Counts.geometry} geometry-only, {sk13Counts.reference} reference-only. {sk13CatalogueManifest.holds.length} conflicting WN length keys held. Source rights require owner verification; no raw source published.</p><p>{Object.values(approvedCatalogueManifest.families).reduce((n,f)=>n+f.count,0)} projected source rows; exact unique match only. Missing fields remain unavailable.</p></details>
    <button className="ws-btn ws-btn-sm" onClick={lookup}>Find exact record</button>
    {result&&<div className="space-y-1"><div className="font-medium">Source dimensions</div>{result.row.referenceOnly&&<p data-testid="sk13-reference-only">Reference only — physical placement unavailable. Missing dimensions remain unknown.</p>}{result.row.sk13GeometryOnly&&<p data-testid="sk13-geometry-only">Source-backed geometry only — mechanical qualification withheld.</p>}{result.row.sourceProvenance&&<div data-testid="sk13-unavailable-fields">Unavailable: {sk13Fields(result.query.componentType).filter(k=>!Number.isFinite(result.row[k])).join(', ')||'No missing projected fields'}</div>}{[['Outside diameter (mm)',result.row.od_mm],['Wall thickness (mm)',result.row.wall_mm],['Face-to-face (mm)',result.row.faceToFace_mm],['Centreline / centre-to-end (mm)',result.row.c2e_mm],['Branch centre-to-end (mm)',result.row.branchC2e_mm],['Overall length (mm)',result.row.overallLength_mm],['Cap overall length E (mm)',result.row.overCap_mm],['Cap overall length E1 (mm)',result.row.overCapE1_mm],['Developed length (mm)',result.row.developedLength_mm],['Height (mm)',result.row.height_mm],['Handwheel diameter (mm)',result.row.handwheelDiameter_mm],['Flange OD (mm)',result.row.flange_od_mm],['Flange thickness (mm)',result.row.thickness_mm],['Weld-neck length (mm)',result.row.wn_length_mm],['Blind thickness (mm)',result.row.blind_thickness_mm],['Socket depth (mm)',result.row.socket_depth_mm],['Thread length (mm)',result.row.thread_length_mm],['Weight (kg)',result.row.componentWeight_kg]].filter(([,v])=>Number.isFinite(v)&&v>0).map(([name,v])=><div key={name} className="flex justify-between gap-2"><span>{name}</span><span>{v}</span></div>)}<details><summary className="cursor-pointer">Normalized record and provenance</summary><pre className="whitespace-pre-wrap break-words max-h-40 overflow-auto">{JSON.stringify(result.row,null,2)}</pre></details></div>}
    {result&&['ELBOW_90','ELBOW_45'].includes(result.query.componentType)&&<button className="ws-btn ws-btn-sm" data-testid="enable-exact-auto-elbow" onClick={()=>{useSketchStore.getState().setRouteElbowChoice(structuredClone(result));setMessage('Opt-in auto elbow selected from exact record for future turns. Incompatible cuts refuse the new leg.');}}>Use this exact elbow for future route turns</button>}
    {result&&nodeId&&['ELBOW_90','ELBOW_45'].includes(result.query.componentType)&&<button className="ws-btn ws-btn-sm" onClick={fitBend}>Preview physical elbow at selected corner</button>}
    {result&&nodeId&&result.query.componentType==='CAP'&&<div><select aria-label="Cap source length variant" className="ws-input w-full" value={capVariant} onChange={e=>setCapVariant(e.target.value)}><option value="">Choose source length</option>{result.row.overCap_mm>0&&<option value="E">E — {result.row.overCap_mm} mm</option>}{result.row.overCapE1_mm>0&&<option value="E1">E1 — {result.row.overCapE1_mm} mm</option>}</select><button className="ws-btn ws-btn-sm" onClick={fitTerminal}>Preview source cap at selected terminal</button></div>}
    {result&&nodeId&&['TEE_STRAIGHT','TEE_REDUCING'].includes(result.query.componentType)&&<button className="ws-btn ws-btn-sm" onClick={fitTerminal}>Preview source tee at selected junction</button>}
    {result&&!result.row.referenceOnly&&nodeId&&result.query.componentType==='FLANGE_BLIND'&&<button className="ws-btn ws-btn-sm" onClick={()=>previewFit('Blind flange dimensional placement',s=>fitBlindFlange(s,nodeId,result))}>Preview source blind flange at terminal</button>}
    {result&&nodeId&&['REDUCER_CONCENTRIC','REDUCER_ECCENTRIC','OLET_WELDOLET'].includes(result.query.componentType)&&<div className="space-y-1">
      {result.query.componentType==='REDUCER_ECCENTRIC'&&<><p>Select large free port; enter exact small free port and reviewed flat direction.</p><input className="ws-input w-full" aria-label="Reducer small port ID" value={smallPort} onChange={e=>setSmallPort(e.target.value)}/><select className="ws-input w-full" aria-label="Eccentric flat direction" value={flatAxis} onChange={e=>setFlatAxis(e.target.value)}><option value="">Choose flat side</option>{['X','Y','Z','-X','-Y','-Z'].map(a=><option key={a}>{a}</option>)}</select></>}
      {result.query.componentType==='OLET_WELDOLET'&&<select className="ws-input w-full" aria-label="OLET reviewed height datum" value={oletDatum} onChange={e=>setOletDatum(e.target.value)}><option value="">Review source height datum</option><option value="HOST_OD_SURFACE_TO_PORT">Confirmed host OD surface → branch port</option></select>}
      <button className="ws-btn ws-btn-sm" onClick={fitBranch}>Preview physical branch / reducer</button>
    </div>}
    {result&&!result.row.referenceOnly&&!result.row.sk13GeometryOnly&&id&&<button className="ws-btn ws-btn-sm" onClick={apply}>Attach to selected segment</button>}
    {id&&<div className="space-y-1"><select aria-label="Inline placement datum" className="ws-input w-full" value={datum} onChange={e=>setDatum(e.target.value)}><option value="percent">Center position (%)</option><option value="start">Start face station (mm)</option><option value="center">Centre station (mm)</option><option value="end">End face station (mm)</option></select>{datum==='percent'?<input aria-label="Component position percent" className="ws-input w-full" placeholder="Position along pipe (%)" value={position} onChange={e=>setPosition(e.target.value)}/>:<input aria-label="Component station mm" className="ws-input w-full" placeholder="Distance from pipe start (mm)" value={station} onChange={e=>setStation(e.target.value)}/>}</div>}
    {result&&!result.row.referenceOnly&&id&&(/^(VALVE|FLANGE)_/.test(result.query.componentType)&&result.query.componentType!=='FLANGE_BLIND')&&<div>{result.row.weldNeckEnvelope&&<select aria-label="Weld neck face direction" className="ws-input w-full" value={facePort} onChange={e=>setFacePort(e.target.value)}><option value="">Select flange face port</option><option value="start">Face at start / hub at end</option><option value="end">Face at end / hub at start</option></select>}{result.query.componentType.startsWith('VALVE_')&&result.row.height_mm>0&&result.row.handwheelDiameter_mm>0&&<div className="space-y-1"><div>Optional source dimension witness (not body shape); reference axis projected perpendicular to pipe</div><select aria-label="Valve stem direction" className="ws-input w-full" value={valveDirection} onChange={e=>setValveDirection(e.target.value)}><option value="">Choose stem reference axis</option>{['X','Y','Z','-X','-Y','-Z'].map(v=><option key={v}>{v}</option>)}</select><select aria-label="Valve height datum" className="ws-input w-full" value={valveDatum} onChange={e=>setValveDatum(e.target.value)}><option value="">Choose interpretation of source height</option><option value="AXIS_TO_WHEEL_CENTER">Pipe axis to handwheel plane</option></select></div>}<button className="ws-btn ws-btn-sm" onClick={place}>Preview inline catalogue length</button></div>}
    {id&&<details className="rounded border border-slate-700 p-1 space-y-1"><summary>Custom rigid (reviewed dimensions)</summary><input className="ws-input w-full" aria-label="Custom rigid label" value={customLabel} onChange={e=>setCustomLabel(e.target.value)} placeholder="Component name"/><input className="ws-input w-full" aria-label="Custom rigid length mm" value={customLength} onChange={e=>setCustomLength(e.target.value)} placeholder="Length mm"/><input className="ws-input w-full" aria-label="Custom rigid mass kg" value={customMass} onChange={e=>setCustomMass(e.target.value)} placeholder="Explicit mass kg (0 permitted)"/><button className="ws-btn ws-btn-sm" onClick={custom}>Preview custom rigid</button></details>}
    {pendingFit&&<div data-testid="catalogue-placement-preview" className="rounded border border-sky-600 p-2 space-y-1"><strong>{pendingFit.name} · preview only</strong>{pendingFit.details&&<pre className="whitespace-pre-wrap">{JSON.stringify(pendingFit.details,null,2)}</pre>}{pendingFit.changed.map((p,i)=><div key={p.id+':'+i}>{p.id} · {p.type} · {Number.isFinite(p.length)?p.length.toFixed(3)+' mm':'length retained'} </div>)}{pendingFit.ports.map((p,i)=><div key={p.id+':'+i}>Port {p.role} · XYZ {p.xyz.map(v=>v.toFixed(3)).join(' / ')} mm</div>)}<p>Net members {pendingFit.count>=0?'+':''}{pendingFit.count}; review exact dimensional basis.</p><button data-testid="catalogue-apply-placement" className="ws-btn ws-btn-sm ws-btn-primary" onClick={applyFit}>Apply reviewed placement</button><button className="ws-btn ws-btn-sm" onClick={()=>setPendingFit(null)}>Cancel</button></div>}
    <div role="status">{message}</div>
  </section>;
}

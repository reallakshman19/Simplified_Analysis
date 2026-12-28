import React,{useEffect,useMemo,useRef,useState} from 'react';
import {useSketchStore} from './SketcherStore.js';
import {verifyCii14NativeReview,matchNativeCiiReviewRow} from '../core/geometry/adapters/cii14NativeReview.js';
import {liveCii14IssueWitness} from '../core/geometry/adapters/cii14SourceIssues.js';
import {previewCii14HangerDesign,commitCii14HangerDesign} from './adapters/cii14HangerDesignReview.js';
import {nativeClosureCandidate,nativeCnodeWitness,previewCii14Cnode,commitCii14Cnode} from './adapters/cii14NativeTopologyReview.js';
const fmt=v=>v==null?'Missing':String(v);
const eng=v=>v==null?'Missing':String(Number(v.toPrecision(12)));
export function useCii14NativeReview(rawText){
 const [native,setNative]=useState(null),[busy,setBusy]=useState(false),generation=useRef(0);
 useEffect(()=>{generation.current++;setNative(null);setBusy(false);return()=>{generation.current++;};},[rawText]);
 async function verify(){const g=++generation.current;setBusy(true);setNative(null);const r=await verifyCii14NativeReview(rawText);if(g===generation.current){setNative(r);setBusy(false);}}
 return {native,busy,verify};
}
function BilinearEvidence({law}){return <div data-testid="cii14-bilinear-law"><p>{law.typeName} · {law.direction} · {law.status}</p><p>K1 {eng(law.k1NPerMm)} N/mm · K2 {eng(law.k2NPerMm)} N/mm · Fy {law.fyN} N</p><p>Original K1/K2 {law.k1Raw} / {law.k2Raw} {law.stiffnessUnit??'unverified units'}; direction {law.sourceCosines.join(' / ')}. Not a gap or friction coefficient. No solver transfer.</p></div>;}
function NativeSlot({row}){return <section className="break-words border-t border-slate-700 py-1" data-testid="cii14-native-slot"><p>Native line {row.line} · block {row.record} slot {row.slot} · station {row.node} · type {row.type} · CNode {row.cnode}</p><p>Raw fields 3 / 4 / 5: {row.raw.slice(2,5).join(' / ')}</p><p>Direction cosines {row.cosines.join(' / ')}</p>{row.gapMm!=null?<p>Recorded gap {row.gapMm} mm · μ {row.frictionCoefficient} (source number, not new approval)</p>:<p>{row.bilinear?.status==='DECLARED_LAW_REVIEW_ONLY'?'Bilinear source law decoded; solver qualification pending.':'Field semantics not qualified for this restraint type/connected node.'} Do not interpret field 5 as friction or field 4 as a clearance.</p>}{row.bilinear&&<BilinearEvidence law={row.bilinear}/>} {row.translation&&<p data-testid="cii14-native-translation-law">{row.translation.typeName} · {row.translation.direction}: K {eng(row.translation.stiffnessNPerMm)} N/mm; gap {row.translation.gapMm} mm; μ {row.translation.mu}. Native axes, no transfer.</p>}</section>;}
export function Cii14NativeSupportWitness({rawText,rows,current,records}){
 const {native,busy,verify}=useCii14NativeReview(rawText),index=useMemo(()=>new Map(records?.map(r=>[r.id,r])??[]),[records]);
 const summary=useMemo(()=>{if(native?.status!=='VERIFIED_ORIGINAL_BYTES')return null;const relevant=rows.filter(r=>r.cii14ContactGap||r.cii14CompoundSideReview);
 return {total:relevant.length,matched:relevant.filter(r=>matchNativeCiiReviewRow(native,r,index.get(r.recordId)).status==='MATCHED_EXPLICIT_NATIVE_FIELD').length};},[native,rows,index]);
 const m=current&&native?matchNativeCiiReviewRow(native,current,index.get(current.recordId)):null;
 return <section data-testid="cii14-native-support-evidence" className="border border-slate-700 rounded p-1 space-y-1">
  <strong>Original native CII restraint evidence</strong><p>Verify the original bytes in the unchanged source envelope. Review only; no transfer or solve release.</p>
  <button className="ws-btn ws-btn-sm" disabled={busy} onClick={verify}>{busy?'Verifying…':'Verify embedded CII restraints'}</button>
  {native&&<><p role="status">{native.status} {native.message??''}</p>{summary&&<p>{summary.matched}/{summary.total} exact positive REST / compound side native matches · {native.rows.length} original native restraint slots.</p>}
  {m&&<div data-testid="cii14-native-selected-match"><p>{m.status}</p>{m.row&&<NativeSlot row={m.row}/>} {m.candidate&&<NativeSlot row={m.candidate}/>}</div>}</>}
 </section>;
}
function NativeHangerDesignInput({native}){
 const source=useSketchStore(s=>s.sourceModel),revision=useSketchStore(s=>s.modelRevision),mode=useSketchStore(s=>s.interactionMode);
 const [text,setText]=useState(''),[confirmed,setConfirmed]=useState(false),[preview,setPreview]=useState(null),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 useEffect(()=>{setPreview(null);setConfirmed(false);setText('');setMessage('');},[source?.rawText]);
 if(!native.misc.hangers?.length)return null;
 const reviews=source?.cii14GeometryReview?.hangerDesignReviews??[];
 const current=preview?.baseSource===source&&preview?.revision===revision;
 const r=current?preview.receipt:null;
 async function create(){setBusy(true);setPreview(null);const p=await previewCii14HangerDesign(useSketchStore.getState(),text,confirmed);setBusy(false);if(p.ok){setPreview(p);setMessage('Preview only; original neutral fields unchanged.');}else setMessage(p.reason);}
 function save(){const s=useSketchStore.getState(),tx=commitCii14HangerDesign(s,preview);if(tx){useSketchStore.setState(tx);setMessage('Design report evidence saved to working native model. No solver transfer.');}else setMessage('Stale or refused preview. No evidence saved.');setPreview(null);}
 return <details data-testid="cii14-hanger-design-review" className="border border-amber-700 p-1"><summary>Review owner hanger design result</summary>
 {reviews.map(x=><div data-testid="cii14-hanger-design-receipt" key={x.station}><p>Reviewed station {x.station} · {x.kind} · reported hot load {x.hotLoadN} N.</p><p>Proposed H load {x.proposedHForceN.join(' / ')} N; source unchanged and solver HOLD.</p><p>Report SHA-256 {x.reportSha256}</p></div>)}
 <label>Paste CAESAR design report <textarea aria-label="CAESAR hanger report" className="ws-input w-full" rows={5} value={text} onChange={e=>{setText(e.target.value);setPreview(null);}}/></label>
 <label><input type="checkbox" checked={confirmed} onChange={e=>{setConfirmed(e.target.checked);setPreview(null);}}/> I confirm the report belongs to this original source model</label>
 <button className="ws-btn ws-btn-sm" disabled={busy||mode!=='edit'||!confirmed||!text.trim()} onClick={create}>Preview hanger design result</button>
 {r&&<div data-testid="cii14-hanger-design-preview"><p>{r.jobName} · station {r.station} · constant-effort design · hot load {r.hotLoadN} N · motion {r.verticalMovementMm} mm</p><p>Proposed H load {r.proposedHForceN.join(' / ')} N, {r.upAxis}-up; no added spring stiffness.</p><p>Report version {r.reportVersion}; analysis version {r.analysisVersion??'not reported'}. Original neutral design request preserved. No solve release.</p><button className="ws-btn ws-btn-primary" onClick={save}>Accept design report evidence</button><button className="ws-btn" onClick={()=>{setPreview(null);setMessage('Preview cancelled.');}}>Cancel design preview</button></div>}
 {message&&<p role="status">{message}</p>}</details>;
}
function BilinearReferenceWitness({row}){
 const [result,setResult]=useState(null),[busy,setBusy]=useState(false),generation=useRef(0);
 useEffect(()=>{generation.current++;setResult(null);setBusy(false);return()=>{generation.current++;};},[row]);
 async function run(){const g=++generation.current;setBusy(true);setResult(null);const {runMonotonicBilinearReference}=await import('../core/ptsIso3d/ptsBilinearReference.js');const r=await runMonotonicBilinearReference(row.bilinear);if(g===generation.current){setResult(r);setBusy(false);}}
 return <div data-testid="cii14-bilinear-reference" className="border border-slate-700 p-1">
 <p>Independent axial reference only, using this exact native K1/K2/Fy and direction. Does not calculate the imported pipe system or establish reversal/friction history.</p>
 <button className="ws-btn ws-btn-sm" disabled={busy||row.bilinear.status!=='DECLARED_LAW_REVIEW_ONLY'} onClick={run}>{busy?'Running…':'Run independent bilinear reference'}</button>
 {result&&<div data-testid="cii14-bilinear-reference-result"><p>{result.status}</p>{result.message&&<p>{result.message}</p>}{result.rows.map((x,i)=><p key={i}>{x.branch} · q {eng(x.actualQ)} mm · source law {eng(x.expectedReactionN)} N · solver {eng(x.actualReactionN)} N · {x.iterations} trials</p>)}<p>Current source model remains HOLD.</p></div>}
 </div>;
}
function NativeTopologyEvidence({native}){
 const g=native.geometry,source=useSketchStore(s=>s.sourceModel),nodes=useSketchStore(s=>s.nodes),segments=useSketchStore(s=>s.segments),revision=useSketchStore(s=>s.modelRevision),mode=useSketchStore(s=>s.interactionMode);
 const [reference,setReference]=useState(null),[referenceBusy,setReferenceBusy]=useState(false);
 const [cycleId,setCycle]=useState(''),[element,setElement]=useState(''),[tol,setTol]=useState(''),[candidate,setCandidate]=useState(null),[line,setLine]=useState(''),[confirmed,setConfirmed]=useState(false),[preview,setPreview]=useState(null),[busy,setBusy]=useState(false),[status,setStatus]=useState('');
 useEffect(()=>{setCycle('');setElement('');setLine('');setCandidate(null);setPreview(null);setConfirmed(false);setReference(null);},[source?.rawText]);
 if(g?.status!=='NATIVE_FIELDS_REVIEWED')return <p>Native delta graph unavailable: {g?.message}</p>;
 const c=g.cycles.find(x=>x.id===cycleId),link=g.cnodeLinks.find(x=>String(x.line)===line),w=link?nativeCnodeWitness(g,nodes,link):null,review=source?.cii14GeometryReview?.cnodePlacementReviews??[];
 const current=preview?.baseSource===source&&preview?.revision===revision;
 function focus(stations,elementIds){const ids=Object.entries(nodes).filter(([,n])=>stations.includes(Number(n.meta?.sourceNodeId))).map(([id])=>id),records=source.records.filter(r=>elementIds.includes(Number(r.raw?.rawAttributes?.['CII-ELEMENT']))),members=records.flatMap(r=>r.entityIds).filter(id=>segments.some(s=>s.id===id)),s=useSketchStore.getState();s.setSelectedNodeId(null);s.setSelectedSegmentId(null);s.setSelectedItems({nodes:ids,segments:[...new Set(members)]});}
 async function prepare(){setBusy(true);setPreview(null);const p=await previewCii14Cnode(useSketchStore.getState(),Number(line),confirmed);setBusy(false);setStatus(p.ok?'Preview only; no nodes merged.':p.reason);if(p.ok)setPreview(p);}
 function apply(){const s=useSketchStore.getState(),tx=commitCii14Cnode(s,preview);if(tx){useSketchStore.setState(tx);setStatus('Placement review recorded. Mechanical connection remains HOLD.');}else setStatus('Stale preview: no change.');setPreview(null);}
 return <details data-testid="cii14-native-topology-review" className="border border-slate-700 p-1"><summary>Native CII topology and loop closure</summary>
 <p>{g.elementCount} original element rows · {g.stationCount} stations · {g.components.length} pipe components · {g.cycleRank} independent loops · {g.anchors.length} explicit coordinate anchors.</p>
 <p>Components: {g.components.map(c=>c.stations.length+' nodes / '+c.anchors.length+' anchors').join(' · ')}</p>
 <label>Native source cycle <select aria-label="Native source cycle" className="ws-input w-full" value={cycleId} onChange={e=>{setCycle(e.target.value);setElement('');setCandidate(null);}}><option value="">Select cycle</option>{g.cycles.map(x=><option key={x.id} value={x.id}>Cycle via element {x.chordElement} · {eng(x.magnitudeMm)} mm</option>)}</select></label>
 {c&&<div data-testid="cii14-cycle-detail"><p>Signed original closure residual {c.residualMm.map(eng).join(' / ')} mm · magnitude {eng(c.magnitudeMm)} mm.</p><p>Native cycle path {c.walk.map(x=>x.from+' → '+x.to+' (E'+x.element+')').join(' · ')}</p><button className="ws-btn ws-btn-sm" onClick={()=>focus(c.stations,c.walk.map(x=>x.element))}>Focus original loop</button>
 <label>Candidate correction element <select aria-label="Candidate correction element" className="ws-input w-full" value={element} onChange={e=>{setElement(e.target.value);setCandidate(null);}}><option value="">Select element to compare</option>{c.walk.map(x=><option key={x.element} value={x.element}>E{x.element} · {x.from} → {x.to}</option>)}</select></label>
 <label>Explicit review tolerance (mm) <input className="ws-input w-full" type="number" value={tol} onChange={e=>{setTol(e.target.value);setCandidate(null);}}/></label>
 <button className="ws-btn ws-btn-sm" disabled={!element||tol.trim()===''} onClick={()=>setCandidate(nativeClosureCandidate(g,cycleId,Number(element),Number(tol)))}>Preview loop delta alternative</button>
 {candidate?.ok&&<div data-testid="cii14-loop-alternative"><p>E{candidate.element}: {candidate.oldDeltaMm.join(' / ')} → {candidate.newDeltaMm.map(eng).join(' / ')} mm.</p><p>{candidate.withinTolerance?'Within explicit tolerance':'Outside explicit tolerance'}; correction {eng(candidate.magnitudeMm)} mm.</p>{candidate.impacts.map(x=><p key={x.id}>{x.id}: {eng(x.beforeMagnitudeMm)} → {eng(x.afterMagnitudeMm)} mm</p>)}<p>Candidate only. A spanning tree does not identify the wrong element. No model edit or release.</p></div>}
 </div>}
 <p>{g.cnodeLinks.length} native connected restraint records · {review.length} reviewed placements.</p>
 <select aria-label="Native connected anchor" className="ws-input w-full" value={line} onChange={e=>{setLine(e.target.value);setPreview(null);setConfirmed(false);setReference(null);}}><option value="">Select connected anchor</option>{g.cnodeLinks.map(x=><option key={x.line} value={x.line}>{x.node} → {x.cnode} · native line {x.line}</option>)}</select>
 {w?.ok&&<div data-testid="cii14-cnode-placement"><p>Distinct stations {w.raw.node} and {w.raw.cnode}; current displayed separation {eng(w.distanceMm)} mm. Original source offset not declared.</p><button className="ws-btn ws-btn-sm" onClick={()=>focus([w.raw.node,w.raw.cnode],[])}>Focus connected anchor stations</button>
 <label><input type="checkbox" checked={confirmed} onChange={e=>{setConfirmed(e.target.checked);setPreview(null);}}/> Review and accept coincident displayed placement only</label><button className="ws-btn ws-btn-sm" disabled={!w.coincident||!confirmed||busy||mode!=='edit'} onClick={prepare}>Preview connected anchor review</button>
 {current&&<div data-testid="cii14-cnode-preview"><p>Proposed equality of all six relative DOFs at still-distinct stations. No model-node merge, no mechanical solve release.</p><button className="ws-btn ws-btn-primary" onClick={apply}>Accept connected placement evidence</button><button className="ws-btn" onClick={()=>setPreview(null)}>Cancel connected preview</button></div>}
 {review.some(r=>r.line===w.raw.line)&&<p data-testid="cii14-cnode-placement-receipt">Placement reviewed; mechanical connection still HOLD.</p>}
 {w.coincident&&<button className="ws-btn ws-btn-sm" disabled={referenceBusy} onClick={async()=>{setReferenceBusy(true);setReference(null);const {runCoincidentCnodeReference}=await import('../core/ptsIso3d/ptsCnodeReference.js');const x=await runCoincidentCnodeReference();setReference(x);setReferenceBusy(false);}}>Run fixed coincident anchor reference</button>}
 {reference&&<p data-testid="cii14-cnode-reference-result">{reference.status} · {reference.checks??0} signed comparisons; fixed separate-node cantilever reference only. Original solver HOLD.</p>}
 </div>}{w&&!w.ok&&<p>{w.reason}</p>}{status&&<p role="status">{status}</p>}
 </details>;
}
function NativeAuxEvidence({native}){
 const [category,setCategory]=useState('BILINEAR'),[pick,setPick]=useState('');
 const b=native.rows.filter(r=>r.bilinear),misc=native.misc,groups=category==='BILINEAR'?b:category==='TRANSLATION'?native.rows.filter(r=>r.translation):category==='FORCE'?native.forces.rows:category==='DISPLACEMENT'?native.displacements.rows:[],row=groups.find(x=>x.id===pick);
 const selected=row;
 return <section data-testid="cii14-native-auxiliary-review" className="border border-slate-700 p-1 space-y-1">
  <strong>Native engineering input evidence (read-only)</strong>
  <p>{b.length} bilinear laws · {b.filter(r=>r.bilinear.status==='DECLARED_LAW_REVIEW_ONLY').length} with checked stiffness units and source direction. Source units {native.stiffnessUnits?.label??'unverified'}.</p>
  <p>{native.forces.rows.length} occupied force/moment records · {native.displacements.rows.length} occupied displacement records. Native vectors remain independent; no combination selected.</p>
  <p>Material IDs by element: {misc.materialCounts?Object.entries(misc.materialCounts).map(([k,v])=>k+': '+v).join(' · '):misc.status}. Native piping code IDs: {native.allowables.codeIds?.join(', ')??native.allowables.status}; no inferred edition.</p>
  <p>Hanger data: {misc.hangerStatus??misc.status}</p>
  {misc.hangers?.map(h=><div data-testid="cii14-native-hanger" key={h.node}><p>Station {h.node} · native line {h.line} · {h.designStatus}</p><p>Rate {fmt(h.rateNPerMm)} N/mm · theoretical cold load {h.coldLoadN} N · constant effort {h.constantEffortN} N · permitted variation {h.allowedVariationPct}%.</p><p>{h.designStatus==='DESIGN_REQUIRED_NOT_PREDEFINED'?'Original input requests hanger design, not a zero-stiffness support.':'Recorded input requires review before transfer.'}</p></div>)}
  <NativeHangerDesignInput native={native}/>
  <NativeTopologyEvidence native={native}/>
  {[native.forces,native.displacements,misc,native.allowables].filter(x=>x.status==='HOLD').map((x,i)=><p key={i}>HOLD: {x.message}</p>)}
  <label>Native auxiliary kind <select className="ws-input w-full" aria-label="Native auxiliary kind" value={category} onChange={e=>{setCategory(e.target.value);setPick('');}}><option value="BILINEAR">Bilinear restraint</option><option value="TRANSLATION">Translational restraint</option><option value="FORCE">Force / moment</option><option value="DISPLACEMENT">Displacement</option></select></label>
  <select className="ws-input w-full" aria-label="Native auxiliary record" value={pick} onChange={e=>setPick(e.target.value)}><option value="">Select native record</option>{groups.map(x=><option key={x.id} value={x.id}>Station {x.node} · {x.bilinear?.typeName??x.translation?.typeName??category} · native line {x.line}</option>)}</select>
  {['BILINEAR','TRANSLATION'].includes(category)&&selected&&<NativeSlot row={row}/>} {category==='BILINEAR'&&selected&&<BilinearReferenceWitness row={row}/>}
  {!['BILINEAR','TRANSLATION'].includes(category)&&selected&&<div data-testid="cii14-native-vector"><p>Station {row.node} · native line {row.line} · source component order {row.componentOrder}.</p>{row.vectors.map(v=><p key={v.index}>{category==='FORCE'?'F':'D'}{v.index}: {v.values.map(x=>x===null?'FREE':String(x)).join(' / ')} {category==='FORCE'?'(N, Nmm)':'(mm, deg)'}</p>)}<p>Read-only native vector ordinals. Missing displacement values denote free DOFs, not zero.</p></div>}
 </section>;
}
export function Cii14OriginalIssueReview({issueTarget,onFocus}){
 const source=useSketchStore(s=>s.sourceModel),nodes=useSketchStore(s=>s.nodes),segments=useSketchStore(s=>s.segments);
 const [open,setOpen]=useState(false),[kind,setKind]=useState('ACTIONABLE'),[query,setQuery]=useState(''),[selected,setSelected]=useState('');
 const {native,busy,verify}=useCii14NativeReview(source?.rawText);
 useEffect(()=>{setSelected('');setQuery('');},[source?.rawText]);
 useEffect(()=>{if(issueTarget?.code==='CII14_NATIVE_SOURCE_ISSUE'){setOpen(true);setKind('ALL');setQuery('');setSelected(issueTarget.evidence?.sourceRecordId??'');}},[issueTarget,source?.rawText]);
 const rows=source?.cii14GeometryReview?.sourceIssues??[];
 const visible=rows.filter(r=>(kind==='ALL'||kind==='ACTIONABLE'&&r.actionable||r.category===kind)&&[r.id,r.code,r.message,r.stations.join(' '),r.slot?.type].join(' ').toLowerCase().includes(query.toLowerCase()));
 const row=rows.find(r=>r.id===selected),live=row?liveCii14IssueWitness(row,nodes,segments,source?.records??[]):null;
 const counts=rows.reduce((o,r)=>(o[r.category]=(o[r.category]??0)+1,o),{});
 const matches=row?.slot&&native?.status==='VERIFIED_ORIGINAL_BYTES'?native.rows.filter(r=>r.node===row.slot.node&&r.type===row.slot.type&&r.cnode===row.slot.cnode):[];
 if(!source?.cii14GeometryReview)return null;
 function focus(){if(!live)return;const s=useSketchStore.getState();s.setSelectedNodeId(null);s.setSelectedSegmentId(null);s.setSelectedItems({nodes:live.nodeIds,segments:live.segmentIds});onFocus?.(live.nodeIds);}
 return <details open={open} onToggle={e=>setOpen(e.currentTarget.open)} className="border border-amber-700 rounded shrink-0 p-1" data-testid="cii14-original-issue-review"><summary>Original CII source issues</summary>{open&&<div className="space-y-1 break-words">
   <p>{rows.length} original converter diagnostics · {rows.filter(x=>x.actionable).length} review rows. {counts.UNMAPPED_RESTRAINT??0} omitted restraint slots · {counts.CONNECTED_RESTRAINT??0} connected restraint slots · {counts.HANGER??0} hanger issues. Original analysis BLOCKED.</p>
   <label>Issue category <select aria-label="Original CII issue category" value={kind} className="ws-input w-full" onChange={e=>{setKind(e.target.value);setSelected('');}}>{['ACTIONABLE','ALL','UNMAPPED_RESTRAINT','CONNECTED_RESTRAINT','HANGER','GEOMETRY','OTHER_SOURCE','RELATED_EVIDENCE'].map(k=><option key={k} value={k}>{k}</option>)}</select></label>
   <input aria-label="Find original CII issue" className="ws-input w-full" value={query} onChange={e=>setQuery(e.target.value)}/>
   <p>{visible.length} matching source issues</p>
   <select aria-label="Original CII issue" className="ws-input w-full" value={selected} onChange={e=>setSelected(e.target.value)}><option value="">Select source issue</option>{visible.map(r=><option key={r.id} value={r.id}>{r.code} · {r.stations.join('/')||'model'}{r.slot?' · type '+r.slot.type:''}</option>)}</select>
   {row&&<section data-testid="cii14-original-issue-detail"><strong>{row.code}</strong><p>{row.message}</p><p>Original severity {row.sourceSeverity} · element {fmt(row.element)} · station(s) {row.stations.join(' / ')||'Not declared'}</p>
    {row.slot&&<p>Converter preserved slot: type {fmt(row.slot.type)} · station {fmt(row.slot.node)} · CNode {fmt(row.slot.cnode)}. Raw source fields are verified separately, not inferred from generic gap/friction labels.</p>}
    {row.sourceDeltaMm&&<p>Native delta {row.sourceDeltaMm.join(' / ')} mm · displayed delta {row.displayDeltaMm?.join(' / ')??'Missing'} mm · difference {fmt(row.gapMm)} mm</p>}
    <p>Exact live source stations {live.nodeIds.length} · owned members {live.segmentIds.length}. Multiple variants remain distinct.</p><button className="ws-btn ws-btn-sm" disabled={!live.nodeIds.length&&!live.segmentIds.length} onClick={focus}>Focus exact source evidence</button>
   </section>}
   <button className="ws-btn ws-btn-sm" disabled={busy} onClick={verify}>{busy?'Verifying…':'Verify embedded CII restraints'}</button>
   {native&&<section data-testid="cii14-original-native-status"><p>{native.status} {native.message??''}</p>{native.status==='VERIFIED_ORIGINAL_BYTES'&&<><p>Native slots {native.rows.length} · hanger count {native.hangerCount} · displacement records {native.displacementRecordCount} · force records {native.forceRecordCount}.</p><p>Original CII SHA-256: {native.sourceSha256}</p>{row?.slot&&<p>{matches.length} native records match exact station/type/CNode.</p>}{matches.map(r=><NativeSlot key={r.id} row={r}/>)}<NativeAuxEvidence native={native}/></>}</section>}
   <p>Read-only evidence. Missing type authority, hanger law, source node offset or physical model data requires review; no deletion, inferred fixed support or solve release.</p>
 </div>}</details>;
}

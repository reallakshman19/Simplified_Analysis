import Cii14ExternalObservationPanel from './Cii14ExternalObservationPanel.jsx';
import Cii14RestraintOwnerWitness from './Cii14RestraintOwnerWitness.jsx';
import Cii14OperatingVectorPanel from './Cii14OperatingVectorPanel.jsx';
import Cii14BilinearWReferencePanel from './Cii14BilinearWReferencePanel.jsx';
import Cii14ConsumedCarrierReviewPanel from './Cii14ConsumedCarrierReviewPanel.jsx';
import Cii14AnchorGroupReviewPanel from './Cii14AnchorGroupReviewPanel.jsx';
import Cii14MicroSpanReviewPanel from './Cii14MicroSpanReviewPanel.jsx';
import Cii14WContactReferencePanel from './Cii14WContactReferencePanel.jsx';
import Cii14ContactLawReviewPanel from './Cii14ContactLawReviewPanel.jsx';
import Cii14ReducerReviewPanel from './Cii14ReducerReviewPanel.jsx';
import Cii14RigidSpanRepairPanel from './Cii14RigidSpanRepairPanel.jsx';
import Cii14DisplayClosurePanel from './Cii14DisplayClosurePanel.jsx';
import Cii14MaterialReviewPanel from './Cii14MaterialReviewPanel.jsx';
import React,{useEffect,useMemo,useRef,useState} from 'react';
import {useSketchStore} from './SketcherStore.js';
import {verifyCii14NativeReview,matchNativeCiiReviewRow} from '../core/geometry/adapters/cii14NativeReview.js';
import {liveCii14IssueWitness} from '../core/geometry/adapters/cii14SourceIssues.js';
import {previewCii14HangerDesign,commitCii14HangerDesign} from './adapters/cii14HangerDesignReview.js';
import {nativeClosureCandidate,nativeCnodeWitness,previewCii14Cnode,commitCii14Cnode} from './adapters/cii14NativeTopologyReview.js';
import {nativeRigidWitness,previewCii14RigidWeights,commitCii14RigidWeights} from './adapters/cii14RigidWeightReview.js';
import {previewCii14WeightHangerCase,commitCii14WeightHangerCase} from './adapters/cii14WeightHangerCaseReview.js';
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
function NativeMemberInputEvidence({native}){
 const data=native.memberInputs,source=useSketchStore(s=>s.sourceModel),nodes=useSketchStore(s=>s.nodes),segments=useSketchStore(s=>s.segments);
 const [element,setElement]=useState(''),[code,setCode]=useState(''),[candidate,setCandidate]=useState(null),[busy,setBusy]=useState(false),request=useRef(0);
 useEffect(()=>{request.current++;setElement('');setCode('');setCandidate(null);setBusy(false);},[source?.rawText]);
 if(data?.status!=='NATIVE_FIELDS_REVIEWED')return <p>Native member inputs unavailable: {data?.message}</p>;
 const r=data.rows.find(x=>String(x.element)===element),missingE=data.rows.filter(x=>x.coldModulusMPa===null).length,missingRho=data.rows.filter(x=>x.pipeDensityKgM3===null).length,tiny=data.rows.filter(x=>x.pipeDensityStatus==='TINY_EXPLICIT_REVIEW_REQUIRED').length;
 function select(e){request.current++;setBusy(false);setElement(e.target.value);const q=data.rows.find(x=>String(x.element)===e.target.value);setCode(q?.explicitCodeId==null?'':String(q.explicitCodeId));setCandidate(null);}
 async function match(){const g=++request.current;setBusy(true);setCandidate(null);try{const {loadMaterialPack}=await import('./material/materialPackLoader.js');const pack=await loadMaterialPack(code);const matches=pack.materials.filter(x=>x.number===r.materialId);if(g===request.current)setCandidate({status:matches.length===1?'EXACT_NUMERIC_SHARD_CANDIDATE_ONLY':matches.length?'AMBIGUOUS':'NO_EXACT_MATERIAL_RECORD',rows:matches,code});}catch(e){if(g===request.current)setCandidate({status:'HOLD',message:e.message,rows:[],code});}finally{if(g===request.current)setBusy(false);}}
 function focus(){if(!r)return;const s=useSketchStore.getState(),ids=Object.entries(nodes).filter(([,n])=>[r.from,r.to].includes(Number(n.meta?.sourceNodeId))).map(([id])=>id),records=source.records.filter(x=>Number(x.raw?.rawAttributes?.['CII-ELEMENT'])===r.element),members=records.flatMap(x=>x.entityIds).filter(id=>segments.some(v=>v.id===id));s.setSelectedNodeId(null);s.setSelectedSegmentId(null);s.setSelectedItems({nodes:ids,segments:[...new Set(members)]});}
 return <details data-testid="cii14-native-member-inputs" className="border border-slate-700 p-1"><summary>Original native member inputs</summary>
 <p>{data.rows.length} native element property rows. {missingE} unspecified cold modulus; {missingRho} unspecified pipe density; {tiny} tiny explicit pipe densities require review.</p><p>Native pressure {data.units.pressureUnit} × {data.units.pressureToMPa} = MPa; modulus {data.units.modulusUnit} × {data.units.modulusToMPa} = MPa; density kg/cm³ → kg/m³.</p>
 <select aria-label="Native member input record" className="ws-input w-full" value={element} onChange={select}><option value="">Select native element</option>{data.rows.map(x=><option key={x.element} value={String(x.element)}>E{x.element}: {x.from} → {x.to} · material #{x.materialId}</option>)}</select>
 {r&&<div data-testid="cii14-native-member-detail"><p>E{r.element} · native line {r.sourceLine} · OD {r.odMm} mm · wall {r.wallMm} mm · insulation {r.insulationMm} mm · corrosion {r.corrosionMm} mm</p>
 <p>Raw T/expansion ordinals: {r.temperatureOrExpansionRaw.join(' / ')}. Native thermal coefficient/temperature basis not inferred.</p><p>Pressure vectors (MPa): {r.pressureVectorsMPa.map(eng).join(' / ')} · Hydro {eng(r.hydroPressureMPa)} MPa.</p>
 <p>Cold E {eng(r.coldModulusMPa)} MPa (raw {eng(r.coldModulusRawMPa)}) · Poisson {fmt(r.poisson)} · hot E raw MPa {r.hotModulusRawMPa.map(eng).join(' / ')}</p>
 <p>Pipe density {eng(r.pipeDensityKgM3)} kg/m³ · {r.pipeDensityStatus}; insulation / fluid raw {eng(r.insulationDensityRawKgM3)} / {eng(r.fluidDensityRawKgM3)} kg/m³.</p>
 <p>Material ID {r.materialId}; allowable auxiliary pointer {r.allowablePointer}; explicit native code {fmt(r.explicitCodeId)}. Zero/absent pointer not a code assignment.</p>
 <button className="ws-btn ws-btn-sm" onClick={focus}>Focus original member evidence</button>
 <label>Compare material data shard (review only) <input aria-label="Native material data shard" className="ws-input" value={code} onChange={e=>{request.current++;setBusy(false);setCode(e.target.value);setCandidate(null);}}/></label><button className="ws-btn ws-btn-sm" disabled={busy||!code.trim()} onClick={match}>Check exact material ID in shard</button>
 {candidate&&<div data-testid="cii14-native-material-candidate"><p>{candidate.status} · shard {candidate.code} {candidate.code!==String(r.explicitCodeId)?'(not native code; comparison only)':'(native numeric code; edition not established)'}</p>{candidate.rows.map(x=><p key={x.ordinal}>{x.name} #{x.number} · E {x.coldModulusMPa} MPa · density {x.densityKgM3} kg/m³ · ν {x.poisson} · no assignment.</p>)}{candidate.message&&<p>{candidate.message}</p>}</div>}
 <p>Source data only. No guessed material grade, propagation, operating vector combination or solver transfer.</p></div>}
 </details>;
}
function NativeRigidWeightEvidence({native}){
 const data=native.rigids,source=useSketchStore(s=>s.sourceModel),nodes=useSketchStore(s=>s.nodes),segments=useSketchStore(s=>s.segments),mode=useSketchStore(s=>s.interactionMode),revision=useSketchStore(s=>s.modelRevision);
 const [element,setElement]=useState(''),[confirmed,setConfirmed]=useState(false),[preview,setPreview]=useState(null),[busy,setBusy]=useState(false),[status,setStatus]=useState('');
 useEffect(()=>{setElement('');setConfirmed(false);setPreview(null);setStatus('');},[source?.rawText]);
 if(data?.status!=='NATIVE_FIELDS_REVIEWED')return <p>Native rigid record review unavailable: {data?.message}</p>;
 if(!data.rows.length)return null;
 const rows=data.rows.map(r=>({...r,witness:nativeRigidWitness(native,source,nodes,segments,r)})),r=rows.find(x=>String(x.element)===element),matched=rows.filter(x=>x.witness.ok).length,receipt=source?.cii14GeometryReview?.rigidWeightReview,current=preview?.baseSource===source&&preview?.revision===revision&&preview?.baseNodes===nodes&&preview?.baseSegments===segments;
 const total=rows.reduce((a,x)=>a+x.weightN,0);
 async function prepare(selection=null){setBusy(true);setPreview(null);const p=await previewCii14RigidWeights(useSketchStore.getState(),confirmed,selection);setBusy(false);if(p.ok){setPreview(p);setStatus('Preview only; no solver transfer.');}else setStatus(p.reason);}
 function apply(){const s=useSketchStore.getState(),tx=commitCii14RigidWeights(s,preview);if(tx){useSketchStore.setState(tx);setStatus('Dry body weight review recorded.');}else setStatus('Stale review: no change.');setPreview(null);}
 function focus(){if(!r?.witness.ok)return;const s=useSketchStore.getState();s.setSelectedItems({nodes:[],segments:[r.witness.memberId]});}
 return <details data-testid="cii14-native-rigid-weights" className="border border-slate-700 p-1"><summary>Native rigid body weights</summary>
 <p>{matched}/{rows.length} native rigid owners match the working model · native dry body weight {eng(total)} N · {eng(total/9.80665)} kg (g = 9.80665 m/s²).</p>
 <p>Exact original N values, not rounded converter weights. Body weight excludes pipe fluid and insulation. Zero body weight remains explicit zero; no stiffness, COG, fluid or insulation law assigned.</p>
 <select aria-label="Native rigid owner" className="ws-input w-full" value={element} onChange={e=>setElement(e.target.value)}><option value="">Select rigid owner</option>{rows.map(x=><option key={x.element} value={String(x.element)}>E{x.element}: {x.from} → {x.to} · {x.weightN} N {x.witness.ok?'':'· HOLD'}</option>)}</select>
 {r&&<div data-testid="cii14-native-rigid-detail"><p>E{r.element} · native rigid record {r.record} · line {r.sourceLine} · raw type {r.typeCode} · native dry body weight {r.weightN} N · mass {eng(r.dryBodyMassKg)} kg.</p>{r.witness.ok?<><p>Converter label {r.witness.converterTypeName??'not declared'} · rounded weight {r.witness.converterWeightN} N · working {r.witness.workingType}.</p><button className="ws-btn ws-btn-sm" onClick={focus}>Focus original rigid owner</button></>:<p>HOLD: {r.witness.reason}</p>}</div>}
 <label><input type="checkbox" checked={confirmed} onChange={e=>{setConfirmed(e.target.checked);setPreview(null);}}/> Confirm native dry body weight basis only</label>
 <button className="ws-btn ws-btn-sm" disabled={busy||!confirmed||!!receipt||mode!=='edit'} onClick={()=>prepare()}>Preview native rigid weight group</button>
 {matched<rows.length&&matched>0&&<button className="ws-btn ws-btn-sm" disabled={busy||!confirmed||!!receipt||mode!=='edit'} onClick={()=>prepare('corroborated')}>Preview {matched} corroborated owners only</button>}
 {r?.witness.ok&&<button className="ws-btn ws-btn-sm" disabled={busy||!confirmed||!!receipt||mode!=='edit'} onClick={()=>prepare([r.element])}>Preview selected rigid owner</button>}
 {current&&<div data-testid="cii14-native-rigid-preview"><p>{preview.receipt.rows.length} matched owners · exact dry body weight {eng(preview.receipt.totalWeightN)} N · no model or solver change.</p>{preview.receipt.unreviewed?.length>0&&<p>{preview.receipt.unreviewed.length} original rigid owners remain unreviewed. Full-body reference remains HOLD.</p>}<button className="ws-btn ws-btn-primary" onClick={apply}>Accept native rigid weight evidence</button><button className="ws-btn" onClick={()=>setPreview(null)}>Cancel rigid weight preview</button></div>}
 {receipt&&<p data-testid="cii14-native-rigid-receipt">{receipt.rows.length} reviewed rigid weights · {eng(receipt.totalWeightN)} N dry body weight only; {receipt.unreviewed?.length?`${receipt.unreviewed.length} original owners unreviewed; `:''}mechanical solve remains HOLD.</p>}{status&&<p role="status">{status}</p>}
 </details>;
}
function NativeWeightHangerCaseEvidence({native}){
 const source=useSketchStore(s=>s.sourceModel),nodes=useSketchStore(s=>s.nodes),segments=useSketchStore(s=>s.segments),revision=useSketchStore(s=>s.modelRevision),mode=useSketchStore(s=>s.interactionMode);
 const [confirmed,setConfirmed]=useState(false),[preview,setPreview]=useState(null),[busy,setBusy]=useState(false),[status,setStatus]=useState('');
 useEffect(()=>{setConfirmed(false);setPreview(null);setStatus('');},[source?.rawText]);
 if(!native.misc?.hangers?.length)return null;
 const current=preview?.baseSource===source&&preview?.revision===revision&&preview?.baseNodes===nodes&&preview?.baseSegments===segments,receipt=source?.cii14GeometryReview?.weightHangerCaseReview;
 async function prepare(){setBusy(true);setPreview(null);const r=await previewCii14WeightHangerCase(useSketchStore.getState(),confirmed);setBusy(false);if(r.ok){setPreview(r);setStatus('Preview only; no physical solve.');}else setStatus(r.reason);}
 function apply(){const s=useSketchStore.getState(),tx=commitCii14WeightHangerCase(s,preview);if(tx){useSketchStore.setState(tx);setStatus('W+H input review recorded.');}else setStatus('Stale preview: no change.');setPreview(null);}
 const show=preview?.receipt;
 return <details data-testid="cii14-native-wh-case" className="border border-slate-700 p-1"><summary>W+H mechanical reference case (ideal zero-gap)</summary>
 <p>Explicit reference only: gravity and the reviewed constant-effort H force. Native high stiffness restraints treated as ideal, exact duplicate constraints combined; original raw rows retained. Positive friction, finite stiffness, gaps, CNodes and unresolved source direction are refused. No temperature, pressure, code stress or engineering release.</p>
 <label><input type="checkbox" checked={confirmed} onChange={e=>{setConfirmed(e.target.checked);setPreview(null);}}/> Confirm ideal zero-gap W+H reference basis</label>
 <button className="ws-btn ws-btn-sm" disabled={busy||!confirmed||!!receipt||mode!=='edit'} onClick={prepare}>Preview W+H reference inputs</button>
 {current&&<div data-testid="cii14-wh-preview"><p>{show.restraints.rows.length} original restraint slots · {show.restraints.groups.length} independent groups · {show.restraints.duplicateCount} exact duplicate · {show.restraints.anchors.length} anchors · {show.restraints.faces.length} contact/restraint faces.</p><p>H station {show.hanger.station} · force {show.hanger.forceN.join(' / ')} N · gravity {show.gravityMmS2.join(' / ')} mm/s².</p>
 <div className="max-h-64 overflow-auto">{show.restraints.rows.map(r=><p key={r.line}>Station {r.station} · line {r.line} · {r.kind} {r.normal?.join(' / ')??'six DOFs'} · raw K {r.rawK} {r.rawUnit}{r.duplicate?' · exact duplicate, combined for reference':''}{r.relocatedFarTangent?' · reviewed physical far tangent':''}</p>)}</div>
 <button className="ws-btn ws-btn-primary" onClick={apply}>Accept W+H reference inputs</button><button className="ws-btn" onClick={()=>setPreview(null)}>Cancel W+H preview</button></div>}
 {receipt&&<p data-testid="cii14-wh-receipt">{receipt.restraints.rows.length} native slots reviewed · H {receipt.hanger.forceN.join(' / ')} N · mechanical solve still HOLD.</p>}{status&&<p role="status">{status}</p>}
 </details>;
}
function NativeWeightHangerBenchmark({native}){
 const source=useSketchStore(s=>s.sourceModel),nodes=useSketchStore(s=>s.nodes),segments=useSketchStore(s=>s.segments),revision=useSketchStore(s=>s.modelRevision),mode=useSketchStore(s=>s.interactionMode);
 const [confirmed,setConfirmed]=useState(false),[factor,setFactor]=useState(''),[tol,setTol]=useState(''),[preview,setPreview]=useState(null),[result,setResult]=useState(null),[busy,setBusy]=useState(false),[status,setStatus]=useState(''),[autoReceipt,setAutoReceipt]=useState(null),[autoBusy,setAutoBusy]=useState(false),autoWorker=useRef(null),generation=useRef(0);
 useEffect(()=>{setConfirmed(false);setFactor('');setTol('');setPreview(null);setResult(null);setStatus('');},[source?.rawText]);
 useEffect(()=>{generation.current++;autoWorker.current?.terminate();autoWorker.current=null;setAutoReceipt(null);setAutoBusy(false);return()=>{generation.current++;autoWorker.current?.terminate();autoWorker.current=null;};},[source,revision]);
 if(!native.misc?.hangers?.length)return null;
 const current=preview?.baseSource===source&&preview?.revision===revision&&preview?.baseNodes===nodes&&preview?.baseSegments===segments;
 const validResult=current&&result?.inputSha256===preview?.inputSha256&&result.status==='REFERENCE_CALCULATED';
 function clear(){generation.current++;autoWorker.current?.terminate();autoWorker.current=null;setAutoBusy(false);setAutoReceipt(null);setPreview(null);setResult(null);setStatus('');}
 async function prepare(){setBusy(true);clear();const {previewCii14WeightHangerBenchmark}=await import('./adapters/cii14WeightHangerBenchmark.js');const r=await previewCii14WeightHangerBenchmark(useSketchStore.getState(),{confirmed,rigidInsulationFactor:Number(factor),loopToleranceMm:Number(tol)});setBusy(false);if(r.ok)setPreview(r);else setStatus(r.reason);}
 async function run(){setBusy(true);setResult(null);const {runCii14WeightHangerBenchmark}=await import('./adapters/cii14WeightHangerBenchmark.js');const r=await runCii14WeightHangerBenchmark(useSketchStore.getState(),preview);setBusy(false);setResult(r);setStatus(r.status==='REFERENCE_CALCULATED'?'Explicit reference calculated; original Calc model remains HOLD.':r.message);}
 async function runAuto(){if(!current)return;const g=++generation.current;setAutoBusy(true);setAutoReceipt(null);const {previewCii14WeightHangerBenchmark}=await import('./adapters/cii14WeightHangerBenchmark.js'),p=await previewCii14WeightHangerBenchmark(useSketchStore.getState(),preview.options);if(g!==generation.current)return;if(!p.ok||p.inputSha256!==preview.inputSha256){setAutoBusy(false);setStatus('Stale reference.');return;}const w=new Worker(new URL('./diagnostics/cii14WhAutoWorker.js',import.meta.url),{type:'module'});autoWorker.current=w;w.onmessage=e=>{if(g!==generation.current)return;setAutoBusy(false);setAutoReceipt(e.data.ok?e.data.receipt:null);setStatus(e.data.ok?'Auto reference completed; production HOLD.':e.data.message);w.terminate();autoWorker.current=null;};w.onerror=e=>{if(g===generation.current){setAutoBusy(false);setStatus(e.message);autoWorker.current=null;}w.terminate();};w.postMessage({input:p.input,inputSha256:p.inputSha256,sourceSha256:p.sourceSha256,massKg:p.massKg});}
 function downloadAuto(){if(!autoReceipt)return;const b=new Blob([JSON.stringify(autoReceipt,null,2)],{type:'application/json'}),u=URL.createObjectURL(b),a=document.createElement('a');a.href=u;a.download='cii14-wh-auto-receipt.json';a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);}
 function download(){if(!validResult)return;const blob=new Blob([JSON.stringify(result,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='cii14-wh-reference-result.json';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);}
 return <details data-testid="cii14-wh-benchmark" className="border border-slate-700 p-1"><summary>Run reviewed W+H mechanical reference</summary>
 <p>Separate diagnostic only. Review all original elbows, native dry body weights and W+H inputs first. Reference idealizations: centerline annular legs (including OLET offsets); unit fitting flexibility and stress factors; ideal rigid links with centered COG; zero-weight construction bodies carry no fluid or insulation. No CAESAR code-stress or friction-history qualification.</p>
 <label>Equivalent rigid insulation factor <select aria-label="Equivalent rigid insulation factor" className="ws-input w-full" value={factor} onChange={e=>{setFactor(e.target.value);clear();}}><option value="">Select explicit factor</option><option value="1">1.0 equivalent pipe insulation</option><option value="1.75">1.75 equivalent pipe insulation</option></select></label>
 <label>Native loop tolerance (mm) <input type="number" min="0" max=".02" step="any" className="ws-input w-full" value={tol} onChange={e=>{setTol(e.target.value);clear();}}/></label>
 <label><input type="checkbox" checked={confirmed} onChange={e=>{setConfirmed(e.target.checked);clear();}}/> Confirm all listed mechanical-reference idealizations</label>
 <button className="ws-btn ws-btn-sm" disabled={busy||!confirmed||!factor||tol.trim()===''||mode!=='edit'||!source?.cii14GeometryReview?.weightHangerCaseReview} onClick={prepare}>Preview reviewed W+H benchmark</button>
 {current&&<div data-testid="cii14-wh-benchmark-preview"><p>{preview.sourceElements} native element rows accounted · {preview.input.geometry.nodes.length} nodes · {preview.input.geometry.segments.length} reference members · mass {eng(preview.massKg)} kg.</p><p>Maximum original loop residual {eng(preview.loopMaximumMm)} mm. Input SHA-256 {preview.inputSha256}</p><div className="max-h-64 overflow-auto">{preview.ledger.map(r=><p key={r.memberId}>E{r.element} {r.sourceType} → {r.referenceType} · L {eng(r.lengthMm)} mm · dry {eng(r.dryKg)} kg · fluid {eng(r.fluidKg)} kg · insulation {eng(r.insulationKg)} kg</p>)}</div><button className="ws-btn ws-btn-primary" disabled={busy} onClick={run}>Run reviewed W+H reference</button><button className="ws-btn ws-btn-sm" disabled={busy||autoBusy} onClick={runAuto}>Run Auto W+H (original zero friction)</button><button className="ws-btn" onClick={clear}>Cancel benchmark preview</button></div>}
 {validResult&&<div data-testid="cii14-wh-benchmark-result"><p>REFERENCE_CALCULATED · {eng(result.massKg)} kg · total vertical reaction {eng(result.netReactionZ)} N · independent expected {eng(result.expectedReactionZ)} N.</p><p>Global signed equilibrium: {result.globalEquilibrium.map(eng).join(' / ')} (N, Nmm). Free residual {eng(result.freeResidualMax)}.</p><p>Original source remains HOLD; no production Calc or engineering release.</p><button className="ws-btn ws-btn-sm" onClick={download}>Export exact reference input and results</button></div>}{autoBusy&&<button className="ws-btn" onClick={()=>{generation.current++;autoWorker.current?.terminate();autoWorker.current=null;setAutoBusy(false);}}>Cancel Auto reference</button>}{autoReceipt&&<section data-testid="cii14-wh-auto-result"><p>{autoReceipt.status} · {autoReceipt.checks.filter(x=>x.passed).length}/{autoReceipt.checks.length} Auto increments · original positive friction {autoReceipt.nativePositiveFriction} · result SHA {autoReceipt.resultSha256}</p><button className="ws-btn ws-btn-sm" onClick={downloadAuto}>Download Auto W+H receipt</button></section>}{status&&<p role="status">{status}</p>}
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
  <NativeMemberInputEvidence native={native}/>
  <Cii14OperatingVectorPanel native={native}/>
  <Cii14DisplayClosurePanel/>
  <Cii14MaterialReviewPanel/>
  <Cii14ConsumedCarrierReviewPanel/>
  <Cii14RigidSpanRepairPanel native={native}/>
  <Cii14ExternalObservationPanel native={native}/>
  <Cii14MicroSpanReviewPanel/>
  <NativeRigidWeightEvidence native={native}/><Cii14RestraintOwnerWitness native={native}/>
  <Cii14ReducerReviewPanel native={native}/>
  <Cii14ContactLawReviewPanel/>
  <Cii14AnchorGroupReviewPanel/>
  <Cii14WContactReferencePanel/>
  <Cii14BilinearWReferencePanel/>
  <NativeWeightHangerCaseEvidence native={native}/>
  <NativeWeightHangerBenchmark native={native}/>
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

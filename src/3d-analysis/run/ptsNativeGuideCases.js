// Deliberately separate Calc review route: the native PCD case engine, not
// the migrated PTS solver. Ordinary Run/modal/nozzle retain their source HOLD.
import {prepareSourceImport} from '../../core/geometry/adapters/prepareSourceImport.js';
import {fromUxmlXml,PCD_UPSTREAM} from '../../core/pcd/pcdApi.js';
import {build3DSimplifiedModelContract,validate3DSimplifiedModelContract} from '../model/3dSimplifiedModelContract.js';
import {authoredMechanicsHolds} from '../store/authoredMechanicsHold.js';
import {captureAnalysisInput} from '../store/analysisInputSnapshot.js';
import {loadCaseInput} from '../solvers/pcdLoadCases.js';
import {runInWorker,isCancelled} from './runInWorker.js';
import {ptsPrivateClearanceIssue} from '../../core/geometry/adapters/uxmlPtsClearance.js';
const finite=Number.isFinite, sorted=x=>Array.isArray(x)?x.map(sorted):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,sorted(x[k])])):x;
const same=(a,b)=>JSON.stringify(sorted(a))===JSON.stringify(sorted(b));
const keys=(x,k)=>Object.keys(x??{}).every(v=>k.includes(v));
const need=(ok,message)=>{if(!ok)throw Error(message);};
const hold=(status,message)=>({status,message,engineeringQualified:false,result:null});
const digest=async x=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(x))),v=>v.toString(16).padStart(2,'0')).join('');
const near=(a,b)=>finite(a)&&Math.abs(a-b)<=1e-7*Math.max(1,Math.abs(b));
const vec=(v,n)=>Array.isArray(v)&&v.length===n&&v.every(finite);
const pipeFields=['SIZE','MATERIAL','TEMPERATURE-1','INSTALLATION-TEMPERATURE','PRESSURE-1','EXTERNAL-PRESSURE','PRESSURE-AXIAL-BASIS','INSULATION-THICKNESS','INSULATION-DENSITY-KG-M3','FLUID-DENSITY-KG-M3','MATERIAL-DENSITY-KG-M3','PIPELINE-REFERENCE','SOURCE'];
const restRow={kind:'REST',frame:'GLOBAL',direction:'Z',unilateral:true,gap:0,stiffness:null,frictionCoefficient:0};
const guideRow={kind:'GUIDE',frame:'PIPE',direction:'LATERAL',unilateral:false,gap:null,stiffness:null};
const anchorRow={kind:'ANCHOR',frame:'GLOBAL',direction:null,unilateral:false,gap:null,stiffness:null};

export function preparePtsNativeGuideCases(state,options,settings=null){
 try{
  need(options?.confirmed===true&&keys(options,['confirmed','lateralG'])&&finite(options.lateralG)&&options.lateralG>0&&options.lateralG<=1,'Review source gravity and explicit signed lateral acceleration magnitude (0 < g ≤ 1).');
  const archive=state.archivedSourceSketch, doc=archive?.document, src=doc?.sourceModel, binding=state.sketcherInput??state.savedSketcherInput;
  need(state.verticalAxis==='Z'&&doc?.projectFrame?.upAxis==='Z'&&!state.sketcherOutOfDate&&archive?.scope==='FULL_MODEL'&&binding?.scope==='FULL_MODEL'&&doc.savedModelRevision===binding.revision&&src?.format==='uxml'&&typeof src.rawText==='string'&&src.rawText.length<=2e6&&!state.equipmentConfig?.connections?.length,'Current full, unrotated Z-up retained UXML archive and matching revision required.');
  const raw=prepareSourceImport('uxml',src.rawText,{verticalAxis:'Z'}),g=fromUxmlXml(src.rawText),records=raw.sourceModel.records;
  need(g.header?.axes?.source?.format==='PipeTools 3D Iso Draw'&&g.header.axes.stored?.up==='+Z'&&g.units?.length==='MM'&&same(raw.sourceModel.records,src.records)&&same(raw.sourceModel.sourceSupports,src.sourceSupports)&&same(raw.nodes,doc.nodes)&&same(raw.segments,doc.segments)&&!doc.sourceLossContract?.length,'Original generated source custody differs from saved geometry.');
  need(records.every(r=>['PIPE','SUPPORT'].includes(r.type))&&raw.segments.length>=1&&raw.segments.length<=1000,'Only a bounded original straight PIPE route with anchor and compound support.');
  const rs=records.filter(r=>r.type==='SUPPORT'),gr=rs.find(r=>r.raw?.rawAttributes?.['PIPETOOLS-SUPPORT-PRESET']==='REST_GUIDE'),ar=rs.find(r=>r!==gr);
  need(rs.length===2&&gr&&ar,'Exactly one anchor and one terminal REST_GUIDE required.');
  const checkHost=(r,kind)=>{
   const e=r.restraintEvidence, c=r.raw, support=g.supports.find(x=>x.componentId===r.id),a=g.anchors.find(x=>x.id===r.id+':a1'),h=support?.hostCandidates?.[0],m=g.segments.find(x=>x.id===h?.segmentId);
   need(/^SUP_N[0-9]+$/.test(r.id)&&c.confidence==='EXACT_SOURCE'&&!c.diagnostics?.length&&e?.contract===true&&e.declared&&!e.invalid&&!e.review?.length&&e.hostId&&r.entityIds?.length===1&&r.entityIds[0]===e.nodeId&&support?.id===r.id+':SUPPORT'&&support.supportKind===kind&&support.supportAnchorId===a?.id&&!support.diagnostics?.length&&a?.componentId===r.id&&a.role==='SUPPORT_POINT'&&a.meta?.isoEditorNodeId===r.id.slice(4)&&a.confidence==='EXACT_SOURCE'&&support.hostCandidates.length===1&&h.confidence==='EXPLICIT_ENGINEERING'&&h.distanceMm===0&&h.componentId===e.hostId&&m?.componentId===h.componentId&&m.type==='PIPE_AXIS','Missing exact generated support owner/host/station.');
   const ends=[m.startAnchorId,m.endAnchorId].map(id=>g.anchors.find(x=>x.id===id)?.point),xyz=p=>[p?.x,p?.y,p?.z],L=Math.hypot(...xyz(ends[1]).map((v,i)=>v-xyz(ends[0])[i]));
   need(L>0&&finite(h.stationMm)&&((near(h.stationMm,0)&&same(a.point,ends[0]))||(near(h.stationMm,L)&&same(a.point,ends[1])))&&same(xyz(a.point),raw.nodes[e.nodeId]?.pos),'Exact source endpoint station required.');
   return e;
  };
  const ae=checkHost(ar,'ANCHOR'),ge=checkHost(gr,'REST'),attrs=gr.raw.rawAttributes;
  need(same(ae.rows,[anchorRow])&&keys(ar.raw.rawAttributes,['SUPPORT-KIND','PIPELINE-REFERENCE'])&&ar.raw.rawAttributes['SUPPORT-KIND']==='ANCHOR'&&same(ge.rows,[restRow,guideRow])&&attrs['SUPPORT-KIND']==='REST'&&keys(attrs,['SUPPORT-KIND','PIPELINE-REFERENCE','PIPETOOLS-SUPPORT-PRESET','PIPETOOLS-SUPPORT-CLEARANCES']),'Original shared anchor and frictionless REST/GUIDE rows must be exact.');
  const c=JSON.parse(attrs['PIPETOOLS-SUPPORT-CLEARANCES']),r=c.clearances?.[0],q=c.clearances?.[1];
  need(keys(c,['clearances'])&&c.clearances.length===2&&same(r,{role:'rest',axis:'Z',neg:0,pos:'free'})&&same(q,{role:'guide',axis:'Y',neg:q?.neg,pos:q?.pos})&&finite(q.neg)&&finite(q.pos)&&q.neg>0&&q.pos>0,'Explicit positive independent lateral gaps and zero lower rest only.');
  const issue=ptsPrivateClearanceIssue(ge),allowed=[gr.id+': '+issue,gr.id+': declared friction has no matching reviewed native normal-contact law; source mechanics review required.'];
  const note='Support '+gr.id+': HOLD · '+issue+'.';
  need(issue&&same(raw.diagnostics,doc.sourceDiagnostics)&&raw.diagnostics.length===1&&raw.diagnostics[0].code==='UXML_SOURCE_NOTE'&&raw.diagnostics[0].message===note&&authoredMechanicsHolds(state).every(h=>allowed.includes(h))&&authoredMechanicsHolds(state).includes(allowed[0]),'Additional unresolved source HOLD or source diagnostics.');
  const snap=captureAnalysisInput(state,settings,state.analysisRevision??0),model=build3DSimplifiedModelContract(snap.input),anchor=ae.nodeId,tip=ge.nodeId;
  need(validate3DSimplifiedModelContract(model).status==='READY'&&same(Object.keys(raw.nodes).sort(),Object.keys(state.nodes).sort())&&raw.segments.length===model.segments.length&&model.supports.length===2,'Current native inputs must retain exact source members and restraints.');
  for(const [id,n] of Object.entries(raw.nodes)){
   const live=state.nodes[id],s=model.supports.find(v=>v.nodeId===id);
   need(same(n.pos,live.pos)&&live.type===n.type&&(live.supportType||live.type)===n.type&&same(n.meta,live.rawProperties?.sketcherSourceMeta)&&same(n.restraint??{},live.restraint??{})&&live.gap_mm===(n.gap_mm??null)&&live.frictionFactor==null&&live.spring_N_per_mm==null&&live.spring_preload_N==null&&!live.nozzle&&!live.massKg&&!live.support&&!live.loads&&!live.pointLoad&&!Object.keys(live.anchorSpringRates??{}).length&&!Object.values(live.anchorMovement??{}).some(Boolean)&&!Object.values(live.anchorMovements??{}).some(Boolean),'Changed source station, restraint, or added load: '+id);
   if(id===anchor||id===tip)need(s?.id===n.supportTag&&Object.entries(s.restraint).every(([k,v])=>v===(id===anchor||['y','z'].includes(k))),'Live native support no longer matches source axes.');
   else need(!s,'Unexpected additional native restraint.');
  }
  const x0=raw.nodes[anchor].pos,x1=raw.nodes[tip].pos,L=Math.abs(x1[0]-x0[0]);
  need(L>0&&Object.values(raw.nodes).every(n=>n.pos[1]===x0[1]&&n.pos[2]===x0[2]&&n.pos[0]>=Math.min(x0[0],x1[0])&&n.pos[0]<=Math.max(x0[0],x1[0])),'Only an exact straight X-axis route.');
  const incident=new Map(),lengths=[];let massKg=0;
  for(const m of raw.segments){
   const p=m.properties,w=p.sourceProcess,a=records.find(r=>r.id===p.sourceComponentUid)?.raw?.rawAttributes,live=model.segments.find(v=>v.id===m.id),d=live?.pipe;
   need(a&&keys(a,pipeFields)&&a.SOURCE==='pipetools-iso3d'&&w?.sourceWriter==='PIPETOOLS_ISO3D'&&w.sourceMaterial==='A106-B'&&w.temperatureInstall_C===20&&w.temperature_C===20&&w.pressure_MPa===0&&w.externalPressure_MPa===0&&w.pressureAxialBasis==='CLOSED_END_EXTENSION'&&finite(w.metalDensity_kg_m3)&&w.metalDensity_kg_m3>0&&finite(w.fluidDensity_kg_m3)&&w.fluidDensity_kg_m3>=0&&w.insulation_mm===0,'Only explicit A106-B isothermal 20°C, zero-pressure, uninsulated source members.');
   need(live?.type==='PIPE'&&!live.rigid&&!live.reducerOutlet&&!live.componentStiffness&&live.component.componentWeight_kg==null&&live.materialLengthBasis==='LIVE_PORT_CHORD'&&same(live.raw.rawProperties,p)&&live.startNode===m.startNode&&live.endNode===m.endNode&&d.od_mm===p.od_mm&&d.wall_mm===p.wall_mm&&d.material===p.material&&d.materialDensity_kg_m3===w.metalDensity_kg_m3&&live.contents.fluidDensity_kg_m3===w.fluidDensity_kg_m3&&live.insulation.thickness_mm===0&&same(live.sourceProcess,w),'Changed native physical member: '+m.id);
   const length=Math.abs(raw.nodes[m.endNode].pos[0]-raw.nodes[m.startNode].pos[0]);
   lengths.push(length);const D=d.od_mm,di=D-2*d.wall_mm;massKg+=Math.PI/4*length*1e-9*((D*D-di*di)*w.metalDensity_kg_m3+di*di*w.fluidDensity_kg_m3);
   for(const id of [m.startNode,m.endNode])incident.set(id,[...(incident.get(id)??[]),m]);
  }
  const seen=new Set([anchor]),queue=[anchor];
  for(let j=0;j<queue.length;j++)for(const m of incident.get(queue[j])??[]) for(const id of [m.startNode,m.endNode])if(!seen.has(id)){seen.add(id);queue.push(id);}
  need(seen.size===Object.keys(raw.nodes).length&&raw.segments.length===seen.size-1&&incident.get(anchor)?.length===1&&incident.get(tip)?.length===1&&incident.get(anchor)[0].properties.sourceComponentUid===ae.hostId&&incident.get(tip)[0].properties.sourceComponentUid===ge.hostId&&[...incident.values()].every(m=>m.length<=2)&&lengths.every(v=>v>0)&&near(lengths.reduce((a,b)=>a+b,0),L),'Disconnected, backtracking, or mismatched terminal hosts.');
  const faces=[{id:gr.id+':rest',axis:'z',sign:1,gapMm:0,frictionCoefficient:0},{id:gr.id+':guide-neg',axis:'y',sign:1,gapMm:q.neg,frictionCoefficient:0},{id:gr.id+':guide-pos',axis:'y',sign:-1,gapMm:q.pos,frictionCoefficient:0}];
  const input=loadCaseInput(model,{verticalAxis:'Z',params:{...state.params,installTemp_F:68},useMemberProcess:true,usePtsSourceGradeCurves:true,poisson:.3,elbows:'ARCS'});
  need(!input.processMissing.length&&!input.processBasisIssues.length&&input.find(tip)===tip&&input.contactSupports.size===1&&input.contactSupports.has(tip),'Native source physical basis unavailable.');
  // Release only the reviewed normal directions, never an unrelated support.
  const node=input.geometry.nodes.find(n=>n.id===tip);
  node.meta.sketcherSupport.restraint={...node.meta.sketcherSupport.restraint,y:false,z:false};
  input.baseSettings.nodeOverrides[tip]={contacts:faces};
  const cases=[...input.cases,...[-1,1].map(sign=>({id:sign<0?'OCC_NEG':'OCC_POS',kind:'OCCASIONAL',category:'OCCASIONAL',occasionalIncludesSustained:true,settings:{thermalStrain:0,accelerationMmS2:[0,sign*options.lateralG*9806.65,-9806.65]}}))];
  return {status:'READY',snapshot:snap,rawText:src.rawText,anchor,tip,faces,massKg,request:{geometry:input.geometry,baseSettings:input.baseSettings,cases,ranges:[]}};
 }catch(e){return hold('NOT_QUALIFIED',e.message);}
}

export async function runPtsNativeGuideCases({readState,readEngineeringSettings=()=>null,options,signal,workerFactory,run=runInWorker}){
 const state=readState(),frozen=structuredClone(options),p=preparePtsNativeGuideCases(state,frozen,readEngineeringSettings());if(p.status!=='READY')return p;
 try{
  const sourceSha256=await digest(p.rawText),inputSha256=await digest(JSON.stringify(sorted(p.request)));
  const result=await run('native-source-guide-cases',p.request,{signal,workerFactory});
  if(signal?.aborted)return hold('CANCELLED','Cancelled.');
  const now=readState(),again=preparePtsNativeGuideCases(now,frozen,readEngineeringSettings());
  if(again.status!=='READY'||!p.snapshot.matches(now,readEngineeringSettings())||now.analysisRevision!==state.analysisRevision||again.rawText!==p.rawText||!same(again.request,p.request))return hold('STALE','Source or current Calc changed.');
  if(result.inputSha256!==inputSha256||!same(result.engine,PCD_UPSTREAM))return hold('NOT_QUALIFIED','Native case worker receipt mismatch.');
  const out=[];
  for(const c of p.request.cases){
   const f=result.run?.results?.cases?.[c.id]?.frame,n=f?.results?.nodeResults,tip=n?.[p.tip],w=f?.results?.equilibriumWrench;
   if(f?.status!=='CALCULATED'||f.results.contactConverged!==true||!near(f.results.totalMassKg,p.massKg)||!near(f.results.freeResidualMax,0)||!vec(w?.forceResidualN,3)||Math.hypot(...w.forceResidualN)>1e-6||!vec(w?.momentResidualNmm,3)||Math.hypot(...w.momentResidualNmm)>.001||!same(Object.keys(n??{}).sort(),p.request.geometry.nodes.map(v=>v.id).sort())||Object.values(n).some(v=>!vec(v.reaction,6)||!vec(v.displacement,6))||tip.contacts?.length!==3)return hold('NOT_QUALIFIED','Native case did not close: '+c.id);
   const faces=p.faces.map(spec=>{
    const all=tip.contacts.filter(v=>v.id===spec.id),r=all[0],normal=['x','y','z'].map(v=>v===spec.axis?spec.sign:0);
    need(all.length===1&&same(r.normal,normal)&&['NORMAL','OPEN'].includes(r.mode)&&finite(r.normalReactionN)&&r.normalReactionN>=-1e-7&&finite(r.clearanceMm)&&r.clearanceMm>=-1e-7&&near(r.frictionLimitN,0)&&near(r.clearanceMm,spec.gapMm+normal.reduce((v,q,i)=>v+q*tip.displacement[i],0))&&near(r.clearanceMm*r.normalReactionN,0),'Face equilibrium/identity failed: '+spec.id);
    return {id:spec.id,normal,gapMm:spec.gapMm,mode:r.mode,clearanceMm:r.clearanceMm,normalReactionN:r.normalReactionN,signedForceN:normal.map(v=>v*r.normalReactionN)};
   });
   need(tip.reaction.slice(0,3).every((v,i)=>near(v,faces.reduce((sum,r)=>sum+r.signedForceN[i],0)))&&tip.reaction.slice(3).every(v=>near(v,0)),'Summed native face wrench is inconsistent.');
   out.push({id:c.id,frameStatus:f.status,caseStatus:result.run.results.cases[c.id].status,massKg:f.results.totalMassKg,nodes:Object.fromEntries(Object.entries(n).map(([id,v])=>[id,{displacement:v.displacement,reaction:v.reaction}])),faces});
  }
  return {status:'CALCULATED',engineeringQualified:false,authority:'SCOPED_NATIVE_PCD_CASE_DIAGNOSTIC_ONLY',result:{cases:out},receipt:{sourceSha256,inputSha256,engine:PCD_UPSTREAM,calc:p.snapshot.receipt,anchor:p.anchor,tip:p.tip,scope:'Exact source Z-up frictionless compound REST_GUIDE, gravity and signed lateral g only; code, ordinary solve and other methods held.'}};
 }catch(e){return hold(isCancelled(e)?'CANCELLED':'NOT_QUALIFIED',e.message);}
}
export async function runNativeGuideWorker(request){
 const {runPcdSolver}=await import('../../core/pcd/pcdApi.js');
 return {engine:PCD_UPSTREAM,inputSha256:await digest(JSON.stringify(sorted(request))),run:runPcdSolver('piping-load-cases',request)};
}

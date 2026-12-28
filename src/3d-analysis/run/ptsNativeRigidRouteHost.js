// Live source custody for the independently solved rigid case snapshot route.
import {prepareSourceImport} from '../../core/geometry/adapters/prepareSourceImport.js';
import {fromUxmlXml,PCD_UPSTREAM} from '../../core/pcd/pcdApi.js';
import {PTS_NATIVE_PROJECT_HOLD} from '../../core/geometry/adapters/uxmlPtsNativeProject.js';
import {authoredMechanicsHolds} from '../store/authoredMechanicsHold.js';
import {build3DSimplifiedModelContract} from '../model/3dSimplifiedModelContract.js';
import {captureAnalysisInput} from '../store/analysisInputSnapshot.js';
import {runInWorker,isCancelled} from './runInWorker.js';
import {compilePtsNativeNamedCases} from './ptsNativeNamedCaseInputs.js';
import {prepareNativeRigidNamedCases} from './ptsNativeRigidNamedCases.js';
import {PTS_ISO_UPSTREAM} from '../../core/ptsIso3d/ptsIso3dApi.js';
import {localSolidInputHash} from './ptsNativeLocalSolidReview.js';
import {validateRigidLocalResult} from './ptsNativeRigidLocalSolid.js';
import {recoverReviewedRigidRoot} from './ptsNativeRigidRootReview.js';
import {reviewedNativeSupport} from './ptsNativeReviewedSupports.js';
const sort=x=>Array.isArray(x)?x.map(sort):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,sort(x[k])])):x,same=(a,b)=>JSON.stringify(sort(a))===JSON.stringify(sort(b)),need=(ok,m)=>{if(!ok)throw Error(m);},hold=(status,message)=>({status,message,result:null,engineeringQualified:false});
const hash=async x=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(x))),v=>v.toString(16).padStart(2,'0')).join('');
const metaFields=['tOperate','tInstall','fluidDensityKgM3','insulationMm','insulationDensityKgM3','densityKgM3','massKgPerM','rigid','massKg','fluidVolumeMm3','insulationOdMm','massCenterFraction','massCenterOffsetMm','massOwnerId','sourceSegmentId','teePortRole','massScope'];
const rawFields=[...metaFields,'od_mm','wall_mm','pipe','internalMPa','externalMPa','axialBasis','sourceComponentId','teeSectionVerified'];
export function preparePtsNativeRigidRoute(state,options,settings=null){
 try{
  need(options?.confirmed===true&&Object.keys(options).every(k=>['confirmed','ownerReview','rootReview'].includes(k)),'Confirm reviewed rigid source case snapshots only.');
  const archive=state.archivedSourceSketch,doc=archive?.document,src=doc?.sourceModel,binding=state.sketcherInput??state.savedSketcherInput;
  need(state.verticalAxis==='Z'&&doc?.projectFrame?.upAxis==='Z'&&!state.sketcherOutOfDate&&archive?.scope==='FULL_MODEL'&&binding?.scope==='FULL_MODEL'&&binding.revision===doc.savedModelRevision&&src?.ptsNativeProject&&typeof src.rawText==='string'&&src.rawText.length<2e6&&!state.equipmentConfig?.connections?.length,'Current full native source archive required');
  const raw=prepareSourceImport('uxml',src.rawText),g=fromUxmlXml(src.rawText),original=g.adapter?.isoDocState;
  need(raw.sourceModel.ptsNativeProject&&same(raw.nodes,doc.nodes)&&same(raw.segments,doc.segments)&&same(raw.sourceModel.records,src.records)&&same(raw.sourceModel.sourceSupports,src.sourceSupports)&&same(raw.diagnostics,doc.sourceDiagnostics)&&!doc.sourceLossContract?.length&&!original?.branchReviews,'Changed or unsupported native source archive');
  const allowed=new Set([PTS_NATIVE_PROJECT_HOLD,...raw.segments.flatMap(s=>[s.id+': dimensional geometry only; verify fitting mechanics and source properties before analysis.',s.id+': reviewed geometry only; mechanical coverage not qualified.']),...raw.sourceModel.records.filter(r=>r.type==='SUPPORT').map(r=>r.id+': declared legacy restraint rows have no verified directional law; review the source.')]);
  const holds=authoredMechanicsHolds(state);need(holds.includes(PTS_NATIVE_PROJECT_HOLD)&&holds.every(x=>allowed.has(x)),'Additional source hold requires review');
  const snap=captureAnalysisInput(state,settings,state.analysisRevision??0),model=build3DSimplifiedModelContract(snap.input),geometry={unit:'mm',nodes:[],segments:[]};
  need(same(Object.keys(raw.nodes).sort(),Object.keys(state.nodes).sort())&&model.segments.length===raw.segments.length,'Changed live route');
  for(const [id,n] of Object.entries(raw.nodes)){
   const live=state.nodes[id],a=n.meta.ptsNativeAnchor,q=reviewedNativeSupport(a),s=model.supports.find(x=>x.nodeId===id);
   need(['ANCHOR','FREE'].includes(q.restraint)&&!q.contacts.length&&!q.meta.springs&&same(n.pos,live.pos)&&live.type===n.type&&(live.supportType||live.type)===n.type&&same(n.meta,live.rawProperties?.sketcherSourceMeta)&&same(n.restraint??{},live.restraint??{})&&live.gap_mm==null&&live.frictionFactor==null&&live.spring_N_per_mm==null&&live.spring_preload_N==null&&!live.nozzle&&!live.massKg&&!live.support&&!live.loads&&!live.pointLoad&&!Object.keys(live.anchorSpringRates??{}).length&&!Object.values(live.anchorMovement??{}).some(Boolean)&&!Object.values(live.anchorMovements??{}).some(Boolean),'Changed or unsupported source node '+id);
   need(n.supportType?s?.id===n.supportTag&&same(s.restraint,n.restraint):!s,'Changed source support '+id);
   geometry.nodes.push({id,x:live.pos[0],y:live.pos[1],z:live.pos[2],restraint:q.restraint});
  }
  const owners=new Set(),teeOwners=new Set();
  for(const s of raw.segments){
   const p=s.properties,a=p.ptsNativeMember,m=a.meta??{},live=model.segments.find(x=>x.id===s.id),d=live?.pipe,isBody=['VALVE','FLANGE','RIGID'].includes(a.type),tee=a.type==='TEE';
   need(Object.keys(m).every(k=>rawFields.includes(k))&&m.pipe?.od_mm===a.diameter&&m.pipe?.wall_mm===a.thickness&&(m.od_mm??a.diameter)===a.diameter&&(m.wall_mm??a.thickness)===a.thickness&&Object.keys(m.pipe).every(k=>['od_mm','wall_mm'].includes(k)),'Unsupported source owner fields '+s.id);
   if(isBody){need(typeof m.sourceComponentId==='string'&&m.sourceComponentId&&!owners.has(m.sourceComponentId)&&!teeOwners.has(m.sourceComponentId),'Shared or unknown rigid body owner '+s.id);owners.add(m.sourceComponentId);}
   else if(tee){need(m.teeSectionVerified===true&&m.sourceComponentId===m.massOwnerId&&typeof m.massOwnerId==='string'&&!owners.has(m.massOwnerId),'Invalid original physical tee owner '+s.id);teeOwners.add(m.massOwnerId);}
   else need(a.type==='PIPE'&&m.sourceComponentId==null,'Only original standalone pipe/body IDs');
   need(live?.type===p.type&&live.startNode===s.startNode&&live.endNode===s.endNode&&same(live.raw.rawProperties,p)&&d.od_mm===p.od_mm&&d.wall_mm===p.wall_mm&&d.material===p.material&&d.materialDensity_kg_m3===(m.densityKgM3??null)&&live.contents.fluidDensity_kg_m3===m.fluidDensityKgM3&&live.insulation.thickness_mm===m.insulationMm&&live.insulation.density_kg_m3===m.insulationDensityKgM3&&live.operating.designTemperature_C===(m.tOperate-32)*5/9&&live.operating.designPressure_barg===m.internalMPa*10&&!live.rigid&&!live.reducerOutlet&&!live.componentStiffness&&live.component.componentWeight_kg==null&&live.materialLengthBasis==='LIVE_PORT_CHORD','Changed live source physical input '+s.id);
   geometry.segments.push({id:s.id,type:a.type,startNodeId:s.startNode,endNodeId:s.endNode,diameter:a.diameter,thickness:a.thickness,material:a.material,meta:{...Object.fromEntries(Object.entries(m).filter(([k])=>metaFields.includes(k))),internalMPa:m.internalMPa,externalMPa:m.externalMPa,axialBasis:m.axialBasis,pressure:{internalMPa:m.internalMPa,externalMPa:m.externalMPa,axialBasis:m.axialBasis,axialBasisSource:'MEMBER'}}});
  }
  const profile=compilePtsNativeNamedCases(geometry,original.caseInputs??{},{reviewedStandaloneRigidMass:true});
  for(const s of geometry.segments)for(const k of ['internalMPa','externalMPa','axialBasis'])delete s.meta[k];
  const review=options.ownerReview;
  need(teeOwners.size?review&&Object.keys(review).every(k=>['sourceSha256','sharedOwnerReviews','caseSharedOwnerReviews'].includes(k))&&/^[a-f0-9]{64}$/.test(review.sourceSha256)&&Array.isArray(review.sharedOwnerReviews)&&review.caseSharedOwnerReviews&&typeof review.caseSharedOwnerReviews==='object':review==null,'Shared tee requires separate explicit baseline and achieved-case physical allocation review bound to this exact UXML.');
  const request={geometry,cases:profile.cases,ranges:profile.ranges,baseSettings:{caseResultSharing:false,elasticResidualTolerance:1e-6},...(review?{sharedOwnerReviews:review.sharedOwnerReviews,caseSharedOwnerReviews:review.caseSharedOwnerReviews}:{}),...(options.rootReview!==undefined?{rootReview:options.rootReview}:{})};
  prepareNativeRigidNamedCases(request);
  return {status:'READY',snapshot:snap,rawText:src.rawText,request,sharedReview:review??null,nodeCount:geometry.nodes.length,memberCount:geometry.segments.length};
 }catch(e){return hold('NOT_QUALIFIED',e.message);}
}
export async function runPtsNativeRigidRoute({readState,readEngineeringSettings=()=>null,options,signal,workerFactory,run=runInWorker}){
 const state=readState(),frozen=structuredClone(options),p=preparePtsNativeRigidRoute(state,frozen,readEngineeringSettings());if(p.status!=='READY')return p;
 try{
  const sourceSha256=await hash(p.rawText);need(!p.sharedReview||sourceSha256===p.sharedReview.sourceSha256,'Physical owner review SHA-256 does not bind this original source.');need(!p.request.rootReview||sourceSha256===p.request.rootReview.sourceSha256,'Root section review SHA-256 does not bind this original source.');const inputSha256=await hash(JSON.stringify(sort(p.request))),r=await run('native-explicit-rigid-named-cases',p.request,{signal,workerFactory});
  if(signal?.aborted)return hold('CANCELLED','Cancelled.');
  const now=readState(),again=preparePtsNativeRigidRoute(now,frozen,readEngineeringSettings());if(again.status!=='READY'||!p.snapshot.matches(now,readEngineeringSettings())||now.analysisRevision!==state.analysisRevision||again.rawText!==p.rawText||!same(again.request,p.request))return hold('STALE','Current source or native Calc changed.');
  need(r.inputSha256===inputSha256&&same(r.engine,PCD_UPSTREAM)&&r.status==='CALCULATED_CASE_SNAPSHOTS_SIGNED_RANGES_ONLY'&&r.engineeringQualified===false,'Native case receipt mismatch');
  const prepared=prepareNativeRigidNamedCases(p.request),bodyIds=prepared.bodyIds.slice().sort(),nodeIds=p.request.geometry.nodes.map(n=>n.id).sort(),memberIds=p.request.geometry.segments.filter(s=>!bodyIds.includes(s.id)).map(s=>s.id).sort(),keys=x=>Object.keys(x??{}).sort(),vec=(v,n)=>Array.isArray(v)&&v.length===n&&v.every(Number.isFinite);
  need(same(keys(r.cases),p.request.cases.map(c=>c.id).sort())&&same(keys(r.ranges),p.request.ranges.map(c=>c.id).sort()),'Missing case or signed range receipt');
  for(const c of Object.values(r.cases))need(Number.isFinite(c.knownMassKg)&&same(keys(c.bodies),bodyIds)&&same(keys(c.nodes),nodeIds)&&same(keys(c.members),memberIds)&&Object.values(c.nodes).every(n=>vec(n.reaction,6)&&vec(n.displacement,6))&&Object.values(c.members).every(v=>vec(v,12))&&Object.values(c.bodies).every(b=>[b.dryKg,b.fluidKg,b.insulationKg,b.totalKg].every(Number.isFinite)&&vec(b.centerMm,3)&&vec(b.forceAtRootN,3)&&vec(b.momentAtRootNmm,3)),'Incomplete native case result receipt');
  let localInput=null;
  for(const [id,c] of Object.entries(r.cases)){
   const q=p.request.rootReview;
   if(q?.caseId!==id){need(!c.rootWitness&&!c.rootScreen,'Unexpected root result');continue;}
   const compiled=prepared.compiled.find(x=>x.id===id),s=compiled.geometry.segments.find(x=>x.id===q.memberId),a=compiled.geometry.nodes.find(x=>x.id===s.startNodeId),b=compiled.geometry.nodes.find(x=>x.id===s.endNodeId),w=c.rootWitness,body=c.bodies[s.id];
   need(w?.startNodeId===a.id&&w.endNodeId===b.id&&same(w.startPointMm,[a.x,a.y,a.z])&&same(w.endPointMm,[b.x,b.y,b.z])&&same(w.pressure,s.meta.pressure)&&same(w.forceAtRootN,body.forceAtRootN)&&same(w.momentAtRootNmm,body.momentAtRootNmm)&&same(c.rootScreen,recoverReviewedRigidRoot(q,w)),'Root review receipt mismatch');
   if(q.profile){
    const g=p.request.baseSettings.accelerationMmS2??[0,0,-9806.65],expectedForce=g.map(v=>v*body.totalKg/1000),expectedCenter=[a.x,a.y,a.z].map((v,i)=>v+([b.x,b.y,b.z][i]-v)*s.meta.massCenterFraction+s.meta.massCenterOffsetMm[i]);
    need(w.mass&&same(w.mass.centerMm,body.centerMm)&&same(w.mass.centerMm,expectedCenter)&&w.mass.totalKg===body.totalKg&&vec(w.mass.force,3)&&w.mass.force.every((v,i)=>Math.abs(v-expectedForce[i])<=1e-7*Math.max(1,Math.abs(v))),'Native actual COG/weight mismatch');
    localInput={sourceSha256,nativeInputSha256:inputSha256,review:q,witness:w};
   }
  }
  for(const q of p.request.ranges){const r0=r.ranges[q.id];need(r0.from===q.from&&r0.to===q.to&&r0.status==='SIGNED_ENDPOINT_DIFFERENCES_ONLY'&&r0.codeRatio===null&&same(keys(r0.bodies),bodyIds)&&same(keys(r0.nodes),nodeIds)&&same(keys(r0.members),memberIds)&&Object.values(r0.members).every(v=>vec(v,12))&&Object.values(r0.nodes).every(n=>vec(n.reaction,6)&&vec(n.displacement,6))&&Object.values(r0.bodies).every(b=>vec(b.forceAtRootN,3)&&vec(b.momentAtRootNmm,3)),'Invalid signed range receipt');}
  if(p.request.rootReview?.profile){
   need(localInput,'Missing selected achieved rigid local input');const localHash=await localSolidInputHash(localInput),local=await run('native-pts-rigid-local-solid-screen',localInput,{signal,workerFactory});if(signal?.aborted)return hold('CANCELLED','Cancelled.');
   const latest=readState();if(latest.analysisRevision!==state.analysisRevision||!p.snapshot.matches(latest,readEngineeringSettings())||latest.archivedSourceSketch?.document?.sourceModel?.rawText!==p.rawText)return hold('STALE','Source or Calc changed during rigid local-solid review.');
   need(local?.inputSha256===localHash&&same(local.engine,PTS_ISO_UPSTREAM)&&local.engineeringQualified===false,'Rigid local solid worker identity mismatch');const basis=validateRigidLocalResult(localInput,local);
   const c=r.cases[p.request.rootReview.caseId],referenceMPa=Math.max(c.rootScreen.stressMPa,local.result.stressMPa),limit=p.request.rootReview.section.allowableMPa;
   c.rootLocalSolid={result:local.result,receipt:{sourceSha256,nativeInputSha256:inputSha256,localInputSha256:localHash,engine:local.engine,profile:p.request.rootReview.profile,centered:basis.centered,cogStationMm:basis.station,engineeringQualified:false},referenceMPa,ratio:limit===undefined?null:referenceMPa/limit};
  }
  return {status:r.status,engineeringQualified:false,result:{cases:r.cases,ranges:r.ranges},receipt:{scope:'Exact retained original reviewed rigid owner; case-specific physical mass, independent native static snapshots and signed endpoint differences only. Optional explicit annular root, supplied hotspot and rotational-profile reference screens only; no local body/code or ordinary Calc qualification.',...(p.sharedReview?{sharedReviewSha256:await hash(JSON.stringify(sort(p.sharedReview)))}:{}),...(p.request.rootReview?{rootReviewSha256:await hash(JSON.stringify(sort(p.request.rootReview)))}:{}),sourceSha256,inputSha256,engine:PCD_UPSTREAM,calc:p.snapshot.receipt}};
 }catch(e){return hold(isCancelled(e)?'CANCELLED':'NOT_QUALIFIED',e.message);}
}

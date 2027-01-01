// Explicit PTS-native source review. This deliberately does NOT release ordinary Calc HOLD,
// alter the original source, apply a material database fallback, or change the solver.
import {prepareSourceImport} from '../../core/geometry/adapters/prepareSourceImport.js';
import {PTS_NATIVE_PROJECT_HOLD} from '../../core/geometry/adapters/uxmlPtsNativeProject.js';
import {fromUxmlXml} from '../../core/pcd/pcdApi.js';
import {authoredMechanicsHolds} from '../store/authoredMechanicsHold.js';
import {captureAnalysisInput} from '../store/analysisInputSnapshot.js';
import {runInWorker,isCancelled} from './runInWorker.js';
import {PTS_ISO_INPUT_SCHEMA,PTS_ISO_RESULT_SCHEMA,PTS_ISO_UPSTREAM,ptsIsoDiagnosticInputSha,validatePtsIsoDiagnosticRequest} from '../../core/ptsIso3d/ptsIso3dApi.js';
import {REVIEWED_NATIVE_WEIGHT_SCHEMA,readReviewedNativeWeightProfile,validateReviewedNativeWeightInputs} from './ptsReviewedNativeWeightProfile.js';
const finite=Number.isFinite, plain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const sorted=x=>Array.isArray(x)?x.map(sorted):plain(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,sorted(x[k])])):x;
const stable=x=>JSON.stringify(sorted(x)),same=(a,b)=>stable(a)===stable(b);
const only=(x,keys)=>plain(x)&&Object.keys(x).every(k=>keys.includes(k));
const need=(ok,m)=>{if(!ok)throw Error(m);};
const hold=(status,message)=>({status,message,engineeringQualified:false,authority:'DIAGNOSTIC_ONLY_NO_ENGINEERING_RELEASE',result:null});
const hash=async t=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(t))),v=>v.toString(16).padStart(2,'0')).join('');
const dofs=['x','y','z','rx','ry','rz'];
const exactAnchor=n=>plain(n.restraint)&&Object.keys(n.restraint).length===6&&dofs.every(k=>n.restraint[k]===true);
const cleanFree=n=>Object.values(n.restraint??{}).every(v=>v===false);
const noExtraNodeLaw=n=>!n.support&&!n.nozzle&&n.massKg==null&&n.pointLoad==null&&n.loads==null&&n.spring_N_per_mm==null&&n.spring_preload_N==null&&n.gap_mm==null&&n.frictionFactor==null&&[n.anchorMovement,n.anchorMovements,n.anchorSpringRates].every(x=>x==null||Object.values(x).every(v=>v===0));
const noExtraMemberLaw=m=>m.componentWeight_kg==null&&m.componentLength_mm==null&&m.component==null&&m.reducerOutlet==null&&m.componentStiffness==null&&!m.rigid;
const allowedMemberMeta=['od_mm','pipe','wall_mm','schedule','nps','sectionBasis','catalogRowId','tOperate','tInstall','internalMPa','externalMPa','fluidDensityKgM3','insulationMm','insulationDensityKgM3','allowableMPa','coldAllowableMPa','hotAllowableMPa','caseAllowableSource','allowableBasis','materialBasis','densityKgM3','modulusMPa','poisson','axialBasis'];
const supportMetaKeys=['preset','tag','tangentAxis','supportCatalogId','supportLabel'];
const nodeKeys=['pos','type','label','support','frictionFactor','supportType','restraint','spring_N_per_mm','spring_preload_N','gap_mm','supportTag','rawProperties'];
const memberKeys=['id','startNode','endNode','compType','type','axis','length_in','length_mm','od_in','wt_in','dn_mm','nps','schedule','od_mm','wall_mm','material','materialDensity_kg_m3','ratingClass','designTemperature_C','designPressure_barg','fluidDensity_kg_m3','insulationThickness_mm','insulationDensity_kg_m3','componentWeight_kg','componentLength_mm','placementRatio','requestedPlacementRatio','actualPlacementRatio','placementWasClamped','minimumPipeStub_mm','componentStartDistance_mm','componentEndDistance_mm','splitParentSegmentId','splitRole','component','pipe','contents','insulation','operating','lineClass','propertySource','pipeSectionSource','masterDbRowId','masterDbVersion','masterDbProvenance','rawProperties','physicalMemberLength'];
const minus=(a,b)=>a.map((v,i)=>v-b[i]),norm=a=>Math.hypot(...a),dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const near=(a,b)=>finite(a)&&Math.abs(a-b)<=1e-8*Math.max(1,Math.abs(b));

function sourceWitness(s){
 const archive=s.archivedSourceSketch,doc=archive?.document,src=doc?.sourceModel,binding=s.sketcherInput??s.savedSketcherInput;
 need(!s.sketcherOutOfDate&&s.verticalAxis==='Z'&&doc?.projectFrame?.upAxis==='Z'&&doc.projectFrame.lengthUnit==='mm'&&archive.scope==='FULL_MODEL'&&binding?.scope==='FULL_MODEL'&&doc.savedModelRevision===binding.revision&&src?.format==='uxml'&&src.ptsNativeProject===true&&s.sourceArchiveRequired===true,'Current full Z-up PTS native UXML archive required; reopen source and resend.');
 need(!s.compatibility&&!s.equipmentConfig?.connections?.length&&!s.sourceImportSnapshot&&!src.appliedOrientation&&!src.coordinateReconciliation&&!src.bendRoundings&&!Object.keys(src.supportMapping?.decisions??{}).length&&!doc.sketchCaseProfile&&s.loadCases?.pressure?.value===0&&!s.loadCases?.occasional?.enabled&&!s.loadCases?.install&&!s.loadCases?.operating,'Unsupported orientation, equipment, source-law or working case changes; use original exact PTS geometry.');
 need(typeof src.rawText==='string'&&src.rawText.length>0&&src.rawText.length<=2e6,'Original source text missing or too large for this bounded review.');
 const raw=prepareSourceImport('uxml',src.rawText,{verticalAxis:'Z'}),g=fromUxmlXml(src.rawText.replace(/^\uFEFF/,'').replace(/^\s*<\?xml[^>]*\?>\s*/i,'').trim());
 need(raw.sourceModel.ptsNativeProject===true&&same(raw.nodes,doc.nodes)&&same(raw.segments,doc.segments)&&['sourceSegments','sourceSupports','records','links','topologyHints','sourceFrame'].every(k=>same(raw.sourceModel[k],src[k])),'Retained original source geometry, records or working values differ from re-parsed source.');
 const state=g.adapter?.isoDocState;
 need(only(g.adapter,['schema','importSessionId','idNamespace','datasetVersions','kind','isoDocState'])&&only(state,['schema','unit','nextNodeSeq','nextSegSeq','activeNodeId','selectedNodeId','selectedSegmentId','activeDefaults'])&&!g.lossContract?.length&&!g.diagnostics?.length&&!g.topologyHints?.length&&!g.rayEvidence?.length&&!g.mappings?.length&&!g.sources?.length,'Original source includes unrepresented case inputs, mapping, topology or diagnostics.');
 need(raw.diagnostics?.length===1&&raw.diagnostics[0].code==='PTS_NATIVE_PROJECT_GEOMETRY_ONLY'&&same(raw.diagnostics,doc.sourceDiagnostics)&&!doc.sourceLossContract?.length,'Original source includes unresolved diagnostics other than the native geometry-only notice.');
 const members=raw.segments;
 need(members.length>0&&members.length<=100&&Object.keys(raw.nodes).length===members.length+1&&members.every(m=>m.properties.type==='PIPE')&&g.components.length===members.length&&g.supports.length===1,'Review supports only one connected straight-pipe cantilever, one fixed anchor and no fittings/branches.');
 const su=g.supports[0],anchor=su.supportAnchorId,anchorRaw=raw.nodes[anchor],ar=anchorRaw?.meta?.ptsNativeAnchor;
 need(only(su,['id','componentId','supportAnchorId','supportKind','restraint','meta'])&&only(ar,['id','componentId','role','point','restraint','meta'])&&ar.role==='SUPPORT_POINT'&&su.restraint==='ANCHOR'&&su.supportKind==='ANCHOR'&&ar?.restraint==='ANCHOR'&&exactAnchor(anchorRaw)&&only(ar.meta,['isoSupport'])&&only(ar.meta.isoSupport,supportMetaKeys)&&ar.meta.isoSupport.preset==='ANCHOR'&&['X','Y','Z'].includes(ar.meta.isoSupport.tangentAxis)&&ar.meta.isoSupport.supportCatalogId==null&&only(su.meta,['nodeId','isoSupport'])&&only(su.meta.isoSupport,supportMetaKeys)&&same(su.meta.isoSupport,ar.meta.isoSupport)&&!su.contacts?.length&&!su.springs,'Exact native six-DOF anchor only; unknown support, contact, movement or spring refused.');
 need(Object.keys(s.nodes).length===Object.keys(raw.nodes).length&&s.segments.length===members.length,'Live model cardinality differs from original.');
 const nativeRows=raw.sourceModel.records.filter(r=>r.type==='SUPPORT');
 need(nativeRows.length===1&&nativeRows[0].id===su.componentId&&nativeRows[0].restraintEvidence.nodeId===anchor,'Source anchor custody is not exact.');
 const expectedHolds=new Set([PTS_NATIVE_PROJECT_HOLD,su.componentId+': declared legacy restraint rows have no verified directional law; review the source.',...members.flatMap(m=>[m.id+': dimensional geometry only; verify fitting mechanics and source properties before analysis.',m.id+': reviewed geometry only; mechanical coverage not qualified.'])]);
 need(authoredMechanicsHolds(s).every(x=>expectedHolds.has(x)),'Unrelated source custody or mechanical HOLD remains unresolved.');
 // Recheck raw-vs-live node metadata, position, actual six DOFs, and unsupported fields.
 for(const[id,n]of Object.entries(raw.nodes)){
  const live=s.nodes[id],aa=n.meta.ptsNativeAnchor;
  need(live&&only(live,nodeKeys)&&only(aa,['id','componentId','role','point','restraint','meta'])&&same(live.pos,n.pos)&&same(live.rawProperties,{sketcherSourceMeta:n.meta})&&live.type===n.type&&noExtraNodeLaw(live),id+': live station, source evidence or support/load differs.');
  need(id===anchor?live.supportType==='anchor'&&exactAnchor(live)&&live.supportTag===su.componentId:
   n.type==='free'&&aa.role==='CP'&&(!aa.restraint||aa.restraint==='FREE')&&only(aa.meta,[])&&(!live.supportType||live.supportType==='free')&&cleanFree(live)&&!live.supportTag,id+': unknown, changed or conflicting restraint.');
 }
 const seenSourceSegments=new Set(),rows=[],incident=new Map();
 for(const m of members){
  const p=m.properties,native=p.ptsNativeMember,meta=native?.meta,live=s.segments.find(x=>x.id===m.id),component=g.components.find(x=>x.id===m.id);
  need(only(native,['id','componentId','type','startAnchorId','endAnchorId','diameter','thickness','material','meta'])&&only(component,['id','type','normalizedType','normalized','diameter','thickness','material','derived','meta'])&&(!component.derived||only(component.derived,['dimensions'])&&only(component.derived.dimensions,['odMm','wallMm'])&&component.derived.dimensions.odMm===native.diameter&&component.derived.dimensions.wallMm===native.thickness)&&meta&&native.type==='PIPE'&&only(meta,allowedMemberMeta)&&(!meta.pipe||only(meta.pipe,['od_mm','wall_mm']))&&(!Object.hasOwn(meta,'od_mm')||meta.od_mm===native.diameter)&&(!meta.pipe||meta.pipe.od_mm===native.diameter&&meta.pipe.wall_mm===native.thickness)&&(!Object.hasOwn(meta,'wall_mm')||meta.wall_mm===native.thickness),'Unsupported member effect or conflicting section: '+m.id);
  need(finite(meta.tInstall)&&finite(meta.tOperate)&&meta.tInstall===meta.tOperate&&meta.tInstall>=-459.67&&meta.internalMPa===0&&meta.externalMPa===0&&meta.fluidDensityKgM3===0&&meta.insulationMm===0&&meta.insulationDensityKgM3===0&&(!Object.hasOwn(meta,'axialBasis')||['CLOSED_END_EXTENSION','OPEN_END','MEMBRANE_ONLY'].includes(meta.axialBasis)),m.id+': source must explicitly declare equal temperature, zero internal/external pressure, dry pipe and zero insulation.');
  const name=p.material;
  need(typeof name==='string'&&name.trim()===name&&name.length>0&&!['UNKNOWN','UNSPECIFIED'].includes(name.toUpperCase())&&native.material===name,'Missing/invalid source material identity.');
  const a=raw.nodes[m.startNode].pos,b=raw.nodes[m.endNode].pos,length=norm(minus(b,a));
  need(live&&only(live,memberKeys)&&live.startNode===m.startNode&&live.endNode===m.endNode&&live.type==='PIPE'&&live.compType==='PIPE'&&live.od_mm===p.od_mm&&live.wall_mm===p.wall_mm&&near(live.length_mm,length)&&near(live.length_in*25.4,length)&&near(live.od_in*25.4,p.od_mm)&&near(live.wt_in*25.4,p.wall_mm)&&live.material===name&&live.materialDensity_kg_m3===(p.materialDensity_kg_m3??null)&&live.fluidDensity_kg_m3===0&&live.insulationThickness_mm===0&&live.insulationDensity_kg_m3===0&&live.designPressure_barg===0&&near(live.designTemperature_C,(meta.tOperate-32)*5/9)&&same(live.rawProperties,p)&&same(live.operating,p.operating)&&live.pipe==null&&live.contents==null&&live.insulation==null&&live.physicalMemberLength?.basis==='LIVE_PORT_CHORD'&&near(live.physicalMemberLength.chordMm,length)&&near(live.physicalMemberLength.materialLengthMm,length)&&noExtraMemberLaw(live),m.id+': live member dimensions, orientation, process, material or raw evidence differ.');
  need(!seenSourceSegments.has(m.id),'Duplicate source member.');seenSourceSegments.add(m.id);
  for(const id of [m.startNode,m.endNode])incident.set(id,[...(incident.get(id)??[]),m]);
  rows.push({id:m.id,start:m.startNode,end:m.endNode,lengthMm:length,material:name,diameter:p.od_mm,wall:p.wall_mm,sourceProcess:{installationF:meta.tInstall,operatingF:meta.tOperate,internalMPa:meta.internalMPa,externalMPa:meta.externalMPa,fluidDensityKgM3:meta.fluidDensityKgM3,insulationMm:meta.insulationMm,insulationDensityKgM3:meta.insulationDensityKgM3,sourceDensityKgM3:meta.densityKgM3??null,sourceModulusMPa:meta.modulusMPa??null,sourcePoisson:meta.poisson??null}});
 }
 need(incident.get(anchor)?.length===1&&[...incident.values()].every(a=>a.length<=2)&&rows.every(r=>r.material===rows[0].material),'One material identity and a nonbranching terminal anchor required.');
 const first=incident.get(anchor)[0],base=raw.nodes[anchor].pos,next=first.startNode===anchor?first.endNode:first.startNode,axis=minus(raw.nodes[next].pos,base);
 const visited=new Set([anchor]);let last=anchor,total=0;
 while(true){
  const candidates=(incident.get(last)??[]).map(m=>m.startNode===last?m.endNode:m.startNode).filter(id=>!visited.has(id));
  if(!candidates.length)break;
  need(candidates.length===1,'Branched route.');
  const id=candidates[0],step=minus(raw.nodes[id].pos,raw.nodes[last].pos);
  need(dot(step,axis)>0&&norm(cross(step,axis))/norm(axis)<1e-6,'Non-collinear or backtracking source route.');
  total+=norm(step);visited.add(id);last=id;
 }
 need(visited.size===Object.keys(raw.nodes).length&&last!==anchor&&Math.abs(norm(minus(raw.nodes[last].pos,base))-total)<1e-6,'Disconnected, folded or nonstraight source route.');
 return {archive,rawText:src.rawText,nodes:raw.nodes,memberRows:rows,anchor,anchorSourceId:su.componentId,terminal:last,sourceMaterial:rows[0].material};
}

export function reviewablePtsNativeWeight(s){
 try{const w=sourceWitness(s);return {status:'READY',anchor:w.anchor,anchorSourceId:w.anchorSourceId,terminal:w.terminal,sourceMaterial:w.sourceMaterial,memberRows:w.memberRows};}
 catch(e){return hold('NOT_QUALIFIED',e.message);}
}
async function prepare(s,inputs,settings=null){
 need(validateReviewedNativeWeightInputs(inputs),'Explicit positive material density, E, gravity, material basis, valid Poisson ratio and all review confirmations required.');
 const w=sourceWitness(s);
 need(inputs.anchorId===w.anchor,'Reviewed anchor ID differs from exact original fixed station.');
 for(const r of w.memberRows){
  const p=r.sourceProcess;
  need((p.sourceDensityKgM3==null||p.sourceDensityKgM3===inputs.densityKgM3)&&(p.sourceModulusMPa==null||p.sourceModulusMPa===inputs.modulusMPa)&&(p.sourcePoisson==null||p.sourcePoisson===inputs.poisson),r.id+': reviewed material values conflict with explicit original source values.');
 }
 const sourceSha256=await hash(w.rawText),bindingSha256=await hash(stable({sourceSha256,nodes:w.nodes,memberRows:w.memberRows,anchor:w.anchor,anchorSourceId:w.anchorSourceId,terminal:w.terminal,inputs}));
 const profile={schema:REVIEWED_NATIVE_WEIGHT_SCHEMA,sourceSha256,bindingSha256,inputs:structuredClone(inputs)};
 const snapshot=captureAnalysisInput(s,settings,s.analysisRevision??0);
 const request={schema:PTS_ISO_INPUT_SCHEMA,methodId:'spatial-frame-3d',scope:{kind:'CALC_WEIGHT_SNAPSHOT',id:snapshot.receipt.fingerprint,fingerprint:snapshot.receipt.fingerprint,revision:s.analysisRevision??0,upAxis:'Z',sourceScope:'FULL_MODEL'},input:{geometry:{unit:'mm',nodes:Object.entries(w.nodes).map(([id,n])=>({id,x:n.pos[0],y:n.pos[1],z:n.pos[2],restraint:id===w.anchor?'ANCHOR':'FREE'})),segments:w.memberRows.map(r=>({id:r.id,startNodeId:r.start,endNodeId:r.end,type:'PIPE',diameter:r.diameter,thickness:r.wall,material:r.material,meta:{sourceComponentId:r.id,densityKgM3:inputs.densityKgM3,fluidDensityKgM3:0,insulationMm:0}}))},settings:{modulusMPa:inputs.modulusMPa,poisson:inputs.poisson,accelerationMmS2:[0,0,-inputs.gravityMmS2],thermalEnabled:false,thermalStrain:0,pressure:{internalMPa:0,externalMPa:0,axialBasis:'CLOSED_END_EXTENSION'},includeMovements:false,linearSolver:'auto'}}};
 const validation=validatePtsIsoDiagnosticRequest(request);need(validation.ok,validation.diagnostics[0]?.message);
 return {...w,request,profile,snapshot};
}
export async function prepareReviewedPtsNativeWeight(s,inputs,settings){
 try{const p=await prepare(s,inputs,settings);return {status:'READY',profile:p.profile,anchor:p.anchor,terminal:p.terminal,memberRows:p.memberRows};}
 catch(e){return hold('NOT_QUALIFIED',e.message);}
}
export async function runReviewedPtsNativeWeight({readState,readEngineeringSettings=()=>null,profile,signal,workerFactory,run=runInWorker}){
 try{
  const saved=readReviewedNativeWeightProfile(profile),s=readState(),p=await prepare(s,saved.inputs,readEngineeringSettings());
  need(same(p.profile,saved),'Reviewed source hash or geometry/input binding is stale; review the current source again.');
  if(signal?.aborted)return hold('CANCELLED','Cancelled.');
  const inputSha256=await ptsIsoDiagnosticInputSha(p.request),out=await run('pts-iso-solver-diagnostic',p.request,{workerFactory,signal});
  if(signal?.aborted)return hold('CANCELLED','Cancelled.');
  const live=readState(),again=await prepare(live,saved.inputs,readEngineeringSettings());
  if(live.analysisRevision!==s.analysisRevision||!p.snapshot.matches(live,readEngineeringSettings())||!same(again.profile,saved))return hold('STALE','Current Calc geometry, source or engineering inputs changed.');
  need(out.schema===PTS_ISO_RESULT_SCHEMA&&out.status==='CALCULATED'&&out.engineeringQualified===false&&out.receipt?.authority==='DIAGNOSTIC_ONLY_NO_ENGINEERING_RELEASE'&&out.receipt.inputSha256===inputSha256&&same(out.receipt.scope,p.request.scope)&&same(out.receipt.engine,PTS_ISO_UPSTREAM),'Worker receipt does not match exact reviewed physical inputs.');
  const frame=out.result?.results,base=p.nodes[p.anchor].pos,F=[0,0,0],M=[0,0,0];let mass=0;
  for(const r of p.memberRows){
   const kg=Math.PI/4*(r.diameter**2-(r.diameter-2*r.wall)**2)*r.lengthMm*saved.inputs.densityKgM3*1e-9;
   const a=p.nodes[r.start].pos,b=p.nodes[r.end].pos,offset=minus(a.map((v,i)=>(v+b[i])/2),base),force=[0,0,-kg*saved.inputs.gravityMmS2/1000],moment=cross(offset,force);
   mass+=kg;for(let i=0;i<3;i++){F[i]-=force[i];M[i]-=moment[i];}
  }
  const actual=frame?.nodeResults?.[p.anchor]?.reaction;
  need(near(frame?.totalMassKg,mass)&&Array.isArray(actual)&&actual.length===6&&actual.every((v,i)=>near(v,[...F,...M][i]))&&Object.keys(p.nodes).every(id=>frame.nodeResults?.[id]?.displacement?.length===6&&frame.nodeResults[id].displacement.every(finite))&&p.memberRows.every(r=>frame.elementResults?.[r.id]?.localEndForces?.length===12&&frame.elementResults[r.id].localEndForces.every(finite)),'Independent signed mass/wrench closure or displacement/member recovery failed.');
  return {...out,receipt:{...out.receipt,scopeBinding:'HOST_CHECKED_REVIEWED_PTS_NATIVE_GRAVITY'},sourceReview:{profile:saved,memberRows:p.memberRows,anchor:p.anchor,anchorSourceId:p.anchorSourceId,terminal:p.terminal,independentMassKg:mass,independentAnchorWrench:[...F,...M],engineeringQualified:false,basis:'REVIEWED_SOURCE_GRAVITY_ONLY'}};
 }catch(e){return hold(isCancelled(e)?'CANCELLED':'NOT_QUALIFIED',e.message);}
}

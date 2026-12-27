/** Host authority boundary for SM05. No source-based geometry reconstruction,
 * no edits, no result publication. Archive is checked exactly, independently of
 * the ordinary snapshot mechanism (which intentionally omits authored archives).
 */
import {authoredMechanicsHolds} from '../store/authoredMechanicsHold.js';
import {captureAnalysisInput,reviewFrameMismatch} from '../store/analysisInputSnapshot.js';
import {build3DSimplifiedModelContract} from '../model/3dSimplifiedModelContract.js';
import {validateArchivedSourceSketch} from '../../sketcher/adapters/nativeSketchFile.js';
import {PTS_ISO_INPUT_SCHEMA,PTS_ISO_UPSTREAM,PTS_ISO_UNITS} from '../../core/ptsIso3d/ptsIso3dApi.js';
import {PTS_PHYSICAL_ARC_TASK,PTS_PHYSICAL_ARC_RESULT,validatePtsPhysicalArc} from '../../core/ptsIso3d/ptsIsoPhysicalArc.js';
import {runInWorker,isCancelled} from './runInWorker.js';
const finite=Number.isFinite, axes=['x','y','z','rx','ry','rz'];
const vector=p=>Array.isArray(p)&&p.length===3&&p.every(finite);
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const sub=(a,b)=>a.map((v,i)=>v-b[i]), norm=a=>Math.hypot(...a);
const close=(a,b,tol)=>vector(a)&&vector(b)&&norm(sub(a,b))<=tol;
const sourceMarker=o=>Boolean(o&&(o.sourceComponentUid||o.sourceBranchId||o.sourceRecordId||o.sourceProcess||o.uxmlSupportRecords?.length||o.sourceSupportEvidence?.length));
const held=(status,message)=>({schema:PTS_PHYSICAL_ARC_RESULT,status,engineeringQualified:false,receipt:null,physical:null,diagnostics:(Array.isArray(message)?message:[message]).map(message=>({code:'SM05_CALC_'+status,severity:'ERROR',message}))});
const archiveText=s=>JSON.stringify(s.archivedSourceSketch??null);
const canonical=x=>Array.isArray(x)?x.map(canonical):x!==null&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
async function digest(text){const a=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));return [...new Uint8Array(a)].map(v=>v.toString(16).padStart(2,'0')).join('');}
export function reviewNativeArcCalc(state){
 const holds=authoredMechanicsHolds(state);
 if(state.sketcherOutOfDate||reviewFrameMismatch(state)||state.importPreview||state.compatibility?.mode==='preview')
  holds.push('Current Calc model or reviewed orientation is stale; finish review and resend.');
 const archive=state.archivedSourceSketch,doc=archive?.document,upstream=state.sketcherInput??state.savedSketcherInput;
 if(state.sourceArchiveRequired||state.sourceCustodyWitness||state.sourceOrientationReceipt||doc?.sourceModel!==null||
   Object.values(state.nodes??{}).some(n=>sourceMarker(n)||sourceMarker(n.meta)||sourceMarker(n.rawProperties?.sketcherSourceMeta))||
   (state.segments??[]).some(m=>sourceMarker(m)||sourceMarker(m.rawProperties)))
  holds.push('Only source-independent authored geometry is eligible; imported WT01/ASIM and any source-bearing model are withheld.');
 try{validateArchivedSourceSketch(doc);}catch(e){holds.push('Retained editable native archive required: '+e.message);}
 if(archive?.scope!=='FULL_MODEL'||upstream?.scope!=='FULL_MODEL'||upstream?.revision!==doc?.savedModelRevision||state.verticalAxis!==doc?.projectFrame?.upAxis)
  holds.push('Exact current full-model archive, revision and up-axis witness required; resend from Sketcher.');
 if(doc?.sourceLossContract?.length||doc?.sourceDiagnostics?.some(d=>/HOLD|ERROR|FATAL/i.test(d.severity??'')||/HOLD/i.test(d.code??'')))holds.push('Archived source/exchange diagnostics unresolved.');
 if(holds.length)return {failure:held('NOT_QUALIFIED',holds)};
 const live=state.segments??[],raw=doc.segments;
 if(live.length!==1||raw.length!==1||Object.keys(state.nodes??{}).length!==2||Object.keys(doc.nodes).length!==2)
  return {failure:held('NOT_QUALIFIED','Single explicitly authored circular elbow with two ports only; reducers, tees, rigids and arbitrary networks withheld.')};
 const a=raw[0],l=live[0],p=a.properties??{},arc=p.editedElbowArc??p.sourceElbowArc;
 if(a.id!==l.id||a.startNode!==l.startNode||a.endNode!==l.endNode||!['ELBOW','BEND'].includes(String(p.type??a.type).toUpperCase())||
   !['ELBOW','BEND'].includes(l.compType??l.type)||l.rigid||p.calc3dRigid||p.componentMechanicsReview||
   sourceMarker(a)||sourceMarker(p)||Object.values(doc.nodes).some(n=>sourceMarker(n)||sourceMarker(n.meta))||
   !arc||arc.basis!=='CATALOGUE_CENTER_TO_END'||!same(arc,l.rawProperties?.editedElbowArc??l.rawProperties?.sourceElbowArc))
  return {failure:held('NOT_QUALIFIED','Explicit source-independent catalogue circular pose and exact matching live physical member ID/ports are required; corner-node or chord-only elbows cannot be reconstructed.')};
 const x=doc.nodes[a.startNode]?.pos,y=doc.nodes[a.endNode]?.pos,ax=state.nodes[a.startNode]?.pos,ay=state.nodes[a.endNode]?.pos;
 if(!same(ax,x)||!same(ay,y)||!same(arc.arrival,x)||!same(arc.departure,y)||!vector(arc.center)||!finite(arc.radius)||arc.radius<=0||
   !finite(arc.sweep)||Math.abs(arc.sweep-Math.PI/2)>1e-8)
  return {failure:held('NOT_QUALIFIED','Exact authored port coordinates and explicit 90° circular pose required. Changed/translated ports require resend.')};
 const u=sub(x,arc.center),v=sub(y,arc.center),n=cross(u,v),N=norm(n),tol=Math.max(1e-6,arc.radius*1e-8);
 if(!(N>0)||Math.abs(norm(u)-arc.radius)>tol||Math.abs(norm(v)-arc.radius)>tol||
   Math.abs(u.reduce((t,z,i)=>t+z*v[i],0))>tol*arc.radius||!close(arc.start,u.map(z=>z/arc.radius),1e-8)||!close(arc.end,v.map(z=>z/arc.radius),1e-8))
  return {failure:held('NOT_QUALIFIED','Archived radius, center, radial vectors and physical ports are inconsistent.')};
 const model=build3DSimplifiedModelContract(state),m=model.segments[0],s=model.supports;
 const archiveAnchor=doc.nodes[a.startNode],archiveFree=doc.nodes[a.endNode];
 if(archiveAnchor.supportType!=='anchor'||!axes.every(k=>archiveAnchor.restraint?.[k]===true)||
    !['free',''].includes(archiveFree.supportType??'')||Object.values(archiveFree.restraint??{}).some(Boolean)||
    s.length!==1||s[0].nodeId!==a.startNode||s[0].type!=='anchor'||!axes.every(k=>s[0].restraint[k]===true)||
    Object.keys(s[0].anchorSpringRates??{}).length||s[0].spring_N_per_mm!=null||s[0].spring_preload_N!=null||s[0].gap_mm>0||s[0].frictionFactor>0)
  return {failure:held('NOT_QUALIFIED','Explicit archived and live rigid fixed start anchor / free end required, without spring, preload, gap or friction.')};
 const pipe=m.pipe,ins=m.insulation,rho=m.contents?.fluidDensity_kg_m3;
 if(m.rigid||m.componentStiffness||m.reducerOutlet||m.component.weightIncludesBody||(m.component.componentWeight_kg??0)!==0||
    (p.componentWeight_kg??p.component?.componentWeight_kg??0)!==0||m.materialLengthBasis!=='LIVE_SOURCE_BEND_ARC'||
    !finite(pipe.od_mm)||pipe.od_mm!==arc.od||!finite(pipe.wall_mm)||!finite(pipe.materialDensity_kg_m3)||
    !finite(rho)||!finite(ins.thickness_mm)||(ins.thickness_mm>0&&!finite(ins.density_kg_m3)))
  return {failure:held('NOT_QUALIFIED','Reviewed explicit current annulus and mass inputs required; catalog/owner body mass, component stiffness and chord-only material basis are withheld.')};
 return {member:m,arc,normal:n.map(z=>z/N),start:x,end:y,archiveRevision:doc.savedModelRevision};
}
export async function runPtsCalcNativeArc({readState,readEngineeringSettings=()=>null,options,signal,workerFactory,run=runInWorker}){
 const state=readState(),settings=readEngineeringSettings();
 const reviewed=reviewNativeArcCalc(state);if(reviewed.failure)return reviewed.failure;
 const pre=structuredClone(reviewed);
 if(options?.reviewed!==true)return held('NOT_QUALIFIED','Explicit owner review of geometry, factor method, pressure basis, geometric mass and signed wrench is required.');
 const {member:m,arc,normal,start,end}=pre,archive=archiveText(state),snap=captureAnalysisInput(state,settings,state.analysisRevision??0);
 const optionKeys=['reviewed','modulusMPa','poisson','pressureInternalMPa','pressureExternalMPa','pressureBasis','pressureCorrection','accelerationMmS2','wrench'];
 if(Object.keys(options).some(k=>!optionKeys.includes(k))||!Array.isArray(options.wrench)||options.wrench.length!==6||!options.wrench.every(finite)||!vector(options.accelerationMmS2))return held('NOT_QUALIFIED','Exact reviewed finite pressure, material, acceleration and signed six-wrench options required.');
 const frozenOptions=structuredClone(options),hash=await digest(archive);
 const {modulusMPa,poisson,pressureInternalMPa,pressureExternalMPa,pressureBasis,pressureCorrection,accelerationMmS2,wrench}=frozenOptions;
 // Inner diagnostic scope remains independent: not a native Calc publication authority.
 const scope={kind:'INDEPENDENT_DIAGNOSTIC',id:'SM05-'+hash+'-'+snap.receipt.fingerprint};
 const request={schema:PTS_ISO_INPUT_SCHEMA,methodId:'spatial-frame-3d',scope,input:{geometry:{unit:'mm',nodes:[{id:m.startNode,x:start[0],y:start[1],z:start[2],restraint:'ANCHOR'},{id:m.endNode,x:end[0],y:end[1],z:end[2],restraint:'FREE'}],segments:[{id:m.id,startNodeId:m.startNode,endNodeId:m.endNode,type:m.type,diameter:m.pipe.od_mm,thickness:m.pipe.wall_mm,material:m.pipe.material,meta:{modulusMPa,poisson,explicitModulusOverride:true,densityKgM3:m.pipe.materialDensity_kg_m3,fluidDensityKgM3:m.contents.fluidDensity_kg_m3,insulationMm:m.insulation.thickness_mm,...(m.insulation.thickness_mm>0?{insulationDensityKgM3:m.insulation.density_kg_m3}:{}),arc:{centerMm:arc.center,normal,sweepRad:arc.sweep},bendRadiusMm:arc.radius,bendFactorMethod:'B31J2017_WELDING_90',bendPressureCorrection:pressureCorrection,bendFlexibilityOption:'STANDARD_165'}}]},settings:{accelerationMmS2,thermalEnabled:false,arcFormulation:'native',pressure:{internalMPa:pressureInternalMPa,externalMPa:pressureExternalMPa,axialBasis:pressureBasis},nodeOverrides:{[m.endNode]:{loads:Object.fromEntries(axes.map((k,i)=>[k,wrench?.[i]]))}}}}};
 const checked=validatePtsPhysicalArc(request);if(!checked.ok)return held('NOT_QUALIFIED',checked.diagnostics.map(d=>d.message));
 try{
  if(signal?.aborted)return held('CANCELLED','Diagnostic cancelled.');
  const expectedHash=await digest(JSON.stringify(canonical(request)));
  const result=await run(PTS_PHYSICAL_ARC_TASK,request,{signal,workerFactory});
  if(signal?.aborted)return held('CANCELLED','Diagnostic cancelled.');
  const current=readState();
  if(!snap.matches(current,readEngineeringSettings())||state.analysisRevision!==current.analysisRevision||archive!==archiveText(current)||reviewNativeArcCalc(current).failure)
   return held('STALE','Calc inputs, full editable archive or authority changed; run again.');
  if(result.status!=='CALCULATED')return result;
  if(result.schema!==PTS_PHYSICAL_ARC_RESULT||result.receipt?.scope?.id!==scope.id||result.receipt?.inputSha256!==expectedHash||result.receipt?.engine?.commit!==PTS_ISO_UPSTREAM.commit||result.physical?.memberId!==m.id||result.engineeringQualified!==false)return held('NOT_QUALIFIED','Worker diagnostic receipt does not bind the exact reviewed request.');
  if(signal?.aborted||!snap.matches(readState(),readEngineeringSettings())||archive!==archiveText(readState()))return held(signal?.aborted?'CANCELLED':'STALE','Reviewed inputs changed before receipt verification finished.');
  return {...result,receipt:{...result.receipt,scopeBinding:'HOST_CHECKED_AUTHORED_NATIVE_ARC',archiveSha256:hash,archiveRevision:pre.archiveRevision,calcFingerprint:snap.receipt.fingerprint,calcRevision:snap.receipt.revision,sourceScope:'FULL_MODEL',memberId:m.id,portIds:[m.startNode,m.endNode],portCoordinatesMm:[start,end],engine:PTS_ISO_UPSTREAM,units:PTS_ISO_UNITS}};
 }catch(error){return held(isCancelled(error)?'CANCELLED':'UNDEFINED',String(error?.message??error));}
}

/** Actual Calc host for two proven source-independent archive families.
 * Other physical component benchmark families remain independent only:
 * Sketcher does not yet author/project approved reducer outlet annulus or
 * explicit rigid owner COG/mechanics contracts.
 */
import {authoredMechanicsHolds} from '../store/authoredMechanicsHold.js';
import {captureAnalysisInput,reviewFrameMismatch} from '../store/analysisInputSnapshot.js';
import {build3DSimplifiedModelContract} from '../model/3dSimplifiedModelContract.js';
import {validateArchivedSourceSketch} from '../../sketcher/adapters/nativeSketchFile.js';
import {PTS_ISO_UPSTREAM} from '../../core/ptsIso3d/ptsIso3dApi.js';
import {PTS_PHYSICAL_COMPONENT_TASK,PTS_PHYSICAL_COMPONENT_INPUT,validatePtsPhysicalComponents} from '../../core/ptsIso3d/ptsPhysicalComponents.js';
import {runInWorker,isCancelled} from './runInWorker.js';
export const PTS_CALC_PHYSICAL_FAMILIES=Object.freeze(['STRAIGHT_TERMINAL_PRESSURE','CONNECTED_TEE_LEGS']);
const RESULT='sa-pts-physical-components-result/v1',axes=['x','y','z','rx','ry','rz'];
const finite=Number.isFinite,vec=(v,n)=>Array.isArray(v)&&v.length===n&&v.every(finite),same=(a,b)=>JSON.stringify(a)===JSON.stringify(b),archiveText=s=>JSON.stringify(s.archivedSourceSketch??null);
const canonical=x=>Array.isArray(x)?x.map(canonical):x!==null&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
async function hash(text){const a=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));return [...new Uint8Array(a)].map(v=>v.toString(16).padStart(2,'0')).join('');}
const hold=(status,message)=>({schema:RESULT,status,engineeringQualified:false,receipt:null,physical:null,diagnostics:(Array.isArray(message)?message:[message]).map(message=>({code:'SM05_COMPONENT_HOST_'+status,severity:'ERROR',message}))});
const sourceMarker=o=>Boolean(o&&(o.sourceComponentUid||o.sourceBranchId||o.sourceRecordId||o.sourceProcess||o.uxmlSupportRecords?.length||o.sourceSupportEvidence?.length));
const exactNum=(values,expected)=>finite(expected)&&values.filter(v=>v!==undefined&&v!==null).length>0&&values.filter(v=>v!==undefined&&v!==null).every(v=>finite(v)&&v===expected);
const exactText=(values,expected)=>typeof expected==='string'&&expected.trim().length>0&&values.filter(v=>v!==undefined&&v!==null&&v!=='').length>0&&values.filter(v=>v!==undefined&&v!==null&&v!=='').every(v=>v===expected);
export function reviewPtsPhysicalComponentsCalc(state,family){
 const notes=authoredMechanicsHolds(state),archive=state.archivedSourceSketch,doc=archive?.document,upstream=state.sketcherInput??state.savedSketcherInput;
 if(state.sketcherOutOfDate||reviewFrameMismatch(state)||state.importPreview||state.compatibility?.mode==='preview')notes.push('Current Calc model or orientation is stale; complete review and resend.');
 if(state.sourceArchiveRequired||state.sourceCustodyWitness||state.sourceOrientationReceipt||doc?.sourceModel!==null||
   Object.values(state.nodes??{}).some(n=>sourceMarker(n)||sourceMarker(n.meta)||sourceMarker(n.rawProperties?.sketcherSourceMeta))||
   (state.segments??[]).some(m=>sourceMarker(m)||sourceMarker(m.rawProperties)))notes.push('Only full source-independent authored geometry is eligible; WT01, ASIM and every imported-source model are held.');
 try{validateArchivedSourceSketch(doc);}catch(e){notes.push('Retained editable native archive required: '+e.message);}
 if(archive?.scope!=='FULL_MODEL'||upstream?.scope!=='FULL_MODEL'||upstream?.revision!==doc?.savedModelRevision||state.verticalAxis!==doc?.projectFrame?.upAxis)notes.push('Exact current full-model archive, revision and up-axis witness required.');
 if(doc?.sourceLossContract?.length||doc?.sourceDiagnostics?.some(d=>/HOLD|ERROR|FATAL/i.test(d.severity??'')||/HOLD/i.test(d.code??'')))notes.push('Archived source/exchange diagnostics unresolved.');
 if(notes.length)return {failure:hold('NOT_QUALIFIED',notes)};
 if(!PTS_CALC_PHYSICAL_FAMILIES.includes(family))return {failure:hold('NOT_QUALIFIED',family==='CONCENTRIC_REDUCER'?'Sketcher-to-Calc currently lacks proven explicit archived and live outlet annulus/centerline reducer authority. Independent reducer references only.':family==='RIGID_OWNER_MASS_CHAIN'?'Authored catalogue valve/flange weight and port dimensions do not establish explicit rigid owner COG or rigid mechanics authority; custom rigid geometry is unqualified. Independent eccentric owner references only.':'Unsupported Calc physical family.')};
 const expected=family==='STRAIGHT_TERMINAL_PRESSURE'?{members:1,nodes:2}:{members:3,nodes:4};
 const raw=doc.segments,live=state.segments??[],rawNodes=doc.nodes,liveNodes=state.nodes??{};
 if(raw.length!==expected.members||live.length!==expected.members||Object.keys(rawNodes).length!==expected.nodes||Object.keys(liveNodes).length!==expected.nodes||raw.some(m=>sourceMarker(m)||sourceMarker(m.properties))||Object.values(rawNodes).some(n=>sourceMarker(n)||sourceMarker(n.meta)||n.meta?.catalogueTeeGroup))return {failure:hold('NOT_QUALIFIED','Exact single straight pipe or three integral PIPE legs only. Catalogue tee group mass, rigid body or unsupported fitting is not inferred.')};
 const model=build3DSimplifiedModelContract(state),support=model.supports;
 const anchors=Object.entries(rawNodes).filter(([,n])=>n.supportType==='anchor'&&axes.every(k=>n.restraint?.[k]===true));
 if(anchors.length!==1||support.length!==1||support[0].nodeId!==anchors[0][0]||support[0].type!=='anchor'||!axes.every(k=>support[0].restraint[k]===true)||Object.keys(support[0].anchorSpringRates??{}).length||support[0].gap_mm>0||support[0].frictionFactor>0||support[0].spring_N_per_mm!=null||support[0].spring_preload_N!=null)return {failure:hold('NOT_QUALIFIED','Exactly one explicit archived/live fixed anchor, without spring, gap, preload or friction, required.')};
 const anchor=anchors[0][0],nodes=[];
 for(const [id,n] of Object.entries(rawNodes)){
  if(!Object.hasOwn(liveNodes,id)||!vec(n.pos,3)||!same(n.pos,liveNodes[id].pos)||(id!==anchor&&(!['free',''].includes(n.supportType??'')||Object.values(n.restraint??{}).some(Boolean))))return {failure:hold('NOT_QUALIFIED','Exact archived/live node IDs, coordinates and anchor/free law required.')};
  nodes.push({id,x:n.pos[0],y:n.pos[1],z:n.pos[2],restraint:id===anchor?'ANCHOR':'FREE'});
 }
 const segments=[];
 for(const m of raw){
  const l=live.find(x=>x.id===m.id),s=model.segments.find(x=>x.id===m.id),p=m.properties??{},pipe=s?.pipe,ins=s?.insulation,contents=s?.contents;
  if(!l||!s||m.startNode!==l.startNode||m.endNode!==l.endNode||String(p.type??m.type).toUpperCase()!=='PIPE'||s.type!=='PIPE'||l.rigid||s.rigid||s.reducerOutlet||s.componentStiffness||s.materialLengthBasis!=='LIVE_PORT_CHORD'||p.componentMechanicsReview||p.sourceElbowArc||p.editedElbowArc||p.catalogueGroupId||p.component?.weightIncludesBody||s.component?.weightIncludesBody||(p.componentWeight_kg??p.component?.componentWeight_kg??0)!==0||(s.component?.componentWeight_kg??0)!==0||p.massKg!=null||p.massKgPerM!=null||p.massScope!=null||p.massCenterOffsetMm!=null||p.massOwnerId!=null||p.component?.massKg!=null||p.componentStiffness!=null||p.calc3dRigid===true)return {failure:hold('NOT_QUALIFIED',m.id+': only exact archived/live straight PIPE leg allowed, without unsupported owner mass or fitting.')};
  if(!exactNum([p.pipe?.od_mm,p.od_mm],pipe.od_mm)||!exactNum([p.pipe?.wall_mm,p.wall_mm],pipe.wall_mm)||!exactText([p.pipe?.material,p.material],pipe.material)||!exactNum([p.pipe?.materialDensity_kg_m3,p.materialDensity_kg_m3],pipe.materialDensity_kg_m3)||!exactNum([p.contents?.fluidDensity_kg_m3,p.fluidDensity_kg_m3],contents.fluidDensity_kg_m3)||!exactNum([p.insulation?.thickness_mm,p.insulationThickness_mm],ins.thickness_mm)||(ins.thickness_mm>0&&!exactNum([p.insulation?.density_kg_m3,p.insulationDensity_kg_m3],ins.density_kg_m3)))return {failure:hold('NOT_QUALIFIED',m.id+': exact archive/live OD, wall, material, dry/fluid/insulation density basis required; no defaults or edited mismatch.')};
  segments.push({id:m.id,startNodeId:m.startNode,endNodeId:m.endNode,type:'PIPE',diameter:pipe.od_mm,thickness:pipe.wall_mm,material:pipe.material,meta:{densityKgM3:pipe.materialDensity_kg_m3,fluidDensityKgM3:contents.fluidDensity_kg_m3,insulationMm:ins.thickness_mm,...(ins.thickness_mm>0?{insulationDensityKgM3:ins.density_kg_m3}:{})}});
 }
 return {geometry:{unit:'mm',nodes,segments},archiveRevision:doc.savedModelRevision,anchor};
}
export async function runPtsCalcPhysicalComponents({readState,readEngineeringSettings=()=>null,options,signal,workerFactory,run=runInWorker}){
 const initial=readState(),settings=readEngineeringSettings(),review=reviewPtsPhysicalComponentsCalc(initial,options?.family);if(review.failure)return review.failure;
 if(options?.reviewed!==true)return hold('NOT_QUALIFIED','Explicit review of the authored archive, masses, physical geometry and signed loads/pressure action required.');
 const o=structuredClone(options),input=structuredClone(review.geometry),snapshot=captureAnalysisInput(initial,settings,initial.analysisRevision??0),archive=archiveText(initial);
 const isPressure=o.family==='STRAIGHT_TERMINAL_PRESSURE',allowed=['family','reviewed','modulusMPa','poisson','tipNodeId',...(isPressure?['internalMPa','externalMPa','surfaceId','actionId']:['accelerationMmS2','wrench'])];
 if(Object.keys(o).some(k=>!allowed.includes(k))||!finite(o.modulusMPa)||!finite(o.poisson)||typeof o.tipNodeId!=='string'||(!isPressure&&(!vec(o.accelerationMmS2,3)||!vec(o.wrench,6))))return hold('NOT_QUALIFIED','Exact explicit reviewed signed case fields required.');
 for(const m of input.segments)Object.assign(m.meta,{modulusMPa:o.modulusMPa,poisson:o.poisson,explicitModulusOverride:true});
 const archiveSha256=await hash(archive),scope={kind:'INDEPENDENT_DIAGNOSTIC',id:'SM05-'+archiveSha256+'-'+snapshot.receipt.fingerprint};
 const request={schema:PTS_PHYSICAL_COMPONENT_INPUT,family:o.family,scope,geometry:input,case:{accelerationMmS2:isPressure?[0,0,0]:o.accelerationMmS2,nodeOverrides:{[o.tipNodeId]:{loads:Object.fromEntries(axes.map((k,i)=>[k,isPressure?0:o.wrench[i]]))}},pressure:isPressure?{basis:'FRAME_OWNED_CLOSED_END',internalMPa:o.internalMPa,externalMPa:o.externalMPa,surfaceId:o.surfaceId,actionId:o.actionId,segmentId:input.segments[0].id,end:'END'}:{basis:'NONE',internalMPa:0,externalMPa:0}}};
 const validation=validatePtsPhysicalComponents(request);if(!validation.ok)return hold('NOT_QUALIFIED',validation.diagnostics.map(x=>x.message));
 const requestHash=await hash(JSON.stringify(canonical(request)));
 const stillCurrent=()=>{const live=readState();return initial.analysisRevision===live.analysisRevision&&snapshot.matches(live,readEngineeringSettings())&&archive===archiveText(live)&&!reviewPtsPhysicalComponentsCalc(live,o.family).failure;};
 try{
  if(signal?.aborted)return hold('CANCELLED','Diagnostic cancelled.');
  const result=await run(PTS_PHYSICAL_COMPONENT_TASK,request,{signal,workerFactory});
  if(signal?.aborted)return hold('CANCELLED','Diagnostic cancelled.');
  if(!stillCurrent())return hold('STALE','Reviewed archive, live Calc geometry or case changed; run again.');
  if(result.status!=='CALCULATED')return result;
  if(result.schema!==RESULT||result.receipt?.scope?.id!==scope.id||result.receipt?.inputSha256!==requestHash||result.receipt?.family!==o.family||result.receipt?.engine?.commit!==PTS_ISO_UPSTREAM.commit||result.engineeringQualified!==false)return hold('NOT_QUALIFIED','Worker result does not bind exact reviewed input.');
  const portWitness=input.segments.map(m=>({memberId:m.id,portIds:[m.startNodeId,m.endNodeId],portCoordinatesMm:[m.startNodeId,m.endNodeId].map(id=>{const n=input.nodes.find(n=>n.id===id);return [n.x,n.y,n.z];})}));
  return {...result,receipt:{...result.receipt,archiveSha256,archiveRevision:review.archiveRevision,calcFingerprint:snapshot.receipt.fingerprint,calcRevision:snapshot.receipt.revision,sourceScope:'FULL_MODEL',scopeBinding:'HOST_CHECKED_AUTHORED_PHYSICAL_COMPONENTS',portWitness}};
 }catch(e){return hold(isCancelled(e)?'CANCELLED':'UNDEFINED',String(e.message??e));}
}

/** Opt-in internal active Calc bridge, SM02. This is deliberately limited to a
 * source-independent straight-pipe, fixed-anchor weight diagnostic.
 * Source-bound mechanics, nonlinear faces, fittings and case histories need
 * their own migration gates; they cannot use this bridge as a HOLD bypass.
 * Nothing here modifies the model or publishes any native Calc result.
 */
import {authoredMechanicsHolds} from '../store/authoredMechanicsHold.js';
import {captureAnalysisInput,reviewFrameMismatch} from '../store/analysisInputSnapshot.js';
import {build3DSimplifiedModelContract,validate3DSimplifiedModelContract} from '../model/3dSimplifiedModelContract.js';
import {GRAVITY_M_S2} from '../solvers/segmentMass.js';
import {runInWorker,isCancelled} from './runInWorker.js';
import {PTS_ISO_INPUT_SCHEMA,PTS_ISO_RESULT_SCHEMA,PTS_ISO_UNITS,PTS_ISO_UPSTREAM} from '../../core/ptsIso3d/ptsIso3dApi.js';
const finite=v=>typeof v==='number'&&Number.isFinite(v);
const sourceBound=state=>Boolean(state.sourceArchiveRequired||state.archivedSourceSketch?.document?.sourceModel||state.sourceCustodyWitness||
 Object.values(state.nodes??{}).some(n=>n.sourceComponentUid||n.rawProperties?.sketcherSourceMeta?.uxmlSupportRecords?.length||n.rawProperties?.sketcherSourceMeta?.sourceSupportEvidence?.length)||
 (state.segments??[]).some(s=>s.sourceComponentUid||s.rawProperties?.sourceComponentUid||s.rawProperties?.sourceBranchId||s.rawProperties?.sourceProcess));
const fallbackScope=state=>state?.sketcherInput?.scope??state?.savedSketcherInput?.scope??state?.sourceCustodyWitness?.scope??'3D_CALC_MODEL';
function held(state,status,messages,code='PTS_CALC_HOLD'){
 return {schema:PTS_ISO_RESULT_SCHEMA,status,receipt:{schema:'sa-pts-iso-receipt/v1',engine:PTS_ISO_UPSTREAM,methodId:'spatial-frame-3d',scope:{kind:'CALC_WEIGHT_SNAPSHOT',id:null,sourceScope:fallbackScope(state),revision:state?.analysisRevision??null},units:PTS_ISO_UNITS,inputSha256:null,status,authority:'DIAGNOSTIC_ONLY_NO_ENGINEERING_RELEASE'},diagnostics:messages.map(message=>({code,severity:'ERROR',message})),result:null,engineeringQualified:false};
}
function preflight(state){
 const holds=authoredMechanicsHolds(state);
 if(state.sketcherOutOfDate||reviewFrameMismatch(state))holds.push('Current Calc inputs are stale relative to reviewed source/orientation.');
 if(state.importPreview||state.compatibility?.mode==='preview')holds.push('Finish the current preview/review in the native workflow first.');
 if(Object.values(state.nodes??{}).some(n=>['','free'].includes(n.supportType)&&['anchor','rest','support','spring','guide'].includes(n.type)))
  holds.push('Conflicting native support-role and assignment flags; explicitly review the restraint before compiling a diagnostic.');
 if(sourceBound(state))holds.push('Source-bearing models require their separately qualified PTS projection; this weight diagnostic is source-independent only.');
 return [...new Set(holds)];
}
function buildSnapshotRequest(state,{modulusMPa,poisson},engineeringSettings){
 const holds=preflight(state);
 if(holds.length)return {failure:held(state,'NOT_QUALIFIED',holds)};
 if(!finite(modulusMPa)||modulusMPa<=0||!finite(poisson)||poisson<=-1||poisson>=0.5)
  return {failure:held(state,'NOT_QUALIFIED',['Supply explicit positive modulus in MPa and a physical Poisson ratio.'])};
 const up=state.verticalAxis;
 if(!['X','Y','Z'].includes(up)||!Object.values(state.nodes??{}).every(n=>Array.isArray(n.pos)&&n.pos.length===3&&n.pos.every(finite)))
  return {failure:held(state,'NOT_QUALIFIED',['Explicit finite live coordinates and project vertical axis required.'])};
 const revision=state.analysisRevision??0,snapshot=captureAnalysisInput(state,engineeringSettings,revision);
 const model=build3DSimplifiedModelContract(snapshot.input);
 if(validate3DSimplifiedModelContract(model).status!=='READY')return {failure:held(state,'NOT_QUALIFIED',['Native model dimensions, materials or densities require review.'])};
 if(model.supports.some(s=>s.type!=='anchor'||!Object.values(s.restraint).every(x=>x===true)||Object.keys(s.anchorSpringRates??{}).length||
  s.spring_N_per_mm!=null||s.spring_preload_N!=null||s.gap_mm>0||s.frictionFactor>0))
  return {failure:held(state,'NOT_QUALIFIED',['SM02 active weight bridge supports rigid fixed anchors only; other restraint laws require a separate qualified projection.'])};
 if(!model.supports.length)return {failure:held(state,'NOT_QUALIFIED',['At least one explicit fixed anchor is required.'])};
 const nodes=Object.values(model.nodes).map(n=>({id:n.id,x:n.point.x_mm,y:n.point.y_mm,z:n.point.z_mm,restraint:model.supports.some(s=>s.nodeId===n.id)?'ANCHOR':'FREE'}));
 const segments=[];
 for(const s of model.segments){
  const p=s.pipe,i=s.insulation,rho=s.contents?.fluidDensity_kg_m3;
  if(s.type!=='PIPE'||s.rigid||s.reducerOutlet||s.componentStiffness||s.materialLengthBasis!=='LIVE_PORT_CHORD'||s.component?.weightIncludesBody||(s.component?.componentWeight_kg??0)!==0||
   !finite(p.od_mm)||!finite(p.wall_mm)||!(p.od_mm>2*p.wall_mm&&p.wall_mm>0)||!finite(p.materialDensity_kg_m3)||p.materialDensity_kg_m3<=0||
   !finite(rho)||rho<0||!finite(i.thickness_mm)||i.thickness_mm<0||(i.thickness_mm>0&&(!finite(i.density_kg_m3)||i.density_kg_m3<=0)))
   return {failure:held(state,'NOT_QUALIFIED',[s.id+': explicit straight-pipe section, density, fluid and insulation basis required; fitting/rigid/arc ownership is not enabled.'])};
  segments.push({id:s.id,startNodeId:s.startNode,endNodeId:s.endNode,type:'PIPE',diameter:p.od_mm,thickness:p.wall_mm,material:p.material,meta:{pipe:{od_mm:p.od_mm,wall_mm:p.wall_mm},densityKgM3:p.materialDensity_kg_m3,fluidDensityKgM3:rho,insulationMm:i.thickness_mm,...(i.thickness_mm>0?{insulationDensityKgM3:i.density_kg_m3}:{}),sourceComponentId:s.id}});
 }
 const accelerationMmS2=[0,0,0];accelerationMmS2[['X','Y','Z'].indexOf(up)]=-GRAVITY_M_S2*1000;
 const scope={kind:'CALC_WEIGHT_SNAPSHOT',id:snapshot.receipt.fingerprint,fingerprint:snapshot.receipt.fingerprint,revision,upAxis:up,sourceScope:snapshot.receipt.scope};
 const request={schema:PTS_ISO_INPUT_SCHEMA,methodId:'spatial-frame-3d',scope,input:{geometry:{unit:'mm',nodes,segments},settings:{modulusMPa,poisson,accelerationMmS2,thermalEnabled:false,thermalStrain:0,pressureMPa:0,includeMovements:false,linearSolver:'auto'}}};
 return {request,snapshot};
}
export async function runPtsCalcWeightDiagnostic({readState,readEngineeringSettings=()=>null,modulusMPa,poisson,signal,workerFactory,run=runInWorker}){
 const state=readState(),engineeringSettings=readEngineeringSettings();
 const prepared=buildSnapshotRequest(state,{modulusMPa,poisson},engineeringSettings);
 if(prepared.failure)return prepared.failure;
 const {request,snapshot}=prepared;
 try{
  const result=await run('pts-iso-solver-diagnostic',request,{signal,workerFactory});
  const live=readState();
  if(signal?.aborted)return held(state,'CANCELLED',['Diagnostic cancelled.'],'PTS_CALC_CANCELLED');
  if(live.analysisRevision!==state.analysisRevision||!snapshot.matches(live,readEngineeringSettings())||preflight(live).length)
   return held(state,'STALE',['Model changed or source authority became unresolved after the diagnostic started.'],'PTS_CALC_STALE');
  return {...result,receipt:{...result.receipt,scopeBinding:'HOST_CHECKED_DIAGNOSTIC_SNAPSHOT'}};
 }catch(error){return held(state,isCancelled(error)?'CANCELLED':'UNDEFINED',[String(error?.message??error)],isCancelled(error)?'PTS_CALC_CANCELLED':'PTS_CALC_WORKER_ERROR');}
}

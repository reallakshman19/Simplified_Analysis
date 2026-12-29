import {NAMED_CASE_PROFILE_SCHEMA,readNamedCaseInputProfile,options as formOptions} from '../advanced/namedCaseInputProfile.js';
import {authoredMechanicsHolds} from '../store/authoredMechanicsHold.js';
import {captureAnalysisInput,reviewFrameMismatch} from '../store/analysisInputSnapshot.js';
import {build3DSimplifiedModelContract,validate3DSimplifiedModelContract} from '../model/3dSimplifiedModelContract.js';
import {PTS_ISO_UPSTREAM} from '../../core/ptsIso3d/ptsIso3dApi.js';
import {PTS_CASE_SCHEMA,validatePtsIsoLoadCaseDiagnostic} from '../../core/ptsIso3d/ptsIsoLoadCaseDiagnostic.js';
import {runInWorker,isCancelled} from './runInWorker.js';
const finite=Number.isFinite;
const req=(ok,msg)=>{if(!ok)throw Error(msg);};
const sort=x=>Array.isArray(x)?x.map(sort):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,sort(x[k])])):x;
const same=(a,b)=>JSON.stringify(sort(a))===JSON.stringify(sort(b));
const sha256=async text=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))),v=>v.toString(16).padStart(2,'0')).join('');
const refusal=(status,message)=>({schema:'sa-pts-iso-case-coverage-receipt/v1',status,message,authority:'DIAGNOSTIC_ONLY_NO_ENGINEERING_RELEASE',engineeringQualified:false,diagnostic:null,inputSha256:null});

function prepare(state,settings,options){
 const holds=authoredMechanicsHolds(state);
 req(!holds.length,holds.join('; '));
 req(!state.sketcherOutOfDate&&!reviewFrameMismatch(state)&&!state.importPreview&&state.compatibility?.mode!=='preview','Current reviewed Calc input is required.');
 req(!state.sourceArchiveRequired&&!state.sourceCustodyWitness,'Source-backed custody requires separately qualified projection.');
 const archive=state.archivedSourceSketch,doc=archive?.document,upstream=state.sketcherInput??state.savedSketcherInput;
 req(doc&&archive.scope==='FULL_MODEL'&&upstream?.scope==='FULL_MODEL'&&doc.sourceModel===null&&doc.savedModelRevision===upstream.revision&&doc.projectFrame?.upAxis===state.verticalAxis,'Full, source-independent authored archive with matching revision and orientation required.');
 req(!doc.sourceDiagnostics?.length,'Archive diagnostics require review.');
 const snapshot=captureAnalysisInput(state,settings,state.analysisRevision??0),model=build3DSimplifiedModelContract(snapshot.input);
 req(validate3DSimplifiedModelContract(model).status==='READY','Native model dimensions/materials require review.');
 req(Object.keys(doc.nodes).length===Object.keys(model.nodes).length&&doc.segments.length===model.segments.length,'Archive and live geometry cardinality disagree.');
 const archivedSegments=new Map(doc.segments.map(s=>[s.id,s]));
 for(const n of Object.values(model.nodes)){
  const a=doc.nodes[n.id],raw=state.nodes[n.id],isAnchor=model.supports.some(s=>s.nodeId===n.id);
  req(a&&same(a.pos,raw.pos)&&['anchor','free'].includes(a.type)&&a.type===(isAnchor?'anchor':'free')&&raw.supportType===a.type,'Archive/live node coordinates or explicit restraint disagree: '+n.id);
  req(!a.rawProperties?.sketcherSourceMeta&&!raw.rawProperties?.sketcherSourceMeta&&!a.sourceComponentUid&&!raw.sourceComponentUid,'Source node mechanics not enabled.');
  req(!a.supports?.length&&!raw.supports?.length&&!a.massKg&&!raw.massKg&&(!isAnchor? !Object.values(raw.restraint??{}).some(Boolean):true),'Unrepresented archive support or mass data; Point masses and extra mechanical effects require separate qualification.');
  req(!Object.values(a.anchorMovement??{}).some(v=>v!==0)&&!Object.values(raw.anchorMovement??{}).some(v=>v!==0)&&!Object.values(raw.anchorMovements??{}).some(v=>v!==0),'Prescribed movements not enabled.');
 }
 req(model.supports.length&&model.supports.every(s=>s.type==='anchor'&&Object.values(s.restraint).every(v=>v===true)&&!Object.keys(s.anchorSpringRates??{}).length&&s.spring_N_per_mm==null&&s.spring_preload_N==null&&!(s.gap_mm>0)&&!(s.frictionFactor>0)),'Only explicitly fixed anchors and free nodes supported.');
 req(options?.separateStates===true&&options?.massComplete===true,'Confirm independent explicit total states and complete straight-pipe mass inventory, with no unrepresented point mass or prestress.');
 req(state.loadCases?.pressure?.value===0&&!state.loadCases?.occasional?.enabled,'Native baseline pressure must be explicitly zero and native occasional loading disabled; diagnostic states own these inputs.');
 req(!state.loadCases?.operating&&!state.loadCases?.install||same(state.loadCases?.operating,state.loadCases?.install),'Native explicit thermal case must be inactive; diagnostic states own thermal strain.');
 req(!state.equipmentConfig?.connections?.length,'Equipment effects require review.');
 const segments=model.segments.map(s=>{
  const a=archivedSegments.get(s.id),p=s.pipe,i=s.insulation,rho=s.contents?.fluidDensity_kg_m3;
  req(a&&a.startNode===s.startNode&&a.endNode===s.endNode&&same(a.properties,s.raw.rawProperties),'Archive/live member geometry or source properties differ: '+s.id);
  const ap=a.properties,apPipe=ap.pipe??ap,apIns=ap.insulation??ap,apContents=ap.contents??ap;
  req(apPipe.od_mm===p.od_mm&&apPipe.wall_mm===p.wall_mm&&apPipe.material===p.material&&apPipe.materialDensity_kg_m3===p.materialDensity_kg_m3&&apContents.fluidDensity_kg_m3===rho&&(apIns.thickness_mm??apIns.insulationThickness_mm)===i.thickness_mm&&(i.thickness_mm===0||(apIns.density_kg_m3??apIns.insulationDensity_kg_m3)===i.density_kg_m3),'Normalized live section or mass properties differ from archive: '+s.id);
  req(!s.raw.sourceComponentUid&&!s.raw.rawProperties?.sourceComponentUid&&!s.sourceProcess&&!s.sourceStiffness,'Source effects not enabled: '+s.id);
  req(s.type==='PIPE'&&!s.rigid&&!s.reducerOutlet&&!s.componentStiffness&&s.materialLengthBasis==='LIVE_PORT_CHORD'&&!s.component.weightIncludesBody&&(s.component.componentWeight_kg??0)===0,'Only straight pipe without component effects: '+s.id);
  req(s.operating.pressure_barg===0,'Explicit zero operating pressure on every member required: '+s.id);
  req(finite(p.od_mm)&&finite(p.wall_mm)&&p.wall_mm>0&&p.od_mm>2*p.wall_mm&&p.material&&p.material!=='UNSPECIFIED'&&finite(p.materialDensity_kg_m3)&&p.materialDensity_kg_m3>0&&finite(rho)&&rho===0&&finite(i.thickness_mm)&&i.thickness_mm>=0&&(i.thickness_mm===0||finite(i.density_kg_m3)&&i.density_kg_m3>0),'Explicit section, metal/insulation mass and zero base fluid (each diagnostic state owns fluid) required: '+s.id);
  return {id:s.id,startNodeId:s.startNode,endNodeId:s.endNode,type:'PIPE',material:p.material,diameter:p.od_mm,thickness:p.wall_mm,meta:{densityKgM3:p.materialDensity_kg_m3,fluidDensityKgM3:rho,insulationMm:i.thickness_mm,...(i.thickness_mm>0?{insulationDensityKgM3:i.density_kg_m3}:{})}};
 });
 const nodes=Object.values(model.nodes).map(n=>({id:n.id,x:n.point.x_mm,y:n.point.y_mm,z:n.point.z_mm,restraint:model.supports.some(s=>s.nodeId===n.id)?'ANCHOR':'FREE'}));
 const request={schema:PTS_CASE_SCHEMA,scope:{kind:'INDEPENDENT_DIAGNOSTIC',id:'CASE-'+snapshot.receipt.fingerprint},geometry:{unit:'mm',nodes,segments},elastic:{modulusMPa:options.modulusMPa,poisson:options.poisson},states:options.states,ranges:options.ranges};
 const validated=validatePtsIsoLoadCaseDiagnostic(request);req(validated.ok,validated.message);
 return {request,snapshot,archiveWitness:JSON.stringify(sort(archive))};
}
export function validatePtsLoadCaseCalcInput(state,settings,options){try{prepare(state,settings,options);return {ok:true};}catch(e){return {ok:false,message:e.message};}}
// Deliberately bind the complete physical request and retained source archive,
// excluding only the display fingerprint in scope. A saved profile is never
// a result and cannot bypass prepare() on reload or run.
export async function makeNamedCaseInputProfile(state,settings,draft){
 const options=formOptions(draft),p=prepare(state,settings,options);
 const {scope:_scope,...physical}=p.request;
 const bindingSha256=await sha256(JSON.stringify(sort({physical,archive:p.archiveWitness,verticalAxis:state.verticalAxis})));
 return readNamedCaseInputProfile({schema:NAMED_CASE_PROFILE_SCHEMA,bindingSha256,draft});
}
export async function namedCaseProfileCurrent(state,settings,profile){
 try{return (await makeNamedCaseInputProfile(state,settings,profile.draft)).bindingSha256===profile.bindingSha256;}catch{return false;}
}
function matchesCoverage(result,request){
 const diag=result.diagnostic;
 if(!diag||diag.codeCompliance!=='NOT_ASSESSED'||diag.componentAuthority!=='WITHHELD_NO_COMPONENT_OR_CODE_ACCEPTANCE')return false;
 if(!same(Object.keys(diag.states??{}).sort(),request.states.map(s=>s.id).sort())||!same(Object.keys(diag.ranges??{}).sort(),request.ranges.map(r=>r.id).sort()))return false;
 for(const s of request.states){
  const row=diag.states[s.id];if(row.stateId!==s.id||row.category!==s.category||row.codeCompliance!=='NOT_ASSESSED'||!same(row.input,s))return false;
  for(const m of request.geometry.segments){const q=row.members?.[m.id]?.caseProperties,o=s.memberOverrides?.[m.id]??{},a=request.geometry.nodes.find(n=>n.id===m.startNodeId),b=request.geometry.nodes.find(n=>n.id===m.endNodeId),L=Math.hypot(b.x-a.x,b.y-a.y,b.z-a.z),E=o.modulusMPa??request.elastic.modulusMPa,strain=o.thermalStrain??s.thermalStrain,fluid=Math.PI/4*(m.diameter-2*m.thickness)**2*L*(o.fluidDensityKgM3??s.fluidDensityKgM3)*1e-9;
   if(!q||!Number.isFinite(q.modulusMPa)||Math.abs(q.modulusMPa-E)>1e-9*Math.max(1,E)||!Number.isFinite(q.thermalStrain)||Math.abs(q.thermalStrain-strain)>1e-10||!Number.isFinite(q.fluidMassKg)||Math.abs(q.fluidMassKg-fluid)>1e-7*Math.max(1,fluid))return false;
  }
 }
 for(const v of request.ranges){const row=diag.ranges[v.id];if(row.id!==v.id||row.from!==v.from||row.to!==v.to||row.ratio!==null||row.allowable!==null||row.codeCompliance!=='NOT_ASSESSED')return false;}
 const expected=request.states.flatMap(s=>request.geometry.segments.map(m=>JSON.stringify([s.id,m.id]))).sort();
 const rows=diag.coverage??[];if(!Array.isArray(rows)||rows.some(r=>r.mechanicalEquilibrium!=='CALCULATED'||r.componentCodeCheck!=='WITHHELD_STRAIGHT_PIPE_ONLY_NO_CODE_AUTHORITY'||r.ratio!==null||r.allowable!==null))return false;
 return same(rows.map(r=>JSON.stringify([r.stateId,r.memberId])).sort(),expected);
}
export async function runPtsCalcLoadCaseDiagnostic({readState,readEngineeringSettings=()=>null,options,signal,workerFactory,run=runInWorker}){
 try{
  const state=readState(),frozen=structuredClone(options),p=prepare(state,readEngineeringSettings(),frozen);
  const expectedHash=await sha256(JSON.stringify(sort(p.request)));
  if(signal?.aborted)return refusal('CANCELLED','Diagnostic cancelled.');
  const out=await run('pts-iso-case-coverage-diagnostic',p.request,{signal,workerFactory});
  if(signal?.aborted)return refusal('CANCELLED','Diagnostic cancelled.');
  const current=readState();
  if(current.analysisRevision!==state.analysisRevision||!p.snapshot.matches(current,readEngineeringSettings())||JSON.stringify(sort(current.archivedSourceSketch))!==p.archiveWitness||!validatePtsLoadCaseCalcInput(current,readEngineeringSettings(),frozen).ok)return refusal('STALE','Model, archive or source authority changed; run again.');
  if(out?.status!=='CALCULATED')return refusal(out?.status==='CANCELLED'?'CANCELLED':'NOT_QUALIFIED',out?.message??'Worker did not return a complete diagnostic.');
  if(out.schema!=='sa-pts-iso-case-coverage-receipt/v1'||out.inputSha256!==expectedHash||out.engine?.commit!==PTS_ISO_UPSTREAM.commit||out.engineeringQualified!==false||out.authority!=='DIAGNOSTIC_ONLY_NO_ENGINEERING_RELEASE'||!matchesCoverage(out,p.request))return refusal('NOT_QUALIFIED','Worker receipt does not bind the exact reviewed named-case request.');
  const archiveSha256=await sha256(p.archiveWitness);
  const final=readState();
  if(signal?.aborted)return refusal('CANCELLED','Diagnostic cancelled.');
  if(final.analysisRevision!==state.analysisRevision||!p.snapshot.matches(final,readEngineeringSettings())||JSON.stringify(sort(final.archivedSourceSketch))!==p.archiveWitness)return refusal('STALE','Model changed while binding archive receipt.');
  return {...out,hostReceipt:{archiveSha256,scopeBinding:'HOST_CHECKED_FULL_SOURCE_INDEPENDENT_ARCHIVE',snapshot:p.snapshot.receipt,authority:'DIAGNOSTIC_ONLY_NO_ENGINEERING_RELEASE'}};
 }catch(e){return refusal(isCancelled(e)?'CANCELLED':'NOT_QUALIFIED',e.message);}
}

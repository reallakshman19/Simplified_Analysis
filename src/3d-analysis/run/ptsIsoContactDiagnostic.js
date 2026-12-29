/** SM03: source-independent reviewed authored-v2 support faces, separate result authority.
 * Does not affect native method choices, source HOLD, or Calc result publication. */
import {authoredMechanicsHolds} from '../store/authoredMechanicsHold.js';
import {captureAnalysisInput,reviewFrameMismatch} from '../store/analysisInputSnapshot.js';
import {build3DSimplifiedModelContract,validate3DSimplifiedModelContract} from '../model/3dSimplifiedModelContract.js';
import {multiSupportLaw,supportDraft,multiSupportHold} from '../../sketcher/commands/authoredSupport.js';
import {connectionIndex} from '../../sketcher/commands/connectionIndex.js';
import {supportKind,resolveRestraint} from '../model/supportPresets.js';
import {GRAVITY_M_S2} from '../solvers/segmentMass.js';
import {runInWorker,isCancelled} from './runInWorker.js';
import {PTS_ISO_INPUT_SCHEMA,PTS_ISO_RESULT_SCHEMA,PTS_ISO_UNITS,PTS_ISO_UPSTREAM,validatePtsIsoDiagnosticRequest,ptsIsoDiagnosticInputSha} from '../../core/ptsIso3d/ptsIso3dApi.js';
import {compilePtsContactHistoryPlan} from './ptsIsoHistoryPlan.js';
import {projectPtsHistoryReceipt} from './ptsIsoHistoryReceipt.js';
const finite=v=>typeof v==='number'&&Number.isFinite(v);
const vector=(v,n)=>Array.isArray(v)&&v.length===n&&v.every(finite);
const axes=['X','Y','Z'],dofs=['x','y','z','rx','ry','rz'],norm=v=>Math.hypot(...v),dot=(a,b)=>a.reduce((v,x,i)=>v+x*b[i],0);
const stable=x=>JSON.stringify(x,(_k,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
const same=(a,b)=>stable(a)===stable(b);
const requireIt=(ok,msg)=>{if(!ok)throw Error(msg);};
const supportReview=n=>n?.rawProperties?.sketcherSourceMeta?.authoredSupport??null;
const sourceMeta=n=>[n?.meta,n?.rawProperties?.sketcherSourceMeta,n?.rawProperties];
const hasSourceMarker=m=>m&&['uxmlSupportRecords','sourceSupportEvidence','sourceSupportRecords','sourceSupportRecordUids','sourceComponentUid','sourceBranchId','sourceProcess','sourceRecordId'].some(k=>Object.hasOwn(m,k)&&m[k]!=null);
const sourceBound=s=>Boolean(s.sourceArchiveRequired||s.archivedSourceSketch?.document?.sourceModel||s.sourceModel||s.sourceCustodyWitness||s.sourceImportSnapshot||s.sourceOrientationReceipt||s.supportReviewReceipt||
 Object.values(s.nodes??{}).some(n=>hasSourceMarker(n)||sourceMeta(n).some(hasSourceMarker))||
 (s.segments??[]).some(m=>hasSourceMarker(m)||hasSourceMarker(m.rawProperties)||hasSourceMarker(m.properties)));
const key=(nodeId,rowId)=>JSON.stringify([nodeId,rowId]);
const contactId=(nodeId,rowId,side)=>JSON.stringify([nodeId,rowId,side]);
const invalid=(state,status,messages,code='PTS_CONTACT_HOLD')=>({schema:PTS_ISO_RESULT_SCHEMA,status,receipt:{schema:'sa-pts-iso-receipt/v1',engine:PTS_ISO_UPSTREAM,methodId:null,scope:{kind:'CALC_CONTACT_SNAPSHOT',id:null,revision:state?.analysisRevision??null},units:PTS_ISO_UNITS,inputSha256:null,status,authority:'DIAGNOSTIC_ONLY_NO_ENGINEERING_RELEASE'},diagnostics:messages.map(message=>({code,severity:'ERROR',message})),result:null,engineeringQualified:false});

/** Expose input rows only, not authority; compiler independently verifies them. */
export function ptsContactReviewRows(state){
 return Object.entries(state.nodes??{}).flatMap(([nodeId,node])=>{
  const r=supportReview(node);return r?.law?.version===2&&Array.isArray(r.law.rows)
   ?r.law.rows.filter(row=>row?.kind!=='ANCHOR').map(row=>({nodeId,tag:r.law.tag,rowId:row.id,kind:row.kind,axis:row.axis,negativeGap_mm:row.negativeGap_mm,positiveGap_mm:row.positiveGap_mm,frictionCoefficient:row.frictionCoefficient})):[];
 });
}
function checkArchive(state){
 const a=state.archivedSourceSketch,doc=a?.document,up=state.verticalAxis;
 requireIt(a?.scope==='FULL_MODEL'&&doc?.version===1&&doc.sourceModel===null&&doc.projectFrame?.upAxis===up,
  'Resend the full source-independent authored Sketcher model; original support station witness is required.');
 requireIt(!(doc.sourceLossContract??[]).length&&!Object.values(doc.nodes??{}).some(n=>hasSourceMarker(n)||sourceMeta(n).some(hasSourceMarker))&&!(doc.segments??[]).some(s=>hasSourceMarker(s)||hasSourceMarker(s.properties)),
  'The archived authored geometry contains unresolved source/exchange evidence.');
 const live=state.sketcherInput??state.savedSketcherInput;
 requireIt(live?.scope==='FULL_MODEL'&&live.revision===doc.savedModelRevision,'Current analysis scope or sketch revision differs from the archived authored model.');
 const nodes=state.nodes??{},segments=state.segments??[];
 requireIt(same(Object.keys(nodes).sort(),Object.keys(doc.nodes??{}).sort())&&same(segments.map(s=>[s.id,s.startNode,s.endNode]).sort(),doc.segments.map(s=>[s.id,s.startNode,s.endNode]).sort()),'Live topology differs from archived authored graph; review and resend.');
 for(const [id,n] of Object.entries(nodes)){
  const orig=doc.nodes[id];
  requireIt(vector(n.pos,3)&&same(n.pos,orig.pos),id+': live coordinates differ from authored geometry.');
  requireIt(same(supportReview(n),orig.meta?.authoredSupport??null),id+': authored support law differs from retained station witness.');
  const declared=supportKind(orig.supportType)||supportKind(orig.type);
  if(declared&&!orig.meta?.authoredSupport)requireIt(declared==='anchor'&&(supportKind(n.supportType)||supportKind(n.type))==='anchor',id+': only explicitly authored rigid anchors or reviewed v2 contact laws are supported.');
  if(!declared&&!orig.meta?.authoredSupport)requireIt(!supportKind(n.supportType)&&!supportKind(n.type),id+': unreviewed native restraint replaces an authored free boundary.');
 }
 return doc;
}
function compileFaces(state,doc,reviews){
 requireIt(Array.isArray(reviews),'Explicit reviewed contact face controls must be supplied.');
 const controls=new Map();for(const r of reviews){const k=key(r?.nodeId,r?.rowId);requireIt(r&&typeof r.nodeId==='string'&&typeof r.rowId==='string'&&!controls.has(k),'Unknown or duplicate contact review row.');controls.set(k,r);}
 const nodes=[],contacts=[],faceMap=[],used=new Set(),tagSet=new Set(),nativeHoldReasons=new Set();let anchorCount=0;
 const index=connectionIndex(state.segments);
 const addFace=(nodeId,row,side,gap,mu,kt,bilateral=false)=>{
  const id=contactId(nodeId,row.id,side);
  contacts.push({id,nodeId,axis:row.axis.toLowerCase(),sign:side==='POS'?-1:1,gapMm:gap,frictionCoefficient:mu,...(bilateral?{bilateral:true}:{}),...(kt==null?{}:{tangentialStiffnessNPerMm:kt})});
  faceMap.push({id,nodeId,rowId:row.id,side,axis:row.axis,normalSign:side==='POS'?-1:1,gapMm:gap,frictionCoefficient:mu,tangentialStiffnessNPerMm:kt,bilateral});
 };
 for(const [id,n] of Object.entries(state.nodes)){
  let restraint='FREE';const r=supportReview(n),orig=doc.nodes[id];
  if(r){
   requireIt(r.law?.version===2&&r.law.kind==='MULTI',id+': only v2 reviewed support rows are enabled.');
   requireIt(!tagSet.has(r.law.tag.toLowerCase())&&n.supportTag===r.law.tag,id+': duplicate or altered support owner tag.');tagSet.add(r.law.tag.toLowerCase());
   const incident=index.byNode.get(id)??[];
   requireIt(r.station?.nodeId===id&&same(r.station.position,n.pos)&&same(r.station.hostSegmentIds,incident.map(s=>s.id).sort())&&incident.length>0&&r.law.verticalAxis===state.verticalAxis,id+': stale support station, pipe ownership or up axis.');
   const derived=multiSupportLaw(supportDraft(r),state.verticalAxis,incident,state.nodes);
   requireIt(derived&&same(derived.law,r.law)&&same(derived.projection,r.projection)&&derived.status===r.status&&same(derived.rowReviews,r.rowReviews),id+': malformed or altered support law review.');
   const nativeHold=multiSupportHold(id,n,state.nodes,state.segments,state.verticalAxis,incident);
   if(derived.status==='HOLD'){
    requireIt(nativeHold===derived.reason&&n.type==='free'&&!supportKind(n.supportType)&&!Object.values(n.restraint??{}).some(Boolean),id+': altered native fields, not an unsupported authored-law preview.');
    nativeHoldReasons.add(id+': '+derived.reason);
   }else requireIt(!nativeHold,id+': current native fields differ from reviewed law.');
   requireIt(n.anchorSpringRates==null&&n.spring_N_per_mm==null&&n.spring_preload_N==null&&n.bilateralVerticalAxis==null,id+': independent spring/anchor compliance is outside SM03 contact-face scope.');
   const occupied=new Set();
   for(const row of r.law.rows){
    if(row.kind==='ANCHOR'){requireIt(r.law.rows.length===1&&derived.status==='NATIVE_MAPPING',id+': anchor must own its station.');restraint='ANCHOR';anchorCount++;continue;}
    requireIt(['REST','HOLD_DOWN','GUIDE','LINE_STOP'].includes(row.kind)&&axes.includes(row.axis),id+': unsupported contact row kind or axis.');
    requireIt(row.springRate_N_per_mm===null&&row.preload_N===null,id+': spring data cannot be ignored in a contact row.');
    const neg=row.negativeGap_mm,pos=row.positiveGap_mm,mu=row.frictionCoefficient;
    requireIt((neg===null||finite(neg)&&neg>=0)&&(pos===null||finite(pos)&&pos>=0)&&(neg!==null||pos!==null)&&finite(mu)&&mu>=0&&mu<=1,id+': explicit nonnegative gap(s) and friction coefficient [0,1] are required.');
    if(row.kind==='REST')requireIt(row.axis===state.verticalAxis&&neg!==null&&pos===null,id+': rest requires negative bearing face and positive lift-off side.');
    if(row.kind==='HOLD_DOWN')requireIt(row.axis===state.verticalAxis&&pos!==null&&neg===null,id+': hold-down requires positive bearing face and negative free side.');
    if(['GUIDE','LINE_STOP'].includes(row.kind)){
     const i=axes.indexOf(row.axis);
     requireIt(incident.every(s=>{const a=state.nodes[s.startNode].pos,b=state.nodes[s.endNode].pos,d=b.map((x,j)=>x-a[j]),l=norm(d);return l>1e-6&&(row.kind==='GUIDE'?Math.abs(d[i])/l<1e-8:Math.abs(Math.abs(d[i])/l-1)<1e-8);}),id+': directional support axis is not verified against live pipe tangent.');
    }
    const k=key(id,row.id),review=controls.get(k);requireIt(review,id+': missing explicit review of contact '+row.id);used.add(k);
    requireIt(neg!==null?!review.negativeFree:review.negativeFree===true,id+': confirm negative free side or declare its clearance.');
    requireIt(pos!==null?!review.positiveFree:review.positiveFree===true,id+': confirm positive free side or declare its clearance.');
    const kt=review.tangentialStiffnessNPerMm??null;
    requireIt(mu===0?review.frictionModel==='NONE'&&kt===null:review.frictionModel==='IDEAL'&&kt===null||review.frictionModel==='FINITE'&&finite(kt)&&kt>0,id+': select exact ideal or positive finite friction stiffness (or NONE for explicit zero friction).');
    for(const [side,gap] of [['NEG',neg],['POS',pos]])if(gap!==null){const face=row.axis+side;requireIt(!occupied.has(face),id+': duplicate physical contact face.');occupied.add(face);}
    if(neg===0&&pos===0){requireIt(kt===null,id+': bilateral zero clearance cannot use finite tangential stiffness.');addFace(id,row,'BILATERAL',0,mu,null,true);}
    else {if(neg!==null)addFace(id,row,'NEG',neg,mu,kt);if(pos!==null)addFace(id,row,'POS',pos,mu,kt);}
   }
   for(const axis of axes){
    const opposing=contacts.filter(c=>c.nodeId===id&&c.axis===axis.toLowerCase()&&c.gapMm===0&&!c.bilateral);
    requireIt(opposing.length<2,id+': distinct opposing zero-gap rows have indeterminate reaction sharing. Merge reviewed faces before analysis.');
   }
  }else{
   const k=supportKind(n.supportType)||supportKind(n.type);
   if(k==='anchor'){
    requireIt((supportKind(orig.supportType)||supportKind(orig.type))==='anchor'&&Object.values(resolveRestraint('anchor',n.restraint,{verticalAxis:state.verticalAxis})).every(Boolean)&&!Object.keys(n.anchorSpringRates??{}).length&&n.spring_N_per_mm==null&&n.spring_preload_N==null,id+': anchor is not explicitly fixed in all six directions.');
    restraint='ANCHOR';anchorCount++;
   }else requireIt(!k&&!Object.values(n.restraint??{}).some(Boolean)&&n.spring_N_per_mm==null&&n.spring_preload_N==null&&n.gap_mm==null&&n.frictionFactor==null,id+': unsupported or unreviewed native restraint.');
  }
  nodes.push({id,x:n.pos[0],y:n.pos[1],z:n.pos[2],restraint});
 }
 requireIt(used.size===controls.size,'Unrecognized review row or stale contact owner.');
 requireIt(anchorCount>0&&contacts.length>0,'At least one explicit fixed anchor and one reviewed contact face are required.');
 const reachable=new Set([nodes[0].id]),queue=[nodes[0].id];
 for(let i=0;i<queue.length;i++)for(const span of index.byNode.get(queue[i])??[])for(const id of [span.startNode,span.endNode])if(!reachable.has(id)){reachable.add(id);queue.push(id);}
 requireIt(reachable.size===nodes.length,'This diagnostic requires one connected physical system.');
 return {nodes,contacts,faceMap,nativeHoldReasons};
}
function caseSettings(options,contacts,stage){
 const {modulusMPa,poisson,gravity,pressure}=options;
 requireIt(finite(modulusMPa)&&modulusMPa>0&&finite(poisson)&&poisson>-1&&poisson<.5,'Explicit E and Poisson ratio required.');
 requireIt(['ZERO','PROJECT_GRAVITY'].includes(gravity),'Select explicit zero or project-axis gravity.');
 requireIt(pressure&&finite(pressure.internalMPa)&&pressure.internalMPa>=0&&finite(pressure.externalMPa)&&pressure.externalMPa>=0&&['UNSPECIFIED','OPEN_END','CLOSED_END_EXTENSION','MEMBRANE_ONLY','AXIAL_INCLUDED_IN_FRAME'].includes(pressure.axialBasis),'Explicit internal/external pressure and axial basis required.');
 requireIt(stage&&typeof stage.id==='string'&&stage.id.trim()===stage.id&&stage.id.length>0&&stage.id.length<=80&&['OFF','UNIFORM_STRAIN'].includes(stage.thermalMode),'Explicit stage ID and thermal mode required.');
 requireIt(stage.thermalMode==='UNIFORM_STRAIN'?finite(stage.thermalStrain):stage.thermalStrain===0,'Explicit finite uniform strain or OFF / zero required.');
 const accelerationMmS2=[0,0,0];if(gravity==='PROJECT_GRAVITY')accelerationMmS2[axes.indexOf(options.upAxis)]=-GRAVITY_M_S2*1000;
 const loads=stage.loads;requireIt(loads&&typeof loads==='object'&&!Array.isArray(loads),'Explicit signed nodal loads object required (empty means zero).');
 const nodeOverrides={};for(const [id,values] of Object.entries(loads)){
  requireIt(values&&typeof values==='object'&&!Array.isArray(values)&&Object.keys(values).every(k=>dofs.includes(k))&&Object.values(values).every(finite),id+': finite signed Fx/Fy/Fz N and Mx/My/Mz Nmm only.');
  nodeOverrides[id]={loads:Object.fromEntries(dofs.map(k=>[k,values[k]??0]))};
 }
 return {modulusMPa,poisson,accelerationMmS2,thermalEnabled:stage.thermalMode==='UNIFORM_STRAIN',thermalStrain:stage.thermalStrain,pressure:{...pressure},pressureMPa:pressure.internalMPa,includeMovements:false,linearSolver:'auto',contacts,nodeOverrides};
}
function prepare(state,options,engineeringSettings){
 requireIt(!sourceBound(state),'Source-bearing models cannot use this diagnostic. Retained raw source and native HOLD remain authoritative.');
 requireIt(!state.sketcherOutOfDate&&!reviewFrameMismatch(state)&&state.compatibility?.mode!=='preview'&&['Y','Z'].includes(state.verticalAxis),'Stale orientation, legacy preview or unsupported up axis; review and resend.');
 requireIt(!(state.sourceCriticalHolds??[]).length,'Unresolved source-critical HOLD cannot enter diagnostic.');
 requireIt(Object.keys(state.nodes??{}).length<=1000&&(state.segments??[]).length<=2000,'Initial isolated diagnostic scope is bounded to 1000 nodes and 2000 straight members.');
 const doc=checkArchive(state),compiled=compileFaces(state,doc,options.reviews);
 requireIt(compiled.contacts.length<=128,'Initial isolated diagnostic scope is bounded to 128 reviewed contact faces.');
 // Native HOLD can remain solely for exactly recomputed unsupported authored contact rows.
 const holds=authoredMechanicsHolds(state);requireIt(holds.every(h=>compiled.nativeHoldReasons.has(h)),holds.filter(h=>!compiled.nativeHoldReasons.has(h)).join('; '));
 const revision=state.analysisRevision??0,snapshot=captureAnalysisInput(state,engineeringSettings,revision),archiveKey=stable(state.archivedSourceSketch);
 const model=build3DSimplifiedModelContract(snapshot.input);
 requireIt(validate3DSimplifiedModelContract(model).status==='READY','Native model dimensions, materials or densities require review.');
 const segments=model.segments.map(s=>{
  const p=s.pipe,i=s.insulation,rho=s.contents?.fluidDensity_kg_m3;
  requireIt(s.type==='PIPE'&&!s.rigid&&!s.reducerOutlet&&!s.componentStiffness&&s.materialLengthBasis==='LIVE_PORT_CHORD'&&!s.component?.weightIncludesBody&&(s.component?.componentWeight_kg??0)===0&&
   finite(p.od_mm)&&finite(p.wall_mm)&&p.od_mm>2*p.wall_mm&&p.wall_mm>0&&finite(p.materialDensity_kg_m3)&&p.materialDensity_kg_m3>0&&finite(rho)&&rho>=0&&finite(i.thickness_mm)&&i.thickness_mm>=0&&(i.thickness_mm===0||finite(i.density_kg_m3)&&i.density_kg_m3>0),s.id+': explicit straight pipe section/weight required; unsupported member effects cannot be dropped.');
  return {id:s.id,startNodeId:s.startNode,endNodeId:s.endNode,type:'PIPE',diameter:p.od_mm,thickness:p.wall_mm,material:p.material,meta:{pipe:{od_mm:p.od_mm,wall_mm:p.wall_mm},densityKgM3:p.materialDensity_kg_m3,fluidDensityKgM3:rho,insulationMm:i.thickness_mm,...(i.thickness_mm>0?{insulationDensityKgM3:i.density_kg_m3}:{}),sourceComponentId:s.id}};
 });
 requireIt(['INDEPENDENT','HISTORY','ADAPTIVE_HISTORY'].includes(options.path)&&Array.isArray(options.stages)&&options.stages.length>=1&&options.stages.length<=32&&(options.path==='HISTORY'||options.path==='ADAPTIVE_HISTORY'&&options.stages.length===2||options.stages.length===1),'Choose one independent case or 1–32 explicit history stages.');
 const ids=new Set(),steps=options.stages.map(stage=>{requireIt(!ids.has(stage.id),'Duplicate history stage ID.');ids.add(stage.id);return {id:stage.id,category:'OPERATING',settingsBasis:'RESOLVED',settings:caseSettings({...options,upAxis:state.verticalAxis},compiled.contacts,stage)};});
 const methodId=options.path!=='INDEPENDENT'?'contact-history':'spatial-frame-3d',geometry={unit:'mm',nodes:compiled.nodes,segments};
 const scope={kind:'CALC_CONTACT_SNAPSHOT',id:snapshot.receipt.fingerprint,fingerprint:snapshot.receipt.fingerprint,revision,upAxis:state.verticalAxis,sourceScope:'FULL_MODEL'};
 let request={schema:PTS_ISO_INPUT_SCHEMA,methodId,scope,input:methodId==='contact-history'?{geometry,baseSettings:steps[0].settings,steps}:{geometry,settings:steps[0].settings}};
 let historyPlan=null;
 if(options.path==='ADAPTIVE_HISTORY'){
  const [cold,hot]=steps;
  requireIt(cold&&hot&&cold.settings.thermalEnabled===false&&hot.settings.thermalEnabled===true,'Adaptive thermal history needs ordered cold and hot stages.');
  // Canonicalize absent rows to explicit zero on only the union of declared load nodes.
  const loadedIds=new Set([...Object.keys(cold.settings.nodeOverrides),...Object.keys(hot.settings.nodeOverrides)]);
  for(const step of [cold,hot])for(const id of loadedIds)if(!Object.hasOwn(step.settings.nodeOverrides,id))step.settings.nodeOverrides[id]={loads:Object.fromEntries(dofs.map(k=>[k,0]))};
  const built=compilePtsContactHistoryPlan({scope,geometry,baseSettings:cold.settings,cold:{...cold,category:'SUSTAINED'},hot,controls:options.historyControls});
  requireIt(built.ok,built.issues.join('; '));historyPlan=built.plan;request=historyPlan.request;
 }
 const validation=validatePtsIsoDiagnosticRequest(request);requireIt(validation.ok,validation.diagnostics.map(d=>d.message).join('; '));
 return {request,snapshot,archiveKey,steps,historyPlan,faceMap:compiled.faceMap};
}
export function previewPtsCalcContactDiagnostic(state,options,engineeringSettings=null){
 try{return {status:'READY',...prepare(state,options,engineeringSettings)};}catch(error){return invalid(state,'NOT_QUALIFIED',[String(error?.message??error)]);}
}
const tolN=1e-6,tolU=1e-7;
function stageReceipt(stage,faces,previousWork,expectedNodes){
 const f=stage.frame,r=f?.results,c=r?.contact,issues=[];
 const fail=msg=>issues.push(msg);
 if(stage.status!=='CALCULATED'||f?.status!=='CALCULATED'||!c?.converged||r?.contactConverged!==true)fail('Contact stage not fully converged.');
 if(!finite(r?.freeResidualMax)||Math.abs(r.freeResidualMax)>tolN)fail('Free force residual exceeds 1e-6 N.');
 const w=r?.equilibriumWrench;
 if(!vector(w?.forceResidualN,3)||!vector(w?.forceScaleN,3)||!vector(w?.momentResidualNmm,3)||!vector(w?.momentScaleNmm,3)||w.forceResidualN.some((x,i)=>Math.abs(x)>Math.max(tolN,Math.abs(w.forceScaleN[i])*1e-8))||w.momentResidualNmm.some((x,i)=>Math.abs(x)>Math.max(.001,Math.abs(w.momentScaleNmm[i])*1e-8)))fail('Global signed wrench closure unverified.');
 if(r?.omittedGeometry?.nodeIds?.length||r?.omittedGeometry?.memberIds?.length)fail('Geometry omitted by isolated frame.');
 const by=new Map((c?.records??[]).map(q=>[q.id,q]));
 if(by.size!==faces.length||c?.records?.length!==faces.length)fail('Contact coverage mismatch.');
 for(const p of faces){
  const q=by.get(p.id),normal=axes.map(x=>x===p.axis?p.normalSign:0),label=p.id;
  if(!q||q.nodeId!==p.nodeId||!vector(q.normal,3)||norm(q.normal.map((v,i)=>v-normal[i]))>1e-10||![q.normalReactionN,q.clearanceMm,q.frictionLimitN].every(finite)||!vector(q.frictionGlobalN,3)||!vector(q.slipGlobalMm,3)||typeof q.active!=='boolean'||!['NORMAL','STICK','SLIP','OPEN'].includes(q.mode)){fail(label+': invalid face result or identity.');continue;}
  const n=q.normalReactionN,slip=norm(q.slipGlobalMm),friction=norm(q.frictionGlobalN),strength=p.frictionCoefficient*Math.abs(n),u=r?.nodeResults?.[p.nodeId]?.displacement;
  if(!vector(u,6)||Math.abs(q.clearanceMm-(p.gapMm+dot(normal,u.slice(0,3))))>tolU)fail(label+': measured contact clearance differs from signed displacement and declared gap.');
  if(q.mode==='OPEN'&&q.active||q.mode!=='OPEN'&&!q.active||p.bilateral!==Boolean(q.bilateral)||q.reactionSharing==='INDETERMINATE')fail(label+': contact state or reaction sharing invalid.');
  if(q.active?(!p.bilateral&&n< -tolN||Math.abs(q.clearanceMm)>tolU):q.clearanceMm< -tolU||Math.abs(n)>tolN||friction>tolN)fail(label+': normal contact law residual.');
  if(friction>strength+tolN||Math.abs(q.frictionLimitN-strength)>tolN||Math.abs(dot(normal,q.frictionGlobalN))>tolN)fail(label+': friction magnitude or direction exceeds Coulomb bound.');
  const kt=p.tangentialStiffnessNPerMm;
  if((q.tangentialStiffnessNPerMm??null)!==kt||q.normalStiffnessNPerMm!=null)fail(label+': stiffness law differs from the reviewed face.');
  if(kt!==null&&(!vector(q.tangentialElasticDisplacementMm,3)||norm(q.tangentialElasticDisplacementMm.map((x,i)=>x+q.frictionGlobalN[i]/kt))>tolU||!finite(q.tangentialSpringEnergyNmm)||Math.abs(q.tangentialSpringEnergyNmm-friction*friction/(2*kt))>1e-7))fail(label+': finite tangential spring energy or displacement is inconsistent.');
  if(q.mode==='STICK'&&norm(q.slipGlobalMm)>tolU||q.mode==='SLIP'&&slip>tolU&&norm(q.frictionGlobalN.map((v,i)=>v+strength*q.slipGlobalMm[i]/slip))>tolN)fail(label+': stick/slip residual.');
 }
 const increment=stage.incrementDissipationNmm,work=stage.totalDissipationNmm;
 if(previousWork!==null&&(!finite(increment)||increment<0||!finite(work)||Math.abs(work-previousWork-increment)>Math.max(1e-7,Math.abs(work)*1e-8)))fail('Accepted history dissipation does not reconcile.');
 const nodeResults=r?.nodeResults;
 if(!nodeResults||!same(Object.keys(nodeResults).sort(),expectedNodes)||Object.values(nodeResults).some(q=>!vector(q.displacement,6)||!vector(q.reaction,6)))fail('Nonfinite node result.');
 if(issues.length)return {accepted:false,id:stage.id,issues};
 return {accepted:true,id:stage.id,nodeResults,contacts:c.records,transitions:stage.transitions??[],incrementDissipationNmm:increment??null,totalDissipationNmm:work??null,freeResidualMax:r.freeResidualMax,equilibriumWrench:w};
}
function project(out,prepared){
 const raw=out.result,history=prepared.request.methodId==='contact-history';
 if(!raw||!['CALCULATED','PARTIAL'].includes(out.status))return {...out,result:null};
 const steps=history?raw.results?.steps??[]:[{id:prepared.steps[0].id,status:raw.status,frame:raw}];
 const accepted=[],failures=[];let previous=history?0:null;
 for(let i=0;i<prepared.steps.length;i++){
  const s=steps[i],expected=prepared.steps[i];
  if(!s||s.id!==expected.id){failures.push({id:expected.id,issues:['Required stage missing or out of order.']});break;}
  if(history&&s.referenceStep!==(accepted.at(-1)?.id??null)){failures.push({id:s.id,issues:['History reference does not match previous accepted stage.']});break;}
  const result=stageReceipt(s,prepared.faceMap,previous,prepared.request.input.geometry.nodes.map(n=>n.id).sort());
  if(!result.accepted){failures.push({id:s.id,issues:result.issues});break;}
  accepted.push(result);if(history)previous=result.totalDissipationNmm;
 }
 const status=out.status==='CALCULATED'&&!failures.length&&accepted.length===prepared.steps.length&&(!history||raw.results.lastConvergedStep===accepted.at(-1)?.id)?'CALCULATED':'PARTIAL';
 return {...out,status,receipt:{...out.receipt,status},diagnostics:[...(out.diagnostics??[]),...failures.flatMap(f=>f.issues.map(message=>({code:'PTS_CONTACT_STAGE_REVIEW',severity:'ERROR',message:f.id+': '+message})))],result:{stages:accepted,lastAcceptedStage:accepted.at(-1)?.id??null,failedStages:failures,requestedStages:prepared.steps.map(s=>s.id),faceMap:prepared.faceMap,warnings:raw.warnings??[],targetReached:status==='CALCULATED'}};
}
/** Actual Calc host: exact live snapshot and archive recheck, separate worker result. */
export async function runPtsCalcContactDiagnostic({readState,readEngineeringSettings=()=>null,options,signal,workerFactory,run=runInWorker}){
 const state=readState(),settings=readEngineeringSettings(),frozen=structuredClone(options),prepared=previewPtsCalcContactDiagnostic(state,frozen,settings);
 if(prepared.status!=='READY')return prepared;
 try{
  const requestHash=await ptsIsoDiagnosticInputSha(prepared.request);
  const out=await run('pts-iso-solver-diagnostic',prepared.request,{signal,workerFactory});
  if(signal?.aborted)return invalid(state,'CANCELLED',['Contact diagnostic cancelled.'],'PTS_CONTACT_CANCELLED');
  const live=readState();if(live.analysisRevision!==state.analysisRevision||!prepared.snapshot.matches(live,readEngineeringSettings())||stable(live.archivedSourceSketch)!==prepared.archiveKey||stable(options)!==stable(frozen)||previewPtsCalcContactDiagnostic(live,frozen,readEngineeringSettings()).status!=='READY')
   return invalid(state,'STALE',['Model, authored station or diagnostic input changed during run.'],'PTS_CONTACT_STALE');
  if(out.receipt?.inputSha256!==requestHash||!same(out.receipt?.scope,prepared.request.scope)||!same(out.receipt?.engine,PTS_ISO_UPSTREAM)||out.receipt?.methodId!==prepared.request.methodId||out.receipt?.status!==out.status||out.engineeringQualified!==false)
   return invalid(state,'UNDEFINED',['Worker receipt does not bind the exact diagnostic request.'],'PTS_CONTACT_RECEIPT_MISMATCH');
  if(prepared.historyPlan){
   if(out.result?.status!==out.status)return invalid(state,'UNDEFINED',['Adaptive result status does not match the worker receipt.'],'PTS_CONTACT_RECEIPT_MISMATCH');
   const history=projectPtsHistoryReceipt(prepared.historyPlan,out.result);
   // Verify accepted physical frames only. A rejected final frame remains
   // trial evidence, never a result or predecessor. Preserve the usable prefix.
   let work=0,usable=true;
   const rawById=new Map((out.result?.results?.steps??[]).map(s=>[s.id,s]));
   for(const stage of history.acceptedStages){
    const raw=rawById.get(stage.id);
    const check=usable&&stage.usableForReplay&&raw?stageReceipt(raw,prepared.faceMap,work,prepared.request.input.geometry.nodes.map(n=>n.id).sort()):null;
    if(!check?.accepted){
     usable=false;stage.usableForReplay=false;
     history.issues.push(...(check?.issues??[stage.id+': incomplete or unverified accepted increment.']));
    }else work=check.totalDissipationNmm;
   }
   const usableIds=new Set(history.acceptedStages.filter(s=>s.usableForReplay).map(s=>s.id));
   history.lastVerifiedAcceptedStep=history.acceptedStages.filter(s=>s.usableForReplay).at(-1)?.id??null;
   for(const c of history.checkpoints)if(!usableIds.has(c.id)&&Object.hasOwn(history.checkpointFrames,c.id)){
    delete history.checkpointFrames[c.id];c.status='UNAVAILABLE';c.reason='Physical frame or preceding increment verification failed.';
   }
   if(history.verified&&history.checkpoints.some(c=>c.status!=='CALCULATED_DIAGNOSTIC'))history.status=usableIds.size?'PARTIAL_DIAGNOSTIC':'NO_ACCEPTED_HISTORY';
   const status=history.verified?history.status==='COMPLETE_DIAGNOSTIC'?'CALCULATED':'PARTIAL':'UNDEFINED';
   return {...out,status,result:{history,faceMap:prepared.faceMap},receipt:{...out.receipt,status,scopeBinding:'HOST_CHECKED_DIAGNOSTIC_SNAPSHOT'},engineeringQualified:false};
  }
  const projected=project(out,prepared);
  return {...projected,receipt:{...projected.receipt,scopeBinding:'HOST_CHECKED_DIAGNOSTIC_SNAPSHOT'},engineeringQualified:false};
 }catch(error){return invalid(state,isCancelled(error)?'CANCELLED':'UNDEFINED',[String(error?.message??error)],'PTS_CONTACT_WORKER_ERROR');}
}

/** SM08C: display-only typed projection of host-verified PTS contact evidence.
 * Native results, severity, source holds and engineering authority are unchanged.
 * The caller supplies a newly computed current request identity, not saved approval.
 */
import {PTS_ISO_UPSTREAM} from '../core/ptsIso3d/ptsIso3dApi.js';
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const nonnegative=x=>finite(x)&&x>=0;
const id=x=>typeof x==='string'&&x.length>0;
const vec=x=>Array.isArray(x)&&x.length===3&&x.every(finite);
const assertion=(ok,msg)=>{if(!ok)throw Error(msg);};
const quantity=(value,unit)=>({value,unit});
const absent=(unit,reason)=>({value:null,unit,reason});
const sha=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const norm=x=>Math.hypot(...x);
const nullable=(x,unit)=>{assertion(x==null||finite(x),'Nonfinite diagnostic quantity');return x==null?absent(unit,'Not reported by the solver'):quantity(x,unit);};
const key=(...x)=>JSON.stringify(x);
const empty=(status,reason)=>({schema:'pts-contact-inventory/v1',status,authority:'DIAGNOSTIC_ONLY_NO_ENGINEERING_RELEASE',engineeringQualified:false,reason,rows:[],stages:[],checkpoints:[],issues:[]});
function identity(out,current){
 const r=out?.receipt,s=r?.scope;
 assertion(r?.schema==='sa-pts-iso-receipt/v1'&&r?.scopeBinding==='HOST_CHECKED_DIAGNOSTIC_SNAPSHOT'&&r.authority==='DIAGNOSTIC_ONLY_NO_ENGINEERING_RELEASE'&&out.engineeringQualified===false&&r.engine?.commit===PTS_ISO_UPSTREAM.commit&&r.engine?.tree===PTS_ISO_UPSTREAM.tree&&sha(r.inputSha256),'No verified isolated host receipt.');
 assertion(s?.kind==='CALC_CONTACT_SNAPSHOT'&&s.sourceScope==='FULL_MODEL'&&s.id===s.fingerprint&&/^3DC-[0-9a-f]{16}$/.test(s.fingerprint)&&Number.isInteger(s.revision)&&s.revision>=0&&['Y','Z'].includes(s.upAxis)&&['contact-history','spatial-frame-3d'].includes(r.methodId),'Unsupported receipt scope.');
 if(!current||current.fingerprint!==s.fingerprint||current.revision!==s.revision||current.inputSha256!==r.inputSha256)return null;
 return {scope:s.fingerprint,revision:s.revision,method:r.methodId,inputSha256:r.inputSha256};
}
function mapFaces(faces){
 assertion(Array.isArray(faces)&&faces.length>0&&faces.length<=128,'Missing reviewed physical contact identities.');
 const m=new Map();
 for(const f of faces){
  assertion(id(f?.nodeId)&&id(f.rowId)&&['NEG','POS','BILATERAL'].includes(f.side)&&['X','Y','Z'].includes(f.axis)&&f.normalSign===(f.side==='POS'?-1:1)&&typeof f.bilateral==='boolean'&&f.bilateral===(f.side==='BILATERAL')&&nonnegative(f.gapMm)&&nonnegative(f.frictionCoefficient)&&f.frictionCoefficient<=1&&f.id===key(f.nodeId,f.rowId,f.side)&&!m.has(f.id),'Invalid or duplicate face identity.');
  m.set(f.id,f);
 }
 return m;
}
const control=f=>({nodeId:f.nodeId,rowId:f.rowId,side:f.side,axis:f.axis,field:'frictionModel'});
const entity=f=>({kind:'node',id:f.nodeId});
function base(binding,f,stageId,index,disposition){
 return {...binding,key:key(binding.inputSha256,stageId,index,f.id,disposition),surface:'Calc',stage:stageId,caseId:stageId,stageId,attemptIndex:index,currency:'CURRENT',
  entity:entity(f),workingEntity:entity(f),sourceEntity:null,authoredControl:control(f),owner:'Calc Contact diagnostic',
  link:{kind:'PTS_CONTACT_CONTROL',...binding,nodeId:f.nodeId,rowId:f.rowId,faceId:f.id,stageId,attemptIndex:index,readOnly:true},disposition};
}
function forceFields(f,q,t){
 assertion(q?.nodeId===f.nodeId&&finite(q.normalReactionN)&&vec(q.frictionGlobalN)&&['OPEN','NORMAL','STICK','SLIP'].includes(q.mode),'Malformed accepted contact record.');
 const limit=f.frictionCoefficient*Math.abs(q.normalReactionN);
 assertion(norm(q.frictionGlobalN)<=limit+1e-6,'Accepted friction exceeds reviewed bound.');
 if(q.frictionLimitN!=null)assertion(finite(q.frictionLimitN)&&Math.abs(q.frictionLimitN-limit)<=1e-6,'Reported friction bound mismatch.');
 assertion(q.slipGlobalMm==null||vec(q.slipGlobalMm),'Malformed accepted slip vector.');
 if(t)assertion(t.id===f.id&&t.nodeId===f.nodeId&&nonnegative(t.incrementalDissipationNmm),'Malformed accepted work record.');
 return {mode:q.mode,normalReaction:quantity(q.normalReactionN,'N'),frictionGlobal:quantity([...q.frictionGlobalN],'N'),frictionLimit:quantity(limit,'N'),clearance:nullable(q.clearanceMm,'mm'),
  slipGlobal:q.slipGlobalMm==null?absent('mm','Not reported for accepted increment'):quantity([...q.slipGlobalMm],'mm'),incrementDissipation:nullable(t?.incrementalDissipationNmm,'N·mm'),springEnergy:nullable(t?.tangentialSpringEnergyNmm??q.tangentialSpringEnergyNmm,'N·mm')};
}
function residualFields(r){
 for(const x of [r.forceResidualN,r.gapResidualMm])assertion(x==null||nonnegative(x),'Invalid diagnostic residual.');
 return {forceResidual:nullable(r.forceResidualN,'N'),gapResidual:nullable(r.gapResidualMm,'mm')};
}
function withheld(reason){return {normalReaction:absent('N',reason),frictionGlobal:absent('N',reason),frictionLimit:absent('N',reason),clearance:absent('mm',reason),slipGlobal:absent('mm',reason),incrementDissipation:absent('N·mm',reason),springEnergy:absent('N·mm',reason)};}
function indexRecords(list,faces){
 assertion(Array.isArray(list),'Missing contact evidence.');
 const map=new Map();for(const q of list){assertion(faces.has(q.id)&&faces.get(q.id).nodeId===q.nodeId&&!map.has(q.id),'Unknown or duplicate contact identity.');map.set(q.id,q);}
 return map;
}
function snapshotRows(out,binding,faces){
 const r=out.result,rows=[],stages=[],issues=[];
 assertion(Array.isArray(r.stages)&&Array.isArray(r.requestedStages)&&Array.isArray(r.failedStages),'Missing stage evidence.');
 const expected=new Set(r.requestedStages);assertion(expected.size===r.requestedStages.length&&r.requestedStages.every(id),'Duplicate stage');
 for(const [i,s] of r.stages.entries()){
  assertion(s.id===r.requestedStages[i]&&s.accepted===true,'Unverified accepted stage.');
  const contacts=indexRecords(s.contacts,faces),trans=indexRecords(s.transitions??[],faces);
  assertion(contacts.size===faces.size,'Accepted face coverage mismatch.');
  for(const [faceId,f] of faces)rows.push({...base(binding,f,s.id,i,'ACCEPTED_DIAGNOSTIC'),...forceFields(f,contacts.get(faceId),trans.get(faceId)),...residualFields({})});
  stages.push({id:s.id,attemptIndex:i,accepted:true,disposition:'ACCEPTED_DIAGNOSTIC',reason:null,freeResidual:nullable(s.freeResidualMax,'N'),totalDissipation:nullable(s.totalDissipationNmm,'N·mm')});
 }
 assertion(r.lastAcceptedStage===(stages.at(-1)?.id??null),'Last accepted identity mismatch.');
 for(const bad of r.failedStages){assertion(bad.id===r.requestedStages[stages.length]&&Array.isArray(bad.issues)&&bad.issues.every(id),'Malformed failed-stage evidence.');
  const reason=bad.issues.join('; ');
  stages.push({id:bad.id,attemptIndex:stages.length,accepted:false,disposition:'REJECTED_DIAGNOSTIC_ONLY',reason,totalDissipation:absent('N·mm','Rejected stage')});
  issues.push(issue(binding,bad.id,null,'PTS_STAGE_REJECTED',reason,'error',stages.length-1));}
 return {rows,stages,issues,checkpoints:r.requestedStages.map(target=>({id:target,status:r.stages.some(x=>x.id===target)?'CALCULATED_DIAGNOSTIC':'UNAVAILABLE'}))};
}
function issue(b,stage,f,code,message,nativeSeverity,index){
 return {...b,key:key(b.inputSha256,stage,index,f?.id??null,code,message),schemaVersion:'engineering-issue-v1',surface:'Calc',code,message,nativeSeverity,severity:nativeSeverity==='error'?'BLOCK':'WARNING',stage,caseId:stage,currency:'CURRENT',entity:f?entity(f):null,field:null,fields:[],owner:'Calc Contact diagnostic',table:null,evidence:{attemptIndex:index,faceId:f?.id??null},link:f?base(b,f,stage,index,'ISSUE').link:null};
}
function historyRows(h,binding,faces){
 assertion(h?.schema==='sa-pts-iso-history-receipt/v1'&&h.verified===true&&h.engineeringQualified===false&&h.authority==='DIAGNOSTIC_ONLY_NO_ENGINEERING_RELEASE'&&Array.isArray(h.acceptedStages)&&Array.isArray(h.trials)&&Array.isArray(h.checkpoints),'Missing verified accepted-history receipt.');
 const rows=[],stages=[],issues=[],accepted=new Map(),used=new Set();
 for(const s of h.acceptedStages){assertion(id(s.id)&&!accepted.has(s.id),'Duplicate accepted stage.');accepted.set(s.id,s);}
 let previous=null;
 for(const [i,t] of h.trials.entries()){
  assertion(id(t.id)&&typeof t.accepted==='boolean'&&t.referenceStep===previous&&finite(t.mechanicalFactor)&&finite(t.thermalFactor),'Unbound trial identity or predecessor.');
  const s=t.accepted?accepted.get(t.id):null;
  if(t.accepted){assertion(s&&!used.has(s.id)&&s.mechanicalFactor===t.mechanicalFactor&&s.thermalFactor===t.thermalFactor,'Accepted trial mapping mismatch.');used.add(s.id);previous=s.id;}
  const residuals=indexRecords(t.supports??[],faces),trans=s?indexRecords(s.transitions,faces):new Map();
  const checkpoint=h.checkpoints.find(c=>c.id===t.id);
  const frame=checkpoint?.status==='CALCULATED_DIAGNOSTIC'&&s?.usableForReplay===true?h.checkpointFrames?.[t.id]:null;
  const contacts=frame?indexRecords(frame.results?.contact?.records,faces):null;
  if(contacts)assertion(contacts.size===faces.size,'Incomplete checkpoint face coverage.');
  const reason=t.accepted?s.usableForReplay?'Accepted numerical increment':'Accepted but unqualified prefix; values withheld':String(t.stop??t.error??'Contact convergence not accepted');
  for(const [faceId,f] of faces){
   const res=residuals.get(faceId)??{},tr=trans.get(faceId);
   const q=contacts?.get(faceId)??(tr?{nodeId:tr.nodeId,normalReactionN:tr.normalReactionN,frictionGlobalN:tr.frictionGlobalN,mode:tr.to}:null);
   const values=s?.usableForReplay===true&&q?forceFields(f,q,tr):withheld(reason);
   rows.push({...base(binding,f,t.id,i,t.accepted?'ACCEPTED_INCREMENT':'REJECTED_DIAGNOSTIC_ONLY'),...values,...residualFields(res),mechanicalFactor:t.mechanicalFactor,thermalFactor:t.thermalFactor,reason,fullCheckpoint:Boolean(contacts)});
   for(const x of res.issues??[]){assertion(id(x.message),'Malformed residual issue.');issues.push(issue(binding,t.id,f,'PTS_CONTACT_RESIDUAL',x.message,t.accepted?'warning':'error',i));}
  }
  if(!t.accepted)issues.push(issue(binding,t.id,null,'PTS_STAGE_REJECTED',reason,'error',i));
  stages.push({id:t.id,attemptIndex:i,referenceStep:t.referenceStep,accepted:t.accepted,disposition:t.accepted?'ACCEPTED_INCREMENT':'REJECTED_DIAGNOSTIC_ONLY',mechanicalFactor:t.mechanicalFactor,thermalFactor:t.thermalFactor,reason,iterations:t.iterations??null,totalDissipation:s?.usableForReplay===true?nullable(s.totalDissipationNmm,'N·mm'):absent('N·mm',reason)});
 }
 assertion(used.size===accepted.size&&previous===(h.lastAcceptedStep??null),'Accepted history coverage mismatch.');
 return {rows,stages,issues,checkpoints:h.checkpoints.map(c=>({id:c.id,status:c.status,reason:c.reason??null}))};
}
/** Input is already independently verified host output. This layer refuses
 * malformed public evidence and only links the exact current input snapshot.
 * No raw frame, rejected displacement/reaction, or native result is returned. */
export function projectPtsContactIssueInventory(out,current){
 try{
  if(['HOLD','NOT_QUALIFIED','CANCELLED','STALE','UNDEFINED'].includes(out?.status))return empty(out.status,'No current accepted host result.');
  const b=identity(out,current);if(!b)return empty('HISTORICAL','Input, controls or model revision differs; values and links withheld.');
  const faces=mapFaces(out.result?.faceMap);
  const projection=out.result.history?historyRows(out.result.history,b,faces):snapshotRows(out,b,faces);
  return {...empty(out.status,null),...projection,binding:b};
 }catch(e){return empty('INVALID_RECEIPT',String(e?.message??e));}
}
/** Link resolution is read-only and requires the same current scope/hash.
 * The receiver must additionally check node + authored row still exists. */
export function isCurrentPtsContactLink(link,current){
 return link?.kind==='PTS_CONTACT_CONTROL'&&link.readOnly===true&&sha(link.inputSha256)&&link.scope===current?.fingerprint&&link.revision===current?.revision&&link.inputSha256===current?.inputSha256&&typeof current?.hasAuthoredFace==='function'&&current.hasAuthoredFace(link.nodeId,link.rowId,link.faceId)===true;
}

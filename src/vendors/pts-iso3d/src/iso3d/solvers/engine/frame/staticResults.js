import {resolveNozzleSource} from '../project/auxiliaryData.js';
import {combineWrenches,fromFrameReaction,toNozzleLoads} from '../equipment/wrench3d.js';
import {fromFrameMemberEnd} from '../equipment/memberEndWrench.js';
import {vendorInteraction} from '../equipment/nozzleEval.js';

const finite=Number.isFinite;
export function reactionSchedule(geometry,frames={}){
 const rows=[];
 for(const [caseId,frame] of Object.entries(frames)){
  for(const n of geometry?.nodes??[]){
   if(n.meta?.analysisDatum===true)continue;
   const r=frame?.results?.nodeResults?.[n.id];
   if(!r||!(r.fixed?.length||r.springs?.some(v=>v>0)||r.contacts?.length||r.reaction?.some(v=>Math.abs(v)>1e-8)))continue;
   try{const w=fromFrameReaction(frame,geometry,n.id);rows.push({caseId,nodeId:n.id,status:frame.status,...w,contactStates:(r.contacts??[]).map(c=>({id:c.id,mode:c.mode,active:c.active})),boundaryOwners:frame.results?.boundaryOwnerReactions?.[n.id]??null});}
   catch(e){rows.push({caseId,nodeId:n.id,status:'PARTIAL',pointMm:[n.x,n.y,n.z],forceN:null,momentNmm:null,warning:e.message});}
  }
 }
 return rows;
}
// Signed arithmetic of available support wrenches; never combine scalar stress peaks.
// A result can be useful without being a newly solved equilibrium state.
export function evaluateReactionCombination({geometry,frames={},nodeId,memberId,end,loadSource,terms=[],pointMm,orientation,allowables,interactionMethod='max'}={}){
 const member=loadSource==='MEMBER_END'?geometry?.segments?.find(s=>s.id===memberId):null,selectedNode=member?(end==='START'?member.startNodeId:member.endNodeId):nodeId;
 const n=geometry?.nodes?.find(n=>n.id===selectedNode),point=pointMm??(n?[n.x,n.y,n.z]:null);
 const warnings=[],used=[];
 if(!n||!Array.isArray(terms)||!terms.length)return {status:'UNDEFINED',warnings:['Select a node and at least one load-case term.'],wrench:null};
 for(const t of terms){
  if(!finite(t.factor)){warnings.push('Invalid factor for '+t.caseId);continue;}
  // An explicit zero factor remains a valid zero wrench on an existing connection.
  try{const frame=frames[t.caseId];if(t.factor!==0&&frame?.results?.contact?.converged===false)throw Error('Nonconverged contact iterate is not the requested full-case wrench.');const wrench=loadSource==='MEMBER_END'?fromFrameMemberEnd(frame,geometry,memberId,end):fromFrameReaction(frame,geometry,nodeId);
   if(frame.status!=='CALCULATED')warnings.push(t.caseId+': partial frame result.');
   used.push({factor:t.factor,wrench,caseId:t.caseId});
  }catch(e){warnings.push(t.caseId+': '+e.message);}
 }
 if(!used.length)return {status:'UNDEFINED',warnings,wrench:null};
 if(used.length>1&&used.some(t=>frames[t.caseId]?.results?.contact?.records?.length))warnings.push('Arithmetic of independently solved contact states is not a new static equilibrium state.');
 const wrench=combineWrenches(used,point);
 // Mechanical wrench coverage is independent of local vendor assessment coverage.
 const wrenchComplete=used.length===terms.length&&!warnings.length;
 let local=null,vendor=null;
 if(orientation)try{local=toNozzleLoads(wrench,point,orientation);vendor=vendorInteraction(local,allowables,interactionMethod);}catch(e){warnings.push(e.message);}
 if(orientation&&vendor?.missing?.length)warnings.push('Missing vendor allowable components: '+vendor.missing.join(', '));
 const status=vendor?.status==='EXCEEDS'?'FAILED':warnings.length||orientation&&(!vendor||vendor.status!=='WITHIN')?'PARTIAL':'CALCULATED';
 return {status,warnings,wrench,wrenchComplete,local,vendor,terms:used.map(t=>({caseId:t.caseId,factor:t.factor})),basis:loadSource==='MEMBER_END'?'SIGNED_MEMBER_END_WRENCH_ARITHMETIC':'SIGNED_SUPPORT_WRENCH_ARITHMETIC'};
}
export function rackScheduleRows(result={}){
 const rows=[],append=(caseId,groups,status)=>{for(const g of Object.values(groups??{}))rows.push({caseId,groupId:g.id,stationMm:g.stationMm,elevationMm:g.elevationMm,status,forceN:g.pipeOnRackForceN??g.forceN.map(v=>-v),momentNmm:g.pipeOnRackMomentNmm??g.momentNmm.map(v=>-v),contributors:g.contributors?.length??0,...(g.supportKind==='CANTILEVER'?{supportKind:g.supportKind,referenceYmm:g.referenceYmm,contributions:(g.contributors??[]).map(({lineId,nodeId,leverArmMm})=>({lineId,nodeId,leverArmMm}))}:{})});};
 append('BASE',result.supportGroups,result.status??'BASE');
 for(const c of Object.values(result.caseSet?.cases??{}))append(c.id,c.supportGroups,c.status);
 return rows;
}
export function rackScheduleCsv(rows=[]){
 const cell=v=>{if(v==null)return '';if(typeof v==='number')return finite(v)?String(v):'';const s=String(v),safe=/^[=+\-@\t\r]/.test(s)?"'"+s:s;return '"'+safe.replaceAll('"','""')+'"';};
 return ['Case,Support,Station mm,Elevation mm,Status,Fx N,Fy N,Fz N,Mx Nm,My Nm,Mz Nm,Contributors,Reference Y mm,Support kind',...rows.map(r=>[r.caseId,r.groupId,r.stationMm,r.elevationMm,r.status,...r.forceN,...r.momentNmm.map(v=>v/1000),r.contributors,r.referenceYmm??0,r.supportKind??'BENT'].map(cell).join(','))].join('\r\n');
}

export function equipmentSchedule(geometry,frames,definitions=[],caseIds=Object.keys(frames),auxiliaryData){
 const rows=[],warnings=[],ids=new Set();
 if(!Array.isArray(definitions))return {rows,warnings:['Equipment definitions must be an array.']};
 for(const raw of definitions){
  const resolved=resolveNozzleSource(raw,auxiliaryData),d=resolved.definition;
  if(!d?.id||ids.has(d.id)){warnings.push('Missing or duplicate equipment connection ID.');continue;}ids.add(d.id);
  const groups=d.combinations??caseIds.map(caseId=>({id:caseId,terms:[{caseId,factor:1}]})),used=new Set();
  if(!Array.isArray(groups)){warnings.push(d.id+': invalid combination list.');continue;}
  for(const c of groups){
   if(!c?.id||used.has(c.id)){warnings.push(d.id+': missing or duplicate combination ID.');continue;}used.add(c.id);
   try{const result=evaluateReactionCombination({geometry,frames,nodeId:d.nodeId,memberId:d.memberId,end:d.end,loadSource:d.loadSource,terms:c.terms,pointMm:d.pointMm,orientation:d.orientation,allowables:d.allowables,interactionMethod:d.interactionMethod});
    const w=[...result.warnings,...resolved.warnings];let status=resolved.warnings.length&&result.status==='CALCULATED'?'PARTIAL':result.status;
    if(!d.orientation){w.push('No local nozzle orientation supplied; global wrench only.');if(status==='CALCULATED')status='PARTIAL';}
    if(!String(d.allowableSource??'').trim()&&result.vendor){w.push('Vendor allowable source unspecified; numerical interaction only.');if(status==='CALCULATED')status='PARTIAL';}
    if(!d.interactionMethod&&result.vendor){w.push('Interaction method unspecified; maximum component ratio shown only.');if(status==='CALCULATED')status='PARTIAL';}
    rows.push({...result,id:d.id,combinationId:c.id,nodeId:d.nodeId,allowableSource:d.allowableSource??null,auxiliarySource:d.auxiliarySource??null,loadSource:d.loadSource??'NODE_REACTION',memberId:d.memberId??null,end:d.end??null,status,warnings:w});
   }catch(e){rows.push({id:d.id,combinationId:c.id,nodeId:d.nodeId,status:'PARTIAL',wrench:null,warnings:[e.message]});}
  }
 }return {rows,warnings};
}
export function* signedReactionCsvRows(rows=[]){
 const cell=v=>{if(v==null)return '';if(typeof v==='number')return finite(v)?String(v):'';const s=String(v);return '"'+(/^[=+\-@\t\r]/.test(s)?"'"+s:s).replaceAll('"','""')+'"';};
 yield 'Case,Node,Status,X mm,Y mm,Z mm,Fx N,Fy N,Fz N,Mx Nmm,My Nmm,Mz Nmm,Convention';
 for(const r of rows)yield [r.caseId,r.nodeId,r.status,...(r.pointMm??[null,null,null]),...(r.forceN??[null,null,null]),...(r.momentNmm??[null,null,null]),r.source??'PIPE_ON_EQUIPMENT'].map(cell).join(',');
}

export function signedReactionCsv(rows=[]){return [...signedReactionCsvRows(rows)].join('\r\n');}

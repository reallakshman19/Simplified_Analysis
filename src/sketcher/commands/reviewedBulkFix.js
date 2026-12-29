import {previewEngineeringBatch,commitEngineeringBatch} from './engineeringTable.js';
import {buildSupportReview,createSupportDecision,applyReviewedSupports} from './supportMapper.js';
import {previewBulkSupportReview,commitBulkSupportReview} from './bulkSupportReview.js';
import {planAutoConnect,applyAutoConnect} from '../topology/repairPlan.js';
import {commitAutoConnect} from './professionalDraftingCommands.js';
import {draftingCommandCommit} from './draftingCommandCommit.js';
import {missingEngineeringCandidates,prepareMissingEngineering,commitMissingEngineering} from './bulkMissingEngineering.js';
import {connectionIndex} from './connectionIndex.js';

const basis=(s,up)=>({nodes:s.nodes,segments:s.segments,sourceModel:s.sourceModel,revision:s.modelRevision,epoch:s.interactionEpoch,up});
export function bulkFixCurrent(s,p,up){
 return !!p&&s.interactionMode!=='view'&&p.nodes===s.nodes&&p.segments===s.segments&&p.sourceModel===s.sourceModel&&p.revision===s.modelRevision&&p.epoch===s.interactionEpoch&&p.up===up;
}
const requestFor=(config,ids)=>config.kind==='process'?{ids,source:'file',mode:'fill'}:{ids,source:'manual',mode:'overwrite',values:{schedule:config.schedule}};
const issueFor=kind=>kind==='process'?['OPERATING_REVIEW']:['sections','missingSections'].includes(kind)?['SECTION_REQUIRED']:['supports','springs'].includes(kind)?['ANALYSIS_SOURCE_SUPPORT_CUSTODY','ANALYSIS_SOURCE_MECHANICS_HOLD','ANALYSIS_AUTHORED_SUPPORT_HOLD']:['DISCONNECTED_GROUPS','DISCONNECTED_NODE'];
const candidate=(id,kind,entities,detail,eligible,reason=null,keys=null)=>({id,kind,entities,detail,eligible,reason,keys,relatedIssueCodes:issueFor(kind)});
// Discovery is explicit, bounded by the existing owner commands. No edit or
// inferred mechanics. Source support station is selected as one unit; final
// compound projection is checked by the original bulk support owner.
export function scanBulkFix(s,config,up){
 const state=basis(s,up),{kind}=config,rows=[];
 if(s.interactionMode==='view')return {...state,config,rows,message:'View mode: no fix candidates may be staged.'};
 if(kind==='process'||kind==='sections'){
  for(const m of s.segments){
   if(kind==='process'&&!m.properties?.sourceProcess)continue;
   const p=previewEngineeringBatch(s,requestFor(config,[m.id]));
   rows.push(candidate(m.id,kind,[{kind:'member',id:m.id}],p.ok?p.changes.map(c=>c.field+': '+(c.before??'blank')+' → '+c.after).join('; '):'No validated change',p.ok,p.ok?null:p.errors.join('; ')));
  }
 }else if(['missingSections','springs'].includes(kind)){
  for(const [id,r] of missingEngineeringCandidates(s,config,up))rows.push(candidate(id,kind,[{kind:kind==='springs'?'node':'member',id}],r.detail??'No validated change',r.eligible,r.reason));
 }else if(kind==='supports'){
  const groups=new Map();for(const r of buildSupportReview(s,up)){const id=JSON.stringify(r.nodeId?['station',r.nodeId]:['source row',r.key]);if(!groups.has(id))groups.set(id,[]);groups.get(id).push(r);}
  for(const [id,rs] of groups){
   const pending=rs.filter(r=>!r.decision);if(!pending.length)continue;
   let reason=null;try{for(const r of pending){if(!r.live||r.stale)throw Error('Unattached or stale source row; individual review required.');createSupportDecision(r,'accept');}}catch(e){reason=e.message;}
   rows.push(candidate(id,kind,rs[0].nodeId?[{kind:'node',id:rs[0].nodeId}]:[],pending.map(r=>r.label+' / '+r.recordId+' #'+(r.index+1)+' '+r.kind).join('; '),!reason,reason,pending.map(r=>r.key)));
  }
 }else if(kind==='topology'){
  const p=planAutoConnect({...s,toleranceMm:config.toleranceMm});
  for(const row of [...p.pairs,...p.rejected])rows.push(candidate(row.id,kind,[{kind:'node',id:row.keep},{kind:'node',id:row.drop}],row.drop+' → '+row.keep+' · '+row.distanceMm.toPrecision(6)+' mm',!row.reason,row.reason));
  return {...state,config:structuredClone(config),rows,message:p.reason,plan:p};
 }
 return {...state,config:structuredClone(config),rows,message:rows.length?'Select candidates then preview the exact owner transaction.':'No candidate rows.'};
}
function sectionDiff(s,p){
 const idx=connectionIndex(s.segments),out=[];
 for(const edit of p.replacements){
  const m=idx.byId.get(edit.id),a=m?.properties??{},b=edit.segments[0].properties??{};
  for(const field of ['od_mm','wall_mm']){const before=a.pipe?.[field]??a[field]??null,after=b.pipe?.[field]??b[field]??null;if(before!==after)out.push({id:edit.id,field,before,after});}
 }
 return out;
}
export function previewBulkFix(s,scan,ids,up){
 if(!bulkFixCurrent(s,scan,up)||!Array.isArray(ids)||!ids.length||new Set(ids).size!==ids.length)return {ok:false,message:'Missing/stale scan or invalid selection. Scan again.'};
 const byId=new Map(scan.rows.map(r=>[r.id,r])),chosen=ids.map(id=>byId.get(id));
 if(chosen.some(r=>!r?.eligible))return {ok:false,message:'Select only eligible candidates; no edits.'};
 const config=scan.config;let owner,changes;
 if(config.kind==='process'||config.kind==='sections'){
  owner=previewEngineeringBatch(s,requestFor(config,ids));if(!owner.ok)return {ok:false,message:owner.errors.join('; ')};
  changes=[...owner.changes,...(config.kind==='sections'?sectionDiff(s,owner):[])];
 }else if(['missingSections','springs'].includes(config.kind)){
  owner=prepareMissingEngineering(s,config,up,ids);if(!owner)return {ok:false,message:'Selected exact engineering fix is stale or no longer eligible.'};changes=owner.changes;
 }else if(config.kind==='supports'){
  owner=previewBulkSupportReview(s,chosen.flatMap(r=>r.keys),'accept',up);if(!owner.ok)return {ok:false,message:owner.error};
  changes=owner.changes.map(c=>({id:c.nodeId,sourceRow:c.key,field:'source decision',before:'pending',after:c.action+' '+c.kind}));
  const before=applyReviewedSupports(s,up),after=applyReviewedSupports({...s,sourceModel:owner.sourceModel},up);
  for(const id of new Set(owner.changes.map(c=>c.nodeId))){
   for(const field of ['supportType','restraint','gap_mm','frictionFactor','spring_N_per_mm','bilateralVerticalAxis']){
    const a=before.nodes[id]?.[field]??null,b=after.nodes[id]?.[field]??null;
    if(JSON.stringify(a)!==JSON.stringify(b))changes.push({id,field:'transfer projection · '+field,before:a,after:b});
   }
  }
 }else if(config.kind==='topology'){
  owner=scan.plan;const result=applyAutoConnect(owner,s,ids);if(!result.ok)return {ok:false,message:result.reason};
  changes=result.pairs.flatMap(r=>[{id:r.drop,field:'node connection',before:s.nodes[r.drop].pos,after:'Removed; retained '+r.keep+' at '+s.nodes[r.keep].pos.join(' / ')},{id:r.dropMember,field:'connected end',before:r.drop,after:r.keep}]);
  changes.push({id:null,field:'connected groups',before:result.groupCountBefore,after:result.groupCountAfter});
 }else return {ok:false,message:'Unknown owner.'};
 return {...basis(s,up),ok:true,scan,ids:[...ids],owner,changes};
}
export function commitBulkFix(s,p,up){
 if(!p?.ok||!bulkFixCurrent(s,p,up))return null;
 const q=previewBulkFix(s,p.scan,p.ids,up);if(!q.ok||JSON.stringify(q.changes)!==JSON.stringify(p.changes))return null;
 const kind=p.scan.config.kind;
 if(kind==='process'||kind==='sections')return commitEngineeringBatch(s,q.owner);
 if(['missingSections','springs'].includes(kind))return commitMissingEngineering(s,q.owner);
 if(kind==='supports')return commitBulkSupportReview(s,q.owner,up);
 if(kind==='topology'){const tx=draftingCommandCommit(s,commitAutoConnect(s,q.owner,p.ids));return tx.nodes&&tx.segments&&tx.history?tx:null;}
 return null;
}

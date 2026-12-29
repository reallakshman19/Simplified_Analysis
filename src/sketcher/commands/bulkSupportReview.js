import {buildSupportReview,createSupportDecision,applyReviewedSupports,SUPPORT_PROFILE_VERSION} from './supportMapper.js';
import {appendHistory} from './historyRetention.js';
export function previewBulkSupportReview(s,keys,action,up){
 if(s.interactionMode==='view'||!['accept','leave'].includes(action)||!keys.length||new Set(keys).size!==keys.length)return {ok:false,error:'Select unique source support rows in Edit mode.'};
 const all=buildSupportReview(s,up),rows=new Map(all.map(r=>[r.key,r])),mapping=s.sourceModel?.supportMapping??{profile:SUPPORT_PROFILE_VERSION,rules:[],decisions:{}};
 const decisions={...mapping.decisions},changes=[];let target=null;
 try{
 for(const key of keys){target=key;const r=rows.get(key);if(!r||r.stale||r.decision)throw Error('Missing, stale or previously reviewed row: '+key);
 const d=createSupportDecision(r,action);decisions[key]=d;changes.push({key,label:r.label,recordId:r.recordId,rowIndex:r.index,nodeId:r.nodeId,kind:r.kind,action,binding:r.binding});}
 const sourceModel={...s.sourceModel,supportMapping:{...mapping,decisions}};
 if(action==='accept'){
 const projection=applyReviewedSupports({...s,sourceModel},up);
 const accepted=new Set(projection.projected.flatMap(p=>p.rows.map(r=>JSON.stringify([r.recordId,r.row-1]))));
 target=changes.find(c=>!accepted.has(c.key))?.key??null;
 if(target)throw Error('At least one station has unreviewed compound or unsupported mechanics. Review individually; no partial apply.');
 }
 return {ok:true,keys:[...keys],action,up,changes,sourceModel,nodes:s.nodes,segments:s.segments,oldSource:s.sourceModel,revision:s.modelRevision,epoch:s.interactionEpoch};
 }catch(e){return {ok:false,error:e.message,issues:target?[{id:target,field:'source support law',message:e.message}]:[]};}
}
export function supportPreviewCurrent(s,p,up){
 return !!p?.ok&&s.interactionMode!=='view'&&p.up===up&&p.nodes===s.nodes&&p.segments===s.segments&&p.oldSource===s.sourceModel&&p.revision===s.modelRevision&&p.epoch===s.interactionEpoch;
}
export function commitBulkSupportReview(s,p,up){
 if(!supportPreviewCurrent(s,p,up))return null;
 const q=previewBulkSupportReview(s,p.keys,p.action,up);if(!q.ok||JSON.stringify(p.changes)!==JSON.stringify(q.changes))return null;
 return {sourceModel:q.sourceModel,history:{past:appendHistory(s.history.past,{nodes:s.nodes,segments:s.segments,sourceModel:s.sourceModel},s.historyLimit),future:[]}};
}

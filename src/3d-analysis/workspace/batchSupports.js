import {supportKind} from '../model/supportPresets.js';
import {applySupportEdit} from '../store/supportEdits.js';

// Retain explicit restraint and specialist data when the requested type is unchanged.
// Type changes intentionally follow the single-node editor's engineering semantics.
export function planSupportBatch(nodes,ids,patch){
 const selected=[...new Set(ids)].filter(id=>Object.hasOwn(nodes,id));
 const changes=[],warnings=[];
 for(const id of selected){
  const before=nodes[id],edit={...patch};
  if(Object.hasOwn(edit,'type')){
   const current=supportKind(before.supportType)||supportKind(before.type);
   const requested=supportKind(edit.type);
   if(edit.type!==''&&!requested){warnings.push(`${id}: unknown support type; no change.`);continue;}
   if(current===requested)delete edit.type;
  }
  if(!Object.keys(edit).length)continue;
  const after=applySupportEdit(before,edit);
  if(JSON.stringify(before)===JSON.stringify(after))continue;
  if(before.nozzle&&!after.nozzle)warnings.push(`${id}: nozzle data will be removed by the support type change.`);
  if(before.imposedMovement_in&&!after.imposedMovement_in)warnings.push(`${id}: imposed anchor movement will be removed by the support type change.`);
  changes.push({id,after});
 }
 return {changes,warnings,selectedCount:selected.length};
}
export function applySupportBatch(nodes,ids,patch){
 const plan=planSupportBatch(nodes,ids,patch);
 if(!plan.changes.length)return nodes;
 return {...nodes,...Object.fromEntries(plan.changes.map(({id,after})=>[id,after]))};
}

export function changedColorSlots(index,oldIds,newIds){
 const slots=new Set();
 for(const id of oldIds)if(!newIds.has(id)&&index.has(id))slots.add(index.get(id));
 for(const id of newIds)if(!oldIds.has(id)&&index.has(id))slots.add(index.get(id));
 return [...slots];
}

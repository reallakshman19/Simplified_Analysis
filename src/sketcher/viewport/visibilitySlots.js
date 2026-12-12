// Null scope means all visible. Instance IDs never renumber on isolation.
export function visibilityChangedSlots(index,previous,next){
 if(previous===next)return [];
 if(previous==null||next==null){const restricted=previous??next;return [...index].filter(([id])=>!restricted.has(id)).map(([,slot])=>slot);}
 const slots=[];
 for(const id of previous)if(!next.has(id)&&index.has(id))slots.push(index.get(id));
 for(const id of next)if(!previous.has(id)&&index.has(id))slots.push(index.get(id));
 return slots;
}
export function visibleInstance(id,scope){return scope==null||scope.has(id);}

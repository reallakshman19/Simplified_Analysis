// Bound candidate construction before allocating label objects or texture work.
// Individual selections always lead; only live IDs are considered.
export function takeLiveLabels(ids,primary,lookup,limit){
 const out=[],seen=new Set(),cap=Number.isSafeInteger(limit)&&limit>0?limit:Infinity;
 for(const id of [primary]){const value=id&&lookup(id);if(value){out.push(value);seen.add(id);}}
 for(const id of ids){if(out.length>=cap)break;if(seen.has(id))continue;const value=lookup(id);if(value){out.push(value);seen.add(id);}}
 return out;
}

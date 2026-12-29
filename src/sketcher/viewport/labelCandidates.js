// Bound candidate construction before allocating label objects or texture work.
// Individual selections always lead; only live IDs are considered.
export function takeLiveLabels(ids,primary,lookup,limit){
 const out=[],seen=new Set(),cap=Number.isSafeInteger(limit)&&limit>0?limit:Infinity;
 for(const id of [primary]){const value=id&&lookup(id);if(value){out.push(value);seen.add(id);}}
 for(const id of ids){if(out.length>=cap)break;if(seen.has(id))continue;const value=lookup(id);if(value){out.push(value);seen.add(id);}}
 return out;
}

// Preserve the old first-in-order and selected-primary priority semantics.
// At a bounded budget no later ordinary item can enter the output. Append a
// live primary beyond that prefix, so limitViewportLabels can prioritize it.
export function boundedNodeCandidates(nodes,primary,limit){
 if(!Number.isSafeInteger(limit)||limit<=0)return Object.entries(nodes);
 const rows=[];let found=false;for(const id in nodes){if(!Object.hasOwn(nodes,id))continue;if(rows.length>=limit+1)break;rows.push([id,nodes[id]]);if(id===primary)found=true;}
 if(!found&&primary&&Object.hasOwn(nodes,primary))rows.push([primary,nodes[primary]]);
 return rows;
}
export function boundedSegmentCandidates(segments,primary,lookup,limit){
 if(!Number.isSafeInteger(limit)||limit<=0||segments.length<=limit)return segments;
 const rows=segments.slice(0,limit+1);if(primary&&!rows.some(s=>s.id===primary)){const s=lookup(primary);if(s)rows.push(s);}return rows;
}

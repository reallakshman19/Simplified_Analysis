import {entryLayout,entryDirtySlots,recordEntryTransition} from './renderIndex.js';
// Stable spatial leaf membership for an immutable topology. Coordinate-only edits
// update their existing slots; conservative bounds may grow until topology changes.
export function buildSpatialChunks(entries,position,capacity){
 if(!entries.length)return {chunks:[],slots:new Map(),entries,layout:entryLayout(entries),capacity};
 if(!Number.isSafeInteger(capacity)||capacity<=0)capacity=entries.length;
 const chunks=[],slots=new Map(),points=entries.map((e,i)=>({i,p:position(e)}));
 function split(list){
  if(list.length<=capacity){const k=chunks.length;chunks.push(list.map(({i},j)=>{slots.set(i,[k,j]);return entries[i];}));return;}
  const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
  for(const {p} of list)for(let k=0;k<3;k++){lo[k]=Math.min(lo[k],p[k]);hi[k]=Math.max(hi[k],p[k]);}
  const axis=[0,1,2].reduce((a,b)=>hi[b]-lo[b]>hi[a]-lo[a]?b:a,0);
  list.sort((a,b)=>a.p[axis]-b.p[axis]||a.i-b.i);
  const middle=list.length>>1;split(list.slice(0,middle));split(list.slice(middle));
 }
 split(points);return {chunks,slots,entries,layout:entryLayout(entries),capacity};
}
export function updateSpatialChunks(entries,position,capacity,previous){
 const effective=Number.isSafeInteger(capacity)&&capacity>0?capacity:entries.length;
 if(!previous||previous.layout!==entryLayout(entries)||previous.capacity!==effective)return buildSpatialChunks(entries,position,effective);
 if(previous.entries===entries)return previous;
 const dirty=entryDirtySlots(previous.entries,entries);
 if(!dirty)return buildSpatialChunks(entries,position,effective);
 const chunks=previous.chunks.slice(),touched=new Map();
 for(const i of dirty){
  const [k,j]=previous.slots.get(i);if(!touched.has(k)){chunks[k]=chunks[k].slice();touched.set(k,[]);}touched.get(k).push(j);
  chunks[k][j]=entries[i];
 }
 for(const [k,slots] of touched)recordEntryTransition(previous.chunks[k],chunks[k],slots);
 return {...previous,entries,chunks};
}

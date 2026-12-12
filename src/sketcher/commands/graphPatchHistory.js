import {swapNodePatch} from './nodePatchHistory.js';
// Sparse mixed topology/coordinate transaction. A splice keeps the original
// array order and the node patch records newly created nodes as null.
export function swapGraphPatch(nodes,segments,entry){
  let nextSegments,inverse;
  if(entry.spanPatches){
    nextSegments=segments.slice();const inversePatches=[];
    for(const patch of entry.spanPatches){const {index,removeIds,insertSegments}=patch;const removed=nextSegments.slice(index,index+removeIds.length);
      if(index<0||index>nextSegments.length||removed.length!==removeIds.length||removed.some((s,i)=>s.id!==removeIds[i]))return null;
      nextSegments.splice(index,removeIds.length,...insertSegments);
      inversePatches.unshift({index,removeIds:insertSegments.map(s=>s.id),insertSegments:removed});
    }
    inverse={spanPatches:inversePatches};
  }else if(entry.spanPatch){
    const {index,removeIds,insertSegments}=entry.spanPatch;
    const removed=segments.slice(index,index+removeIds.length);
    if(index<0||removed.length!==removeIds.length||removed.some((s,i)=>s.id!==removeIds[i]))return null;
    nextSegments=[...segments.slice(0,index),...insertSegments,...segments.slice(index+removeIds.length)];
    inverse={spanPatch:{index,removeIds:insertSegments.map(s=>s.id),insertSegments:removed}};
  }else if(entry.segmentReplacements){
    const replacements=entry.segmentReplacements,previous={};
    nextSegments=segments.map(s=>{
      if(!Object.hasOwn(replacements,s.id))return s;
      previous[s.id]=s;return replacements[s.id];
    });
    if(Object.keys(previous).length!==Object.keys(replacements).length)return null;
    inverse={segmentReplacements:previous};
  }else return null;
  const restored=swapNodePatch(nodes,{nodePatch:entry.nodePatch||{}});
  return {nodes:restored.nodes,segments:nextSegments,inverse:{...restored.inverse,...inverse}};
}

import {previewTransform,commitTransform} from './transformPreview.js';
// Typed absolute coordinates share the rigid closure used by pointer dragging.
export function moveNodeToPosition(state,nodeId,position){
 const old=state.nodes[nodeId]?.pos;
 if(!old||!Array.isArray(position)||position.length!==3||!position.every(Number.isFinite))return null;
 const scoped={...state,selectedNodeId:nodeId,selectedSegmentId:null,selectedItems:{nodes:[],segments:[]}};
 const preview=previewTransform(scoped,{kind:'translate',delta:position.map((x,i)=>x-old[i]),preserveRigid:true,source:'typed-coordinate'});
 if(!preview)return null;
 const next=commitTransform(scoped,preview);
 return next?{next,affected:preview.result.moved,supportIds:preview.supportIds}:null;
}

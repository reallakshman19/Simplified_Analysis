const nodeKeys=new Set(['Home','End','PageUp','PageDown']);
export const isSketcherNodeKey=key=>nodeKeys.has(key);
const collator=new Intl.Collator('en',{numeric:true,sensitivity:'base'});
export function nextSketcherNode(nodes,selected,key,scopeIds=null,order='NATURAL'){
 if(!nodeKeys.has(key))return null;
 const scope=scopeIds?new Set(scopeIds):null,ids=Object.keys(nodes).filter(id=>!scope||scope.has(id));
 if(order!=='MODEL')ids.sort((a,b)=>collator.compare(a,b)||a.localeCompare(b));
 if(!ids.length)return null;
 if(key==='Home')return ids[0];if(key==='End')return ids.at(-1);
 const at=ids.indexOf(selected);return ids[at<0?0:Math.max(0,Math.min(ids.length-1,at+(key==='PageUp'?-1:1)))];
}
export const isTextEditing=e=>!!e.target?.closest?.('input,textarea,select,[contenteditable]:not([contenteditable="false"])');

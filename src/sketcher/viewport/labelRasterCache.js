// Immutable painted label canvases, shared across remounts. GPU textures are
// owned/disposed by each SpriteLabel; only the bitmap is kept in a bounded LRU.
export function createLabelRasterCache({maxEntries=256,maxBytes=8*1024*1024}={}){
 const items=new Map();let bytes=0;
 return {
  get(key,paint){const found=items.get(key);if(found){items.delete(key);items.set(key,found);return found.canvas;}
   const canvas=paint(),size=canvas.width*canvas.height*4;
   if(size<=maxBytes&&maxEntries>0){while(items.size>=maxEntries||bytes+size>maxBytes){const k=items.keys().next().value;if(k===undefined)break;bytes-=items.get(k).size;items.delete(k);}items.set(key,{canvas,size});bytes+=size;}return canvas;
  },
  stats(){return {entries:items.size,bytes};}
 };
}

const PNG=/^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]*={0,2}$/;
/** Structural validation for persisted data. Browser capture also requires successful image decode. */
export function validPng(dataUrl){
 if(!PNG.test(dataUrl??''))return false;
 try{const data=atob(dataUrl.slice(dataUrl.indexOf(',')+1)),u32=i=>((data.charCodeAt(i)*256+data.charCodeAt(i+1))*256+data.charCodeAt(i+2))*256+data.charCodeAt(i+3);let i=8,header=false,pixels=false;
  while(i+12<=data.length){const length=u32(i),type=data.slice(i+4,i+8),end=i+12+length;if(end>data.length)return false;
   if(!header){if(type!=='IHDR'||length!==13||!(u32(i+8)>0)||!(u32(i+12)>0))return false;header=true;}
   if(type==='IDAT'&&length>0)pixels=true;
   if(type==='IEND')return length===0&&pixels&&end===data.length;
   i=end;
  }return false;
 }catch{return false;}
}
export async function decodePicture(dataUrl){if(!validPng(dataUrl))return false;try{const image=new Image();image.src=dataUrl;await image.decode();return image.naturalWidth>0&&image.naturalHeight>0;}catch{return false;}}
export function pictureRecord({dataUrl,legend,revision,inputs,mode,scope}){if(!validPng(dataUrl)||!Number.isInteger(revision)||!Array.isArray(inputs))return null;return {mimeType:'image/png',dataUrl,caption:`${scope?'Current view':'Isometric model'} — ${mode}`,legend:[legend.title,...legend.items.map(i=>`${i.label} (${i.color})`),legend.note].filter(Boolean),revision,inputs,...(scope?{scope}: {})};}
export function reportPicture(picture,revision,inputs){if(!picture||picture.revision!==revision||!Array.isArray(inputs)||picture.inputs.length!==inputs.length||!picture.inputs.every((v,i)=>v===inputs[i])||!validPng(picture.dataUrl))return null;const {inputs:ignored,...publicPicture}=picture;return publicPicture;}
export function pictureMarkdown(p){return p&&validPng(p.dataUrl)?`\n## Model picture\n\n![${p.caption}](${p.dataUrl})\n\n${p.caption}\n\n${p.scope?`View scope: ${JSON.stringify(p.scope)}\n\n`:''}${p.legend.map(x=>`- ${x}`).join('\n')}\n`:'';}

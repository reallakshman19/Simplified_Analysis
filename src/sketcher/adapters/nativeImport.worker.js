import {validateNativeSketch} from './nativeSketchFile.js';
import {stagedToSketch} from './stagedToSketch.js';
self.onmessage=async({data})=>{
 try{
  const document=JSON.parse(await data.file.text());
  if(document.schema==='inputxml-managed-stage/v1'){self.postMessage({kind:'staged',document:stagedToSketch(document)});return;}
  validateNativeSketch(document);self.postMessage({kind:'native',document});
 }catch(error){self.postMessage({error:error?.message||String(error)});}
};

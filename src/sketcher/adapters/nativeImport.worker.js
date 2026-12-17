import {validateNativeSketch} from './nativeSketchFile.js';
import {prepareSourceImport} from '../../core/geometry/adapters/prepareSourceImport.js';
self.onmessage=async({data})=>{
 try{
  const document=JSON.parse(await data.file.text());
  if(Array.isArray(document)||document.schema==='inputxml-managed-stage/v1'){self.postMessage({kind:'staged',document:prepareSourceImport('staged',document,{verticalAxis:data.verticalAxis,orientation:data.orientation})});return;}
  validateNativeSketch(document);self.postMessage({kind:'native',document});
 }catch(error){self.postMessage({error:error?.message||String(error)});}
};

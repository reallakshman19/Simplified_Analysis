import {prepareSourceImport} from '../../core/geometry/adapters/prepareSourceImport.js';
import {accdbProjectionOrientation,isAccdbFile,readEngineeringSourceFile} from '../../core/geometry/adapters/readEngineeringSourceFile.js';
self.onmessage=async ({data})=>{
  try{
    self.postMessage({stage:isAccdbFile(data.file.name)?'Converting ACCDB to UXML on this device':'Reading engineering source'});
    const {format,payload,conversion}=await readEngineeringSourceFile(data.file);
    self.postMessage({stage:'Parsing and indexing source'});
    const orientation=conversion?accdbProjectionOrientation(data.verticalAxis,data.orientation):data.orientation;
    const {isCii14ReviewedExchange,prepareCii14ReviewedExchange}=await import('./cii14ReviewedExchange.js');
    const result=format==='uxml'&&isCii14ReviewedExchange(payload)?await prepareCii14ReviewedExchange(payload,{verticalAxis:data.verticalAxis,orientation}):prepareSourceImport(format,payload,{verticalAxis:data.verticalAxis,orientation});
    self.postMessage({result,conversion});
  }catch(error){self.postMessage({error:error?.message||String(error)});}
};

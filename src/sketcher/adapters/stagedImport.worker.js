import {prepareSourceImport,sourceFormatForFile} from '../../core/geometry/adapters/prepareSourceImport.js';
self.onmessage=async ({data})=>{
  try{
    self.postMessage({stage:'Reading engineering source'});
    const text=await data.file.text();
    self.postMessage({stage:'Parsing and indexing source'});
    const result=prepareSourceImport(sourceFormatForFile(data.file.name),text,{verticalAxis:data.verticalAxis,orientation:data.orientation});
    self.postMessage({result});
  }catch(error){self.postMessage({error:error?.message||String(error)});}
};

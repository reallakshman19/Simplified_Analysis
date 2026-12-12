import {stagedToSketch} from './stagedToSketch.js';
self.onmessage=async ({data})=>{
  try{
    self.postMessage({stage:'Reading staged JSON'});
    const text=await data.file.text();
    self.postMessage({stage:'Parsing and indexing source'});
    const result=stagedToSketch(JSON.parse(text));
    self.postMessage({result});
  }catch(error){self.postMessage({error:error?.message||String(error)});}
};

import { isoReviewPhysicalClashes } from '../../../src/iso3d/isoReviewClashes.js';

globalThis.addEventListener('message',event=>{
  const {doc,result,required,componentRows}=event.data;
  try {
    globalThis.postMessage({report:isoReviewPhysicalClashes(doc,result,required,componentRows)});
  } catch (error) {
    globalThis.postMessage({error:error.message});
  }
});

import {runClashReview} from './clashReview.js';
self.onmessage=({data})=>{try{self.postMessage({id:data.id,result:runClashReview(data.request)});}catch(e){self.postMessage({id:data.id,error:String(e?.message??e)});}};

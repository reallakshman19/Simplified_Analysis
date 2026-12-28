import {createPrecisionReferenceEngine} from '../../core/ptsIso3d/precision-solvers/precisionReferenceEngine.js';import {runWhAutoReference} from '../adapters/cii14WhAutoReference.js';
self.onmessage=async e=>{try{self.postMessage({ok:true,receipt:await runWhAutoReference(e.data,createPrecisionReferenceEngine())});}catch(error){self.postMessage({ok:false,message:String(error.message??error)});}};

import {createIso3dEngine} from '../../vendors/pts-iso3d/src/iso3d/solvers/isoSolverRegistry.js';
import {ciiWContactReferenceReceipt} from '../adapters/cii14WContactReferenceReceipt.js';
self.onmessage=async e=>{const ref=e.data;try{const r=createIso3dEngine().runSolver('contact-history',ref.input),receipt=await ciiWContactReferenceReceipt(ref,r);self.postMessage({ok:true,receipt});}catch(error){self.postMessage({ok:false,message:String(error.message??error)});}};

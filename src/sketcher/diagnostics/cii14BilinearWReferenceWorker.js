import {createIso3dEngine} from '../../vendors/pts-iso3d/src/iso3d/solvers/isoSolverRegistry.js';
import {runBilinearWReference} from '../adapters/cii14BilinearWReferenceRun.js';
self.onmessage=async e=>{try{self.postMessage({ok:true,receipt:await runBilinearWReference(e.data,createIso3dEngine())});}catch(error){self.postMessage({ok:false,message:String(error.message??error)});}};

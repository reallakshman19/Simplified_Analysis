import {digestText,rotate} from './adapter.js';
import {canonicalPriorEvidenceJson} from '../../vendors/cfdei-rust-v13/pipeStressPriorEvidence.js';
import {liveLegacyColdFrame,availableCyclicNodes} from './liveLegacyColdFrame.js';
import {runNativeCyclicReference,NATIVE_CYCLIC_METHOD} from '../../core/ptsIso3d/native-cyclic/nativeCyclicReference.js';
import {runCyclicBilinearFrame,CYCLIC_BILINEAR_BASIS} from '../../core/ptsIso3d/cyclicBilinearFrame.js';
import {createPrecisionReferenceEngine} from '../../core/ptsIso3d/precision-solvers/precisionReferenceEngine.js';
import {prepareCyclicGravityInput} from '../../core/ptsIso3d/cyclicGravityInput.js';
import {nextFrictionReference} from '../../vendors/pts-iso3d/src/iso3d/solvers/engine/frame/finiteFriction.js';
const hash=x=>digestText(canonicalPriorEvidenceJson(x));
export async function runAuthoredCyclicReference(input){
 const {prepared,lawRows,loadFactors,iterationLimit,acceptedBaseSha256,acceptedCyclicSha256,method}=input;
 const useNative=method===NATIVE_CYCLIC_METHOD;
 if(method!==undefined&&!useNative)throw Error('Unknown authored cyclic method.');
 const authored={lawRows,loadFactors,iterationLimit,...(useNative?{method}:{} )};
 if(await hash(prepared.spec)!==acceptedBaseSha256||await hash(authored)!==acceptedCyclicSha256)throw Error('Reviewed base and authored cyclic input digest must match.');
 const available=availableCyclicNodes(prepared),{geometry,baseSettings}=liveLegacyColdFrame(prepared);
 if(!lawRows.length||lawRows.some(l=>!available.includes(l.nodeId)||l.cyclicBasis!==CYCLIC_BILINEAR_BASIS||!['X','Y','Z'].includes(l.axis)))throw Error('Choose an existing free node and explicit authored kinematic-hardening law.');
 const laws=lawRows.map(({axis,...r})=>({...r,sourceCosines:rotate(['X','Y','Z'].map(a=>a===axis?1:0),prepared.mapping.axis)}));
 const frame=createPrecisionReferenceEngine(),settings={...baseSettings,includeNodeLoads:false,includeMovements:false};
 const referenceInput=prepareCyclicGravityInput({geometry,settings,laws,loadFactors,iterationLimit},{accelerationMmS2:baseSettings.accelerationMmS2});
 if(useNative)referenceInput.method=method;
 const result=await (useNative?runNativeCyclicReference:runCyclicBilinearFrame)(referenceInput,{solveTrial:q=>{const result=frame.runSolver(q.methodId,q.input);return {status:result.status,result};},nextContactReference:nextFrictionReference});
 const massPass=result.history.every(s=>Number.isFinite(s.frame.results.totalMassKg)&&Math.abs(s.frame.results.totalMassKg-prepared.massKg)<=1e-7*Math.max(1,prepared.massKg));
 if(!massPass)throw Error('Existing frame resolved a different physical mass basis; cyclic result not represented as same-model.');
 return {solverRoute:useNative?NATIVE_CYCLIC_METHOD:'EXPLICIT_AUTHORED_EXISTING_PRECISION_FRAME',outputAxes:'Y-up solver coordinates; q and reaction signed along the selected original model axis',reviewedBaseSpecSha256:acceptedBaseSha256,authoredLawSha256:acceptedCyclicSha256,authoredLaw:authored,reviewedBaseSpec:prepared.spec,referenceInput,result};
}

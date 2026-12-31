import {solveCanonicalFlexibility,solveFlexibilityCases} from './canonicalProject.js';
import {solveSpatialFrameKernel} from '../frame/solveSpatialFrame.js';
import {solvePipingLoadCasesKernel} from '../frame/loadCases.js';
import {resolveAnalysisMethod,isPhysicalAnalysis,PHYSICAL_METHOD,REFERENCE_METHOD} from '../project/analysisMethod.js';
export {PHYSICAL_METHOD,REFERENCE_METHOD};
export const isPhysicalMethod=isPhysicalAnalysis;
export function solveCommonStatic(geometry,settings={}){
 const method=resolveAnalysisMethod({requested:settings.staticAnalysisMethod,geometry,settings,staticOnly:true});
 const result=method.actual===PHYSICAL_METHOD?solveCanonicalFlexibility(geometry,settings):solveSpatialFrameKernel(geometry,settings);
 return {...result,analysisMethod:method,warnings:[...new Set([...result.warnings??[],...method.warnings])]};
}
export function solveCommonCases(spec){
 const method=resolveAnalysisMethod({requested:spec.baseSettings?.staticAnalysisMethod,geometry:spec.geometry,settings:spec.baseSettings,staticOnly:true});
 const result=method.actual===PHYSICAL_METHOD?solveFlexibilityCases(spec):solvePipingLoadCasesKernel(spec);
 return {...result,analysisMethod:method,warnings:[...new Set([...result.warnings??[],...method.warnings])]};
}

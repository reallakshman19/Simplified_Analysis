// The same intent policy for project static dispatch and all consumer UI adapters.
import {classifyGeometryApplicability} from '../../validation/qualificationRouter.js';
export const AUTO_METHOD='auto',PHYSICAL_METHOD='physical-flexibility-cases',REFERENCE_METHOD='piping-load-cases',INHERIT_METHOD='inherit-rack-static';
export function resolveAnalysisMethod({requested,ownerMethod,linked=false,legacyMethod=REFERENCE_METHOD,geometry,settings={},staticOnly=false}={}){
 const selection=requested??legacyMethod;
 const inherited=selection===INHERIT_METHOD||selection===AUTO_METHOD&&linked;
 const owner=ownerMethod===INHERIT_METHOD?undefined:ownerMethod;
 const effective=inherited?(owner??REFERENCE_METHOD):selection;
 let actual=effective===AUTO_METHOD?PHYSICAL_METHOD:effective;
 const topology=geometry?classifyGeometryApplicability(geometry):null;
 const warnings=[];
 // Rack/static adapters historically used the reference for unrecognized settings.
 // Preserve that archived behavior, but label the method actually dispatched.
 if((staticOnly||inherited)&&![PHYSICAL_METHOD,REFERENCE_METHOD].includes(actual)){warnings.push('Stored method '+actual+' is not a common static method; legacy reference dispatch retained. Select an advanced method in Network to run it explicitly.');actual=REFERENCE_METHOD;}
 if(selection===INHERIT_METHOD&&!linked)warnings.push('No linked owner; reference method retained for legacy inheritance.');
 if(actual===PHYSICAL_METHOD){
  if(settings.contacts?.length)warnings.push('Linear-static recommendation does not solve unilateral contact/friction.');
  if(settings.modalAnalysis||settings.responseSpectrum)warnings.push('Dynamic intent requires an explicitly selected dynamic method; Auto is linear-static.');
  if(settings.constraints?.length)warnings.push('General constraint mechanics may be unavailable in the physical method.');
  if(geometry?.junctions?.length)warnings.push('Linear junctions supported; released directions use exact sparse reduced-wrench force equilibrium (explicit dense reference remains available), not artificial stiffness.');
  if(settings.wind||geometry?.segments?.some(s=>s.meta?.wind))warnings.push('Wind requires explicit mechanical loads in the physical method.');
 }
 const reason=inherited?'Linked owner method'+(owner===AUTO_METHOD?' (Auto — linear-static)':''):selection===AUTO_METHOD?'Linear-static physical force/flexibility; kernel selects sparse or determinate algorithm.':'Explicit or archived method retained.';
 return {requested:selection,actual,recommended:PHYSICAL_METHOD,inherited,reason,topology,warnings};
}
export const isPhysicalAnalysis=settings=>resolveAnalysisMethod({requested:settings?.staticAnalysisMethod,staticOnly:true}).actual===PHYSICAL_METHOD;

// The existing nested owner setting takes precedence for archived projects; new edits synchronize both fields.
export const rackOwnerMethod=(global={})=>global.frameSettings?.staticAnalysisMethod??global.staticAnalysisMethod;
export const rackLineMethod=(global={},line={})=>rackOwnerMethod(global)??line.staticAnalysisMethod??line.physicalRoute?.settings?.staticAnalysisMethod;

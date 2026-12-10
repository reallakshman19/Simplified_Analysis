import {applyCatalogAuthority,isLiveCatalog,liveCatalogMember} from '../project/catalogAuthority.js';
import {compilePhysicalGeometry,networkFrameSettings} from '../project/physicalInputCompiler.js';
// One actual physical route per rack line, expressed in global XYZ mm.
 // Clone plain engineering records without altering explicit zero or unknown values.
const clone=v=>Array.isArray(v)?v.map(clone):v&&typeof v==='object'?Object.fromEntries(Object.entries(v).map(([k,x])=>[k,clone(x)])):v;
export function captureRackPhysicalRoute(input,caseId){
 const geometry=clone(input.geom),settings=clone(input.settings??{});
 if(caseId&&input.caseSpec?.cases?.some(c=>c.id===caseId)&&input.staticCaseId!==caseId)
  throw Error('Selected case must be resolved before capture.');
 if(Array.isArray(input.componentRows))settings.componentRows=clone(input.componentRows);
 if(isLiveCatalog(settings))geometry.segments=(geometry.segments??[]).map(s=>liveCatalogMember(s,settings));
 if(Array.isArray(settings.componentRows))settings.catalogAuthority='FROZEN';
 return {schema:'rack-physical-route/v1',sourceCaseId:caseId??input.staticCaseId??'BASE',geometry,settings};
}
export function physicalRackRoute(line){
 const source=line?.physicalRoute;
 if(!source)return null;
 if(source.schema!=='rack-physical-route/v1'||source.geometry?.unit!=='mm'||!Array.isArray(source.geometry.nodes)||!Array.isArray(source.geometry.segments))
  return {error:'Actual route requires canonical millimetre geometry; original input retained.'};
 const geometry=source.editorInputs?compilePhysicalGeometry(clone(source.geometry),source.editorInputs):clone(source.geometry),warnings=[...(geometry.warnings??[])];
 const nodes=new Set(geometry.nodes.map(n=>n.id)),members=new Set(geometry.segments.map(s=>s.id));
 if(nodes.size!==geometry.nodes.length||members.size!==geometry.segments.length||geometry.segments.some(s=>!nodes.has(s.startNodeId)||!nodes.has(s.endNodeId)))
  warnings.push('Actual route has duplicate IDs or missing endpoints; correct the physical source.');
 return {geometry:{...geometry,warnings},settings:rackPhysicalLineSettings(line),warnings,revision:source.revision??0};
}
export function rackPhysicalLineSettings(line,base={}){
 const physical=line?.physicalRoute;
 if(physical?.schema!=='rack-physical-route/v1')return base;
 const raw=clone(physical.settings??{});
 // Explicit rack project method owns all line calculations; archived line data retains other settings.
 if(base.staticAnalysisMethod!=null)raw.staticAnalysisMethod=base.staticAnalysisMethod;
 if(!physical.editorInputs)return applyCatalogAuthority({...base,...raw},base.componentRows);
 // Keep raw support/pressure drafts in the owner, resolve only for execution.
 const resolved=networkFrameSettings({frameSettings:raw,arcMaxAngleDeg:raw.arcMaxAngleDeg,contacts:raw.contacts,pressureSurfaces:raw.pressureSurfaces,framePressureMPa:raw.pressureMPa},physical.geometry);
 return applyCatalogAuthority({...base,...resolved},base.componentRows);
}

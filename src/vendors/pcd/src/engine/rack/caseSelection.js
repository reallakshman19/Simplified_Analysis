import {applyCatalogAuthority,isLiveCatalog} from '../project/catalogAuthority.js';
import {rackPhysicalLineSettings} from './physicalRoute.js';
import {GRAVITY_MM_S2} from '../units.js';
import {mergeCaseInputs,applyStaticCasePolicy} from '../frame/caseExecution.js';
const defined=o=>Object.fromEntries(Object.entries(o??{}).filter(([,v])=>v!=null&&v!==''));
export function rackBaseSettings(global={},assets={}){
 return {accelerationMmS2:global.accelerationMmS2??[0,0,-GRAVITY_MM_S2],...defined(global.frameSettings),componentRows:assets.componentRows??global.frameSettings?.componentRows??assets.pipeRows??[]};
}
export function rackLineCaseSettings(base,c,lineId){
 const local=c?.lineOverrides?.[lineId]??{};
 const merged=c?mergeCaseInputs(mergeCaseInputs(base,c),local):mergeCaseInputs(base,{});
 const effective=isLiveCatalog(base)?applyCatalogAuthority({...merged,catalogAuthority:'LIVE'},base.componentRows):merged;
 return applyStaticCasePolicy(effective,{category:local.category??c?.category??'OPERATING'});
}
// A rack case owns both its physical inputs and its stress-category metadata.
// Local line overrides take precedence, without replacing unrelated settings.
export function rackLineCaseDefinition(base,c,lineId){
 const raw=c??{id:'BASE',category:'OPERATING'},local=raw.lineOverrides?.[lineId]??{};
 const {lineOverrides,settings,...fields}=raw,{settings:localSettings,id:ignoredId,...overrides}=local;
 const merged={...fields,...defined(overrides),id:raw.id,category:local.category??raw.category??'OPERATING'};
 const resolved=rackLineCaseSettings(base,c,lineId);
 // Explicit pressure and axial ownership must agree with the final merged settings.
 if(resolved.pressureMPa!=null)merged.pressureMPa=resolved.pressureMPa;
 if(resolved.pressureAxialBasis!=null)merged.pressureAxialBasis=resolved.pressureAxialBasis;
 if(raw.pressureDesign||local.pressureDesign)merged.pressureDesign={...raw.pressureDesign,...defined(local.pressureDesign)};
 return {...merged,settingsBasis:'RESOLVED',settings:resolved};
}
export function rackLineCaseSpec(project,lineId,geometry,assets={}){
 const global=project.globalSettings??{},base=rackPhysicalLineSettings(project.lines?.find(l=>l.id===lineId),rackBaseSettings(global,assets)),warnings=[],seen=new Set(['BASE']);
 let definitions=base.nozzleDefinitions??global.nozzleDefinitions??[];
 if(global.rackNozzlesJson!=null&&global.rackNozzlesJson!=='')try{definitions=JSON.parse(global.rackNozzlesJson);if(!Array.isArray(definitions))throw Error('Expected an array.');}catch(e){definitions=[];warnings.push('Equipment definitions unavailable: '+e.message);}
 if(!Array.isArray(definitions)){definitions=[];warnings.push('Equipment definitions must be an array.');}
 base.nozzleDefinitions=definitions.filter(d=>d&&(d.lineId==null||d.lineId===lineId));
 const cases=[rackLineCaseDefinition(base,null,lineId)];
 for(const c of global.rackCases??[]){if(!c?.id||seen.has(c.id)){warnings.push('Missing, reserved or duplicate rack case ID: '+(c?.id??'(blank)'));continue;}seen.add(c.id);cases.push(rackLineCaseDefinition(base,c,lineId));}
 const ranges=[],rangeIds=new Set();
 for(const range of global.rackRanges??[]){if(!range?.id||rangeIds.has(range.id)){warnings.push('Missing or duplicate rack range ID.');continue;}rangeIds.add(range.id);const local=range.lineOverrides?.[lineId]??{}, {lineOverrides,...fields}=range;ranges.push({...fields,...defined(local),id:range.id});}
 return {geometry,baseSettings:base,cases,ranges,warnings};
}
export function selectRackLineCase(project,lineId,caseId='BASE',assets={}){
 const spec=rackLineCaseSpec(project,lineId,null,assets),chosen=spec.cases.find(c=>c.id===caseId);
 return {settings:(chosen??spec.cases[0]).settings,caseId:chosen?.id??'BASE',definition:chosen??spec.cases[0],warnings:[...spec.warnings,...(!chosen?['Requested rack case '+caseId+' unavailable; displaying BASE instead.']:[])]};
}

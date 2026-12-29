// Physical material/section/load-strain authority shared by both linear-static adapters.
import {sectionForSegment} from '../props/sectionProps.js';
import {resolveMaterialProperties} from '../props/materialProps.js';
import {memberSourceProperty} from '../props/engineeringData.js';
import {memberPressure} from '../frame/pressureStress.js';
const present=v=>v!==undefined&&v!==null&&v!=='';
const num=v=>typeof v==='number'&&Number.isFinite(v)?v:typeof v==='string'&&v.trim()&&Number.isFinite(Number(v))?Number(v):null;
const pick=(v,f)=>present(v)?v:f;
export function resolveMemberConstitutive(seg,settings={}){
 const m=seg.meta??{},sec=sectionForSegment(seg,settings),warnings=[];
 // Existing editable project screening conventions; never substitute for a specified unknown grade.
 const material=seg.material||settings.defaultMaterial||'Carbon Steel';
 const suppliedOp=settings.caseOperateF??settings.tOperateOverrideF??m.tOperate??settings.tOperate;
 const suppliedInst=settings.caseInstallF??settings.tInstallOverrideF??m.tInstall??settings.tInstall;
 const tOp=suppliedOp??70,tInst=suppliedInst??70;
 const th=resolveMaterialProperties(material,tOp,tInst,{
  ...m.materialOptions,rangePolicy:m.materialRangePolicy??settings.materialRangePolicy??m.materialOptions?.rangePolicy??'unavailable',
  allowFamilyScreening:m.allowFamilyScreening??settings.allowFamilyScreening??m.materialOptions?.allowFamilyScreening,
  materialCurves:m.materialCurves??settings.materialCurves?.[material]??m.materialOptions?.materialCurves,
  engineeringData:settings.engineeringData,wallMm:sec.nominalWall??m.pipe?.wall_mm??m.wall_mm??seg.thickness,memberContext:{type:seg.type,odMm:m.pipe?.od_mm??m.od_mm??seg.diameter}
 });
 const explicitE=m.thermalDerived&&!m.explicitModulusOverride?settings.modulusMPa:pick(m.modulusMPa,settings.modulusMPa);
 const explicitStrain=m.thermalDerived&&!m.explicitStrainOverride?settings.thermalStrain:pick(m.thermalStrain,settings.thermalStrain);
 const E=num(pick(settings.comparisonModulusMPa,pick(explicitE,th.E_MPa)));
 const sourceNu=memberSourceProperty(seg,settings,'poisson',tOp),sourceG=memberSourceProperty(seg,settings,'shearModulus',tOp);
 const poisson=num(pick(m.poisson,pick(settings.poisson,sourceNu?.value??.3))),G=num(pick(m.shearModulusMPa,pick(settings.shearModulusMPa,sourceG?.value??E/(2*(1+poisson)))));
 if(!(E>0&&G>0&&Number.isFinite(poisson)&&poisson>-1&&poisson<.5))throw Error('Invalid or unavailable mechanical properties on segment '+seg.id+' (material '+material+'); supply elastic/shear modulus and valid stiffness properties.');
 const thermalRequested=settings.thermalEnabled!==false&&(settings.caseThermalFactor??1)!==0;
 const resolvedStrain=num(pick(settings.caseThermalStrain,pick(explicitStrain,th.thermalStrain)));
 const missingThermal=thermalRequested&&resolvedStrain===null;
 const thermalStrain=thermalRequested&&!missingThermal?resolvedStrain*(settings.caseThermalFactor??1):0;
 const modulusBasis=present(settings.comparisonModulusMPa)?'COMMON_REFERENCE_MODULUS':present(explicitE)?'USER_OVERRIDE':th.modulusBasis;
 const expansionBasis=!thermalRequested?'DISABLED':missingThermal?'UNAVAILABLE':present(settings.caseThermalStrain)||present(explicitStrain)?'USER_OVERRIDE':th.expansionBasis;
 const tableE=!present(settings.comparisonModulusMPa)&&!present(explicitE),tableStrain=thermalRequested&&!present(settings.caseThermalStrain)&&!present(explicitStrain);
 if(tableE||tableStrain){
  if(!seg.material&&!settings.defaultMaterial)warnings.push('Carbon Steel project screening convention; select actual material in Properties.');
  if(suppliedOp==null||tableStrain&&suppliedInst==null)warnings.push('70 °F project screening convention for unspecified temperature; editable in Properties.');
  warnings.push(...th.warnings.filter(w=>!(!tableE&&w.startsWith('Elastic modulus unavailable'))&&!(!tableStrain&&w.startsWith('Differential thermal expansion unavailable'))));
 }
 if(!present(m.poisson)&&!present(settings.poisson)&&!sourceNu)warnings.push('Poisson ratio 0.3 screening convention; editable in Properties.');
 if(missingThermal)warnings.push('Thermal expansion unavailable; known mechanical loads only.');
 const pressureResult=memberPressure(seg,sec,E,poisson,settings),pressure=pressureResult.state,pressureStrain=pressure?.extensionStrain??0;
 const trace={material,E:modulusBasis,strain:expansionBasis,operatingF:tOp,installationF:tInst,poisson,
  sourceInputBasis:{material:m.sourceInputBasis?m.sourceInputBasis.material??null:(seg.material||settings.defaultMaterial||null),operateF:settings.caseOperateF??settings.tOperateOverrideF??(m.sourceInputBasis?m.sourceInputBasis.operateF:suppliedOp)??null,installF:settings.caseInstallF??settings.tInstallOverrideF??(m.sourceInputBasis?m.sourceInputBasis.installF:suppliedInst)??null,materialBasis:m.sourceInputBasis?.materialBasis??(seg.material||settings.defaultMaterial?'DECLARED':'LEGACY_SCREENING'),operatingBasis:settings.caseOperateF!=null||settings.tOperateOverrideF!=null?'CASE':m.sourceInputBasis?.operatingBasis??(suppliedOp==null?'LEGACY_SCREENING':'DECLARED'),installationBasis:settings.caseInstallF!=null||settings.tInstallOverrideF!=null?'CASE':m.sourceInputBasis?.installationBasis??(suppliedInst==null?'LEGACY_SCREENING':'DECLARED')},
  shearBasis:present(m.shearModulusMPa)||present(settings.shearModulusMPa)?'USER_OVERRIDE':sourceG?'DECLARED_EXACT_SOURCE':'DERIVED_E_NU',
  poissonBasis:present(m.poisson)||present(settings.poisson)?'USER_OVERRIDE':sourceNu?'DECLARED_EXACT_SOURCE':'CONFIGURABLE_SCREENING',
  materialSource:th.source??null,modulusTableKey:th.modulusTableKey??null,expansionTableKey:th.expansionTableKey??null,
  ...(th.engineeringSource?{engineeringSource:{...th.engineeringSource,modulus:tableE?th.engineeringSource.modulus:null,expansion:tableStrain?th.engineeringSource.expansion:null,shear:present(m.shearModulusMPa)||present(settings.shearModulusMPa)?null:sourceG,poisson:present(m.poisson)||present(settings.poisson)?null:sourceNu}}:{})};
 return {sec,E,G,poisson,thermalStrain,pressureStrain,strain:thermalStrain+pressureStrain,missingThermal,resolvedStrain,
  pressure,pressureWarnings:pressureResult.warnings,pressureIncomplete:pressureResult.incomplete,
  materialWarnings:[...new Set(warnings)],materialBasis:modulusBasis===expansionBasis?modulusBasis:'MIXED',modulusBasis,expansionBasis,trace};
}

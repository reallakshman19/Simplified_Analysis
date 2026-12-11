import {mergeEngineeringSettings} from '../../settings/resolveFrameSettings.js';
import {solveSpatialFrame} from '../frame/solveSpatialFrame.js';
import {fromFrameReaction,combineWrenches,toNozzleLoads,vendorInteraction,mistShell,flangeScreen,N_PER_LBF,NMM_PER_INLBF,PSI_TO_MPA} from './equipmentLoads.js';
import ratings from '../../../calc-extended/db/flange_ratings.json' with {type:'json'};
import {lookupGasketG} from '../../../calc-extended/db/gasketTable.js';
import {interpolateProperty} from '../../engineering-data/screeningProperties.js';
const positive=x=>typeof x==='number'&&Number.isFinite(x)&&x>0;
function ratingBasis(spec){
 const table=ratings.find(x=>x.material_group===spec.materialGroup)?.data.find(x=>x.class===spec.class)?.ratings;
 const value=spec.ratingPsi!==undefined?spec.ratingPsi:interpolateProperty(table,spec.temperatureF,'psi','none').value;
 const G=spec.gasketDiameterMm!==undefined?(typeof spec.gasketDiameterMm==='number'?spec.gasketDiameterMm/25.4:null):lookupGasketG(spec.nps,spec.class,spec.gasket)?.G_in;
 return {ratingPsi:positive(value)?value:null,gasketGIn:positive(G)?G:null,ratingSource:spec.ratingPsi!==undefined?'USER_OVERRIDE':'REPOSITORY_TABLE',gasketSource:spec.gasketDiameterMm!==undefined?'USER_OVERRIDE':'REPOSITORY_TABLE'};
}
export function solveEquipmentProject(geometry,project={}){
 const frames=Object.create(null),results=Object.create(null),warnings=[];
 const cases=project.frameCases??[],connections=project.connections??[];
 for(const c of cases){if(!c.id||Object.hasOwn(frames,c.id)){warnings.push('Duplicate or missing frame case ID');continue;}frames[c.id]=solveSpatialFrame(geometry,mergeEngineeringSettings(project.frameSettings,c.settings));}
 for(const c of connections){
  if(!c.id||Object.hasOwn(results,c.id)){warnings.push('Duplicate or missing equipment ID');continue;}
  const records=Object.create(null);results[c.id]={id:c.id,nodeId:c.nodeId,records};
  for(const combo of c.combinations??[]){
   try{
    if(!combo.id||Object.hasOwn(records,combo.id))throw Error('Duplicate or missing combination ID');
    const point=c.pointMm,terms=(combo.terms??[]).map(t=>({factor:t.factor,wrench:t.frameCase?fromFrameReaction(frames[t.frameCase],geometry,c.nodeId):t.wrench}));
    const wrench=combineWrenches(terms,point),local=toNozzleLoads(wrench,point,c.orientation);
    const vendor=vendorInteraction(local,c.allowables,combo.interactionMethod??c.interactionMethod??'max');
    const imp={F_r:local.F_r/N_PER_LBF,M_l:local.M_l/NMM_PER_INLBF,M_c:local.M_c/NMM_PER_INLBF};
    const sh=c.shell,mist=sh?mistShell({R:sh.radiusMm/25.4,T:sh.wallMm/25.4,r:sh.nozzleRadiusMm/25.4,f:sh.designStressMPa/PSI_TO_MPA,...imp,coefficients:sh.coefficients}):null;
    const fs=c.flange,basis=fs?ratingBasis({...fs,...combo.flange}):null;
    const flange=fs?flangeScreen({...imp,G:basis.gasketGIn,P_R:basis.ratingPsi,P_D:combo.flange?.designPressureMPa!==undefined?combo.flange.designPressureMPa/PSI_TO_MPA:fs.designPressureMPa/PSI_TO_MPA,F_M:combo.flange?.F_M??fs.F_M??1,axialCoefficient:fs.axialCoefficient??4,momentCoefficient:fs.momentCoefficient??16}):null;
    const checks={wrench:{status:'CALCULATED'},nozzleTransform:{status:'CALCULATED'},vendor:{status:vendor.status,missing:vendor.missing},shell:{status:mist?.status??'NOT_APPLICABLE'},flange:{status:flange?.legacyStatus??'NOT_APPLICABLE',ratingSource:basis?.ratingSource,gasketSource:basis?.gasketSource},equivalentPressure:{status:flange?.equivalentPressureStatus??'NOT_APPLICABLE'}};
    const incomplete=Object.entries(checks).filter(([,check])=>['UNDEFINED','PARTIAL'].includes(check.status)||(check.missing?.length??0)>0).map(([key])=>key);
    if(incomplete.length)warnings.push(c.id+'/'+combo.id+': unavailable or incomplete checks: '+incomplete.join(', '));
    // PCD's rule: any exceeded check fails the combination, even when another check is incomplete.
    const exceeded=Object.entries(checks).filter(([,check])=>check.status==='EXCEEDS').map(([key])=>key);
    records[combo.id]={id:combo.id,status:exceeded.length?'FAILED':incomplete.length?'PARTIAL':'CALCULATED',checks,incomplete,exceeded,terms:combo.terms,wrench,local,vendor,mist,flange,flangeBasis:basis};
   }catch(e){if(!Object.hasOwn(records,combo.id))records[combo.id]={id:combo.id,status:'UNDEFINED',diagnostic:e.message};warnings.push(c.id+'/'+combo.id+': '+e.message);}
  }
 }
 const all=Object.values(results).flatMap(c=>Object.values(c.records)),calculated=all.filter(c=>c.status==='CALCULATED').length,usable=all.filter(c=>['CALCULATED','PARTIAL','FAILED'].includes(c.status)).length;
 return {status:usable===0?'UNDEFINED':all.some(c=>c.status==='FAILED')?'FAILED':calculated===all.length?'CALCULATED':'PARTIAL',frames,connections:results,warnings,assumptions:['Frame loads are pipe-on-equipment, opposite support reactions. Wrenches are transferred to the nozzle reference point before rotation.','Signed linear combinations are explicit factors; avoid double counting gravity and thermal loads.','Existing MIST and Koves-style screening equations retained; not independent validation against licensed standards or vendor acceptance. Equivalent pressure is a separate configurable screening criterion.','No automatically inferred pressure thrust, bolt/gasket leakage mechanics or omitted shear/torsion in shell/flange equations; all six components available for vendor comparisons.']};
}
